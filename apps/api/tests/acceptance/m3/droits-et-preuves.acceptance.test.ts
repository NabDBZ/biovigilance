// Tests d'acceptation M3 (spec §13) — droits d'auteur, preuves et synthèse de période (M3-16).
// Titres identiques à `droits-et-preuves.feature`. Données 100 % synthétiques.
import { safetyReportDataLocked, type UUID } from '@biovigil/contracts';
import { addDays } from '@biovigil/contracts/m3';
import { describe, expect, it } from 'vitest';
import { readZip } from '../../../src/m3-literature/evidence/zip.js';
import {
  SYNTH_SOURCES,
  SYNTH_SUBSTANCES,
  approvedStrategy,
  at,
  createM3TestBed,
  errorOf,
  pubmedOnly,
  synthRecord,
} from './support.js';

const PDF = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n2 0 obj << /Type /Page >> endobj\n%%EOF\n',
);

async function withArticle() {
  const t = await createM3TestBed('2027-01-01T15:00:00Z');
  await pubmedOnly(t);
  const s = await approvedStrategy(t, SYNTH_SUBSTANCES.oxycodone, { effectiveFrom: '2027-01-01' });
  t.pubmed.records = [synthRecord('99000601', '2027-01-03')];
  at(t, '2027-01-08');
  await t.runs.create(t.as('pv_specialist'), {
    strategyId: s.strategy.id,
    sourceId: SYNTH_SOURCES.pubmed,
  });
  const [article] = await t.store.list('articles');
  const fileId = (
    await t.core.storage.put(t.core.ctx, {
      bytes: PDF,
      mime: 'application/pdf',
      filename: 'synth.pdf',
    })
  ).fileId as UUID;
  return { t, article: article!, fileId, strategy: s };
}

describe("Fonctionnalité: Droits d'auteur et preuves", () => {
  it("@REQ-M3-023 Scénario: Texte intégral sans voie d'obtention refusé", async () => {
    const { t, article, fileId } = await withArticle();
    expect(
      (await errorOf(t.copies.create(t.as('pv_specialist'), article.id, { fileId }))).code,
    ).toBe('VALIDATION');
  });

  it('@REQ-M3-013 @REQ-M3-016 Scénario: Affichage avec filigrane et audit', async () => {
    const { t, article, fileId } = await withArticle();
    const spec = t.as('pv_specialist', 'lecteur');
    const copy = await t.copies.create(spec, article.id, {
      fileId,
      acquisitionChannel: 'subscription',
    });
    const view = await t.copies.view(spec, copy.id);
    const marks =
      Buffer.from(view.bytes)
        .toString('utf8')
        .match(/%WATERMARK p\d: .*/g) ?? [];
    expect(marks).toHaveLength(view.pages);
    const name = (await t.platform.userName?.(spec.actor.id)) as string;
    for (const m of marks) expect(m).toContain(`${name} — 2027-01-08`);
    const audit = await t.core.audit.query(
      t.as('qa'),
      { entity: { module: 'm3', type: 'm3_article_copy', id: copy.id } },
      { limit: 20 },
    );
    expect(
      audit.items.some(
        (e) => e.action === 'export' && (e.metadata as { kind?: string })?.kind === 'view',
      ),
    ).toBe(true);
  });

  it('@REQ-M3-015 Scénario: Synthèse de période pour le RSA', async () => {
    const t = await createM3TestBed('2027-06-01T15:00:00Z');
    await pubmedOnly(t);
    const sub = SYNTH_SUBSTANCES.lisdexamfetamine;
    await approvedStrategy(t, sub, { effectiveFrom: '2027-06-15' });
    for (let d = '2027-06-16'; d <= '2028-06-20'; d = addDays(d, 1)) {
      at(t, d);
      await t.daily.daily(d);
    }
    t.clock.set(new Date('2028-06-20T15:00:00Z'));
    await t.core.transactions.run(t.core.ctx, (tctx) =>
      t.core.events.forModule('m2').publish(tctx, safetyReportDataLocked, {
        reportId: '019ad420-0000-7000-8000-000000000001' as UUID,
        substanceId: sub,
        periodStart: '2027-06-15',
        periodEnd: '2028-06-14',
        lockedAt: '2028-06-20T15:00:00.000Z' as never,
      }),
    );
    await t.core.flush();
    expect(t.core.events.published('literature.period_summary.ready')[0]?.payload).toMatchObject({
      from: '2027-06-15',
      to: '2028-06-14',
      coverageOk: true,
    });
  });

  it("@REQ-M3-008 @REQ-M3-016 Scénario: Paquet de preuves d'inspection", async () => {
    const { t, strategy } = await withArticle();
    at(t, '2027-01-14');
    await t.runs.create(t.as('pv_specialist'), {
      strategyId: strategy.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    t.pubmed.records = [];
    at(t, '2027-01-20');
    await t.runs.create(t.as('pv_specialist'), {
      strategyId: strategy.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    const qa = t.as('qa');
    const { jobId } = await t.evidence.create(qa, { from: '2027-01-01', to: '2027-01-31' });
    const job = await t.evidence.get(qa, jobId);
    const file = await t.core.storage.get(t.core.ctx, job.fileId);
    const chunks: Uint8Array[] = [];
    const reader = file.stream.getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read())
      chunks.push(r.value as Uint8Array);
    const zip = readZip(Buffer.concat(chunks));
    expect(zip.map((z) => z.name)).toEqual([
      'index.json',
      'journal-executions.json',
      'pieces.json',
    ]);
    expect(JSON.parse(zip[0]!.data.toString('utf8'))).toMatchObject({ runs: 3, nullResults: 1 });
    const audit = await t.core.audit.query(
      qa,
      { entity: { module: 'm3', type: 'm3_evidence_package', id: jobId } },
      { limit: 5 },
    );
    expect(audit.items.map((e) => e.action)).toContain('export');
  });
});
