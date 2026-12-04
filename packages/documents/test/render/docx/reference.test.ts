import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderDocx } from '../../../src/render/docx/index.js';
import { REFERENCE_CASES } from './fixtures.js';
import { openDocx, xmlText } from './helpers.js';

async function renderCase(c: (typeof REFERENCE_CASES)[number]) {
  return renderDocx({
    content: c.content,
    meta: c.meta,
    ...(c.mergeSnapshot ? { mergeSnapshot: c.mergeSnapshot } : {}),
  });
}

describe('Rendu DOCX : 20 documents de référence (instantanés, M0-26)', () => {
  it('le jeu compte 20 documents', () => {
    expect(REFERENCE_CASES).toHaveLength(20);
  });

  it.each(REFERENCE_CASES.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    const result = await renderCase(c);
    const opened = await openDocx(result.bytes);
    // mammoth ne signale aucun élément non reconnu.
    expect(opened.messages.filter((m) => m.startsWith('error'))).toEqual([]);
    expect({
      fileName: result.fileName,
      header: xmlText(opened.headersXml),
      watermark: /v:textpath/.test(opened.headersXml),
      html: opened.html,
    }).toMatchSnapshot();
  });
});

function findSoffice(): string | undefined {
  for (const bin of ['soffice', 'libreoffice']) {
    const probe = spawnSync('which', [bin], { encoding: 'utf8' });
    if (probe.status === 0 && probe.stdout.trim()) return probe.stdout.trim();
  }
  return undefined;
}

const soffice = findSoffice();

/** Délai par document ; le premier lancement crée aussi le profil LibreOffice. */
const SOFFICE_FIRST_TIMEOUT_MS = 90_000;
const SOFFICE_TIMEOUT_MS = 30_000;

describe('Rendu DOCX : structure du corps', () => {
  it.each(REFERENCE_CASES.map((c) => [c.name, c] as const))(
    '%s : le corps se termine par un paragraphe (jamais par un tableau)',
    async (_name, c) => {
      const opened = await openDocx((await renderCase(c)).bytes);
      expect(opened.documentXml).not.toMatch(/<\/w:tbl>\s*<w:sectPr/);
      expect(opened.documentXml).toMatch(/(<w:p\/>|<\/w:p>)\s*<w:sectPr/);
    },
  );
});

describe.skipIf(!soffice)('Rendu DOCX : ouverture dans LibreOffice', () => {
  // Un document à la fois, avec un délai propre : un document qui bloque LibreOffice est nommé
  // au lieu d'épuiser le délai global du lot.
  it(
    'les 20 documents de référence s’ouvrent et se convertissent sans erreur',
    async () => {
      const dir = mkdtempSync(join(tmpdir(), 'biovigil-docx-'));
      try {
        let first = true;
        for (const c of REFERENCE_CASES) {
          const result = await renderCase(c);
          const path = join(dir, `${c.name}.docx`);
          writeFileSync(path, result.bytes);
          const text = (await openDocx(result.bytes)).rawText;
          const started = Date.now();
          const run = spawnSync(
            soffice as string,
            [
              `-env:UserInstallation=file://${join(dir, 'profile')}`,
              '--headless',
              '--convert-to',
              'txt:Text (encoded):UTF8',
              '--outdir',
              join(dir, 'out'),
              path,
            ],
            {
              stdio: 'pipe',
              encoding: 'utf8',
              timeout: first ? SOFFICE_FIRST_TIMEOUT_MS : SOFFICE_TIMEOUT_MS,
              killSignal: 'SIGKILL',
            },
          );
          first = false;
          expect(
            { name: c.name, error: run.error?.message, status: run.status },
            `${c.name} (${Date.now() - started} ms) : ${run.stdout} ${run.stderr}`,
          ).toEqual({ name: c.name, error: undefined, status: 0 });
          const out = readFileSync(join(dir, 'out', `${c.name}.txt`), 'utf8');
          const firstWord = text.trim().split(/\s+/)[0];
          if (firstWord) expect(out, c.name).toContain(firstWord);
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    SOFFICE_FIRST_TIMEOUT_MS + REFERENCE_CASES.length * SOFFICE_TIMEOUT_MS,
  );
});
