// M3-06 : import manuel (Embase et autres) avec preuve (REQ-M3-001, REQ-M3-008, REQ-M3-021).
// Exports synthétiques (RIS, CSV, XML).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { approvedStrategy, at } from '../test-support/helpers.js';
import {
  SYNTH_SOURCES,
  SYNTH_SUBSTANCES,
  createM3TestBed,
  type M3TestBed,
} from '../test-support/setup.js';
import { parseCsv, parseEmbaseXml, parseRis } from './parsers.js';

const fixture = (name: string) =>
  readFileSync(
    fileURLToPath(new URL(`../../../tests/fixtures/m3/imports/${name}`, import.meta.url)),
    'utf8',
  );

/** RIS synthétique de `n` notices. */
export function synthRis(n: number): string {
  return Array.from(
    { length: n },
    (_, i) =>
      `TY  - JOUR\nTI  - Synthetic Embase record ${i + 1}\nAU  - Synth-${i + 1}, A.\nPY  - 2027\nAN  - L2027${String(i + 1).padStart(6, '0')}\nER  - \n`,
  ).join('\n');
}

async function put(t: M3TestBed, text: string, mime = 'text/plain') {
  return (
    await t.core.storage.put(t.core.ctx, {
      bytes: new TextEncoder().encode(text),
      mime,
      filename: 'synth',
    })
  ).fileId as UUID;
}

describe('M3-06 analyseurs (notices synthétiques)', () => {
  it('RIS : accents, initiales, congrès, rétractation, PUI', () => {
    const r = parseRis(fixture('embase-synthetic.ris'));
    expect(r).toHaveLength(3);
    expect(r[0]).toMatchObject({
      embasePui: 'L2027000101',
      doi: '10.9999/synthetic.101',
      authors: [
        { last: 'Côté-Synth', fore: 'Émilie' },
        { last: 'Nguyen-Synth', fore: 'K.' },
      ],
      pubYear: 2027,
    });
    expect(r[1]).toMatchObject({ isConferenceAbstract: true, journal: 'Synthetic Congress 2027' });
    expect(r[2]).toMatchObject({
      retracted: true,
      embasePui: 'L2026000103',
      authors: [{ last: 'SYNTH Collaborative Group' }],
    });
  });

  it('CSV : guillemets doublés, retour à la ligne, colonnes reconnues', () => {
    const r = parseCsv(fixture('embase-synthetic.csv'));
    expect(r).toHaveLength(2);
    expect(r[0]?.abstract).toBe('Cas fictif, "entre guillemets", sur deux\nlignes.');
    expect(r[1]).toMatchObject({ isConferenceAbstract: true, embasePui: 'L2027000102' });
  });

  it('XML Embase (structure à confirmer)', () => {
    const r = parseEmbaseXml(fixture('embase-synthetic.xml'));
    expect(r.map((x) => x.embasePui)).toEqual(['L2027000101', 'L2027000104']);
    expect(r[0]?.authors[0]).toEqual({ last: 'Côté-Synth', fore: 'Émilie' });
  });
});

describe('M3-06 import d’une exécution manuelle', () => {
  it('REQ-M3-021, REQ-M3-008 : RIS de 42 notices sans capture refusé ; avec preuve, nombre et heure → completed + SearchRecord', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const s = await approvedStrategy(t, SYNTH_SUBSTANCES.oxycodone);
    at(t, '2027-01-08');
    const run = await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.embase,
    });
    expect(run.status).toBe('manual_pending');
    const spec = t.as('pv_specialist', 'importateur');
    const ins = await t.imports.instructions(spec, run.id);
    expect(ins).toMatchObject({
      sourceCode: 'embase',
      queryText: "'synthetine'/exp",
      windowFrom: '2027-01-01',
      windowTo: '2027-01-07',
    });
    const fileId = await put(t, synthRis(42));
    await expect(
      t.imports.importRun(spec, run.id, {
        fileId,
        format: 'ris',
        reportedCount: 42,
        executedAt: '2027-01-08T14:00:00Z',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    t.clock.set(new Date('2027-01-08T16:00:00Z'));
    const evidenceFileId = await put(t, '%PDF-1.4 capture synthétique', 'application/pdf');
    await expect(
      t.imports.importRun(spec, run.id, {
        fileId,
        format: 'ris',
        reportedCount: 45,
        executedAt: '2027-01-08T14:00:00Z',
        evidenceFileId,
      }),
    ).rejects.toMatchObject({ i18nKey: 'm3.errors.import_count_mismatch' });
    const done = await t.imports.importRun(spec, run.id, {
      fileId,
      format: 'ris',
      reportedCount: 42,
      executedAt: '2027-01-08T14:00:00Z',
      evidenceFileId,
    });
    expect(done).toMatchObject({
      status: 'completed',
      reportedCount: 42,
      retrievedCount: 42,
      newCount: 42,
      evidenceAttachmentId: evidenceFileId,
      rawAttachmentId: fileId,
      executedById: spec.actor.id,
      completedAt: '2027-01-08T14:00:00Z',
    });
    expect(t.searchRecords.get(done.searchRecordId!)).toMatchObject({
      resultsCount: 42,
      query: "'synthetine'/exp",
    });
    const dl = await t.biz.deadlines.listForEntity({
      module: 'm3',
      type: 'm3_lit_run',
      id: run.id as never,
    });
    expect(dl.find((d) => d.rule === 'M3_LIT_MANUAL_IMPORT')?.status).toBe('met');
    expect(dl.find((d) => d.rule === 'M3_LIT_SEARCH_CYCLE')?.status).toBe('open');
  });

  it('écart de nombre justifié accepté ; format non admis refusé', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const s = await approvedStrategy(t, SYNTH_SUBSTANCES.oxycodone);
    at(t, '2027-01-08');
    const run = await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.embase,
    });
    t.clock.set(new Date('2027-01-08T16:00:00Z'));
    const spec = t.as('pv_specialist');
    const evidenceFileId = await put(t, 'capture');
    await expect(
      t.imports.importRun(spec, run.id, {
        fileId: await put(t, '<x/>'),
        format: 'pubmed_xml',
        reportedCount: 0,
        executedAt: '2027-01-08T14:00:00Z',
        evidenceFileId,
      }),
    ).rejects.toMatchObject({ i18nKey: 'm3.errors.import_format_not_allowed' });
    const done = await t.imports.importRun(spec, run.id, {
      fileId: await put(t, fixture('embase-synthetic.csv')),
      format: 'csv',
      reportedCount: 3,
      executedAt: '2027-01-08T14:00:00Z',
      evidenceFileId,
      countMismatchJustification: 'SYNTH une notice sans titre exportable',
    });
    expect(done).toMatchObject({
      status: 'completed',
      retrievedCount: 2,
      reportedCount: 3,
      countMismatchJustification: 'SYNTH une notice sans titre exportable',
    });
  });
});
