/**
 * Instances « golden » SYNTHETIC (M1-11). `UPDATE_FIXTURES=1 pnpm test` régénère les fichiers.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { describe, expect, it } from 'vitest';
import { AckSchema } from '../src/model/index.js';
import { normalizeBatch, pruneUndefined } from '../src/model/normalize.js';
import { serializeR3 } from '../src/r3/serializer/index.js';
import { parseR3 } from '../src/r3/parser/index.js';
import { serializeR2 } from '../src/r2/serializer/index.js';
import { parseR2 } from '../src/r2/parser/index.js';
import { projectToR2 } from '../src/r2/mapping.js';
import { parseAck, serializeAckR3 } from '../src/ack/index.js';
import {
  PACKAGE_ROOT,
  testOnlyXsdProvider,
  validateBatch,
  validateXsd,
} from '../src/validation/index.js';
import { ACK_FIXTURES, R2_PARTNER_FIXTURE, R3_FIXTURES } from './support/fixture-cases.js';

const DIR = join(PACKAGE_ROOT, 'fixtures', 'synthetic');
const UPDATE = process.env.UPDATE_FIXTURES === '1';
const BANNER =
  '<!-- SYNTHETIC — données fictives de test BioVigil (@biovigil/e2b) ; aucun patient réel -->\n';

function withBanner(xml: string): string {
  return xml.replace('?>\n', `?>\n${BANNER}`);
}
const PRETTIER = (await resolveConfig(join(DIR, 'README.md'))) ?? {};
/** Même formatage que `pnpm format` (les fixtures restent stables après formatage). */
const json = (v: unknown) => format(JSON.stringify(v), { ...PRETTIER, parser: 'json' });
const md = (s: string) => format(s, { ...PRETTIER, parser: 'markdown' });

function golden(name: string, content: string): string {
  const p = join(DIR, name);
  if (UPDATE || !existsSync(p)) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(p, content);
  }
  return readFileSync(p, 'utf8');
}

describe('fixtures synthétiques R3 (golden)', () => {
  it.each(R3_FIXTURES)('$file — instance golden, aller-retour, règles et XSD', async (f) => {
    const xml = withBanner(serializeR3(f.batch));
    expect(golden(`${f.file}.r3.xml`, xml)).toBe(xml);
    const canonical = await json(normalizeBatch(f.batch));
    expect(golden(`${f.file}.canonical.json`, canonical)).toBe(canonical);
    const parsed = parseR3(readFileSync(join(DIR, `${f.file}.r3.xml`), 'utf8'));
    expect(parsed.issues).toEqual([]);
    expect(normalizeBatch(parsed.batch!)).toEqual(JSON.parse(canonical));
    const rules = validateBatch(f.batch, {
      meddraVersion: '29.1',
      maxMessagesPerBatch: f.maxMessagesPerBatch,
    });
    expect(rules.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect((await validateXsd(xml, testOnlyXsdProvider())).valid).toBe(true);
    expect(xml).toContain('SYNTHETIC');
  });
});

describe('fixture partenaire R2 (11)', () => {
  it('REQ-M1-019 : import R2 vers le modèle canonique (projection R2)', async () => {
    const f = R2_PARTNER_FIXTURE;
    const xml = withBanner(serializeR2(f.batch).xml);
    expect(golden(`${f.file}.r2.xml`, xml)).toBe(xml);
    const canonical = await json(normalizeBatch(projectToR2(f.batch).batch));
    expect(golden(`${f.file}.canonical.json`, canonical)).toBe(canonical);
    const parsed = parseR2(readFileSync(join(DIR, `${f.file}.r2.xml`), 'utf8'));
    expect(parsed.issues).toEqual([]);
    expect(normalizeBatch(parsed.batch!)).toEqual(JSON.parse(canonical));
  });
});

describe('fixtures ACK (12)', () => {
  it.each(ACK_FIXTURES)('$file — golden et analyse', async (f) => {
    const xml = withBanner(serializeAckR3(f.ack));
    expect(golden(`${f.file}.xml`, xml)).toBe(xml);
    const canonical = await json(pruneUndefined(AckSchema.parse(f.ack)));
    expect(golden(`${f.file}.canonical.json`, canonical)).toBe(canonical);
    const parsed = parseAck(readFileSync(join(DIR, `${f.file}.xml`), 'utf8'));
    expect(parsed.issues).toEqual([]);
    expect(pruneUndefined(parsed.ack)).toEqual(JSON.parse(canonical));
  });
});

describe('README des fixtures', () => {
  it('documente chaque fixture et les REQ couverts', async () => {
    const rows = [
      ...R3_FIXTURES.map((f) => `| \`${f.file}.r3.xml\` | ${f.title} | ${f.reqs.join(', ')} |`),
      `| \`${R2_PARTNER_FIXTURE.file}.r2.xml\` | ${R2_PARTNER_FIXTURE.title} | ${R2_PARTNER_FIXTURE.reqs.join(', ')} |`,
      ...ACK_FIXTURES.map((f) => `| \`${f.file}.xml\` | ACK : ${f.title} | REQ-M1-039 |`),
    ];
    const readme = await md(
      [
        '# Fixtures E2B SYNTHETIC',
        '',
        'Données **entièrement fictives** (préfixe `SYNTH`) : aucun nom, initiales, date de naissance ni',
        'numéro réel. Les codes MedDRA sont **fictifs** (plage `19999xxx`) et les DIN aussi (`0000000x`).',
        'Chaque fichier XML a un `*.canonical.json` attendu (modèle canonique normalisé ; pour `11`, la',
        'projection R2). Fichiers générés par `UPDATE_FIXTURES=1 pnpm --filter @biovigil/e2b test`',
        '(définitions : `test/support/fixture-cases.ts`).',
        '',
        '⚠ La structure HL7 R3, la correspondance R2 et la structure des ACK ne sont pas encore',
        'vérifiées contre le package ICH (voir `CHANGELOG.md`) : ces fichiers sont des instances',
        '« golden » du sérialiseur BioVigil, pas des instances de référence ICH.',
        '',
        '| Fichier | Contenu | REQ couverts |',
        '|---|---|---|',
        ...rows,
        '',
      ].join('\n'),
    );
    expect(golden('README.md', readme)).toBe(readme);
  });
});
