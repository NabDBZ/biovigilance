import { execFileSync, spawnSync } from 'node:child_process';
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

describe.skipIf(!soffice)('Rendu DOCX : ouverture dans LibreOffice', () => {
  it('les 20 documents de référence s’ouvrent et se convertissent sans erreur', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'biovigil-docx-'));
    try {
      const files: { name: string; path: string; text: string }[] = [];
      for (const c of REFERENCE_CASES) {
        const result = await renderCase(c);
        const path = join(dir, `${c.name}.docx`);
        writeFileSync(path, result.bytes);
        files.push({ name: c.name, path, text: (await openDocx(result.bytes)).rawText });
      }
      execFileSync(
        soffice as string,
        [
          `-env:UserInstallation=file://${join(dir, 'profile')}`,
          '--headless',
          '--convert-to',
          'txt:Text (encoded):UTF8',
          '--outdir',
          join(dir, 'out'),
          ...files.map((f) => f.path),
        ],
        { stdio: 'pipe', timeout: 170_000 },
      );
      for (const f of files) {
        const out = readFileSync(join(dir, 'out', `${f.name}.txt`), 'utf8');
        const firstWord = f.text.trim().split(/\s+/)[0];
        if (firstWord) expect(out, f.name).toContain(firstWord);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180_000);
});
