/**
 * Génère les réponses synthétiques de l'API de M8 utilisées par les tests Playwright et les
 * captures du jalon D8 (`apps/web/tests/fixtures/m8/*.json`) : mêmes services et même moteur que
 * l'API réelle, sur le jeu fixe `fixture-kpi@1` (période 2027-01-01 → 2027-02-28), définitions
 * approuvées, un instantané de comité signé, un rapport mensuel signé. Données synthétiques.
 *
 * `pnpm --filter @biovigil/api exec tsx src/m8-stats/test-support/generate-web-fixtures.ts`
 *
 * @packageDocumentation
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { approveCatalogue, createM8TestBed, proofFor, serviceContext } from './setup.js';

const OUT = new URL('../../../../web/tests/fixtures/m8/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const write = (name: string, data: unknown) =>
  writeFileSync(new URL(name, OUT), `${JSON.stringify(data, null, 2)}\n`);

const F = {
  from: '2027-01-01',
  to: '2027-02-28',
  asOf: '2027-03-01T05:00:00.000Z',
  granularity: 'month',
};

async function main() {
  const t = createM8TestBed('2027-03-01T15:00:00Z');
  await approveCatalogue(t);
  const qa = t.as('qa');
  const exec = t.as('executive_reader');

  write('metrics.json', await t.query.metrics(qa));
  for (const name of ['products', 'protocols', 'compliance'] as const) {
    write(`dashboard-${name}.json`, await t.query.dashboard(qa, name, F));
    write(`dashboard-${name}-executive.json`, await t.query.dashboard(exec, name, F));
  }

  // Instantané de comité : créé, figé, soumis, signé.
  const ra = t.as('regulatory_affairs');
  const draft = await t.snapshots.create(ra, {
    title: 'Comité de pharmacovigilance — février 2027',
    kind: 'committee',
    metrics: ['KPI-M8-001', 'KPI-M8-002', 'KPI-M8-050', 'KPI-M8-052'],
    filters: F,
    audience: 'internal',
  });
  await t.snapshots.freeze(ra, { id: draft.id });
  await t.snapshots.submit(ra, { id: draft.id });
  const ch = await t.snapshots.signChallenge(qa, { id: draft.id });
  const signed = await t.snapshots.sign(
    qa,
    { id: draft.id },
    { esign: proofFor(t, qa, ch.challengeId) },
  );
  // Second instantané resté figé (en attente de signature).
  const pending = await t.snapshots.create(ra, {
    title: 'Suivi des protocoles — janvier 2027',
    kind: 'adhoc',
    metrics: ['KPI-M8-040', 'KPI-M8-043'],
    filters: { ...F, to: '2027-01-31' },
    audience: 'internal',
  });
  const pendingFrozen = await t.snapshots.freeze(ra, { id: pending.id });
  const list = await t.snapshots.list(qa);
  write('snapshots.json', list);
  write(`snapshot-${signed.id}.json`, signed);
  write(`snapshot-${pendingFrozen.id}.json`, pendingFrozen);

  // Rapport mensuel de janvier : généré, signé (authored, reviewed, approved), diffusé.
  t.clock.set(new Date('2027-02-01T15:00:00Z'));
  const report = await t.execReports.generate(serviceContext(t), { month: '2027-01' });
  for (const [who, meaning] of [
    [t.as('regulatory_affairs'), 'authored'],
    [t.as('pv_head'), 'reviewed'],
    [qa, 'approved'],
  ] as const) {
    const c = await t.execReports.signChallenge(who, { month: '2027-01' }, { meaning });
    await t.execReports.sign(
      who,
      { month: '2027-01' },
      { meaning, esign: proofFor(t, who, c.challengeId) },
    );
  }
  await t.execReports.distribute(t.as('regulatory_affairs'), { month: '2027-01' });
  write('exec-reports.json', await t.execReports.list(qa));
  write('summary.json', {
    snapshotId: signed.id,
    pendingId: pendingFrozen.id,
    reportId: report.id,
  });
  process.stdout.write('Réponses synthétiques de M8 écrites.\n');
}

void main();
