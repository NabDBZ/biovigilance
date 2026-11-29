// Tests d'acceptation M5 (spec §13) — jalon D6. Titres identiques à `homologations.feature`.
// Données 100 % synthétiques.
import type { RequestContext } from '@biovigil/contracts';
import { M5_DEADLINE_RULES } from '@biovigil/contracts/m5';
import { SEED_IDS } from '@biovigil/testing';
import { describe, expect, it } from 'vitest';
import { torontoDay } from '../../../src/m5-regwatch/common/dates.js';
import { ModelDEngine, roundHalfEven } from '../../../src/m5-regwatch/npv/engine.js';
import { OGL_ATTRIBUTION_FR } from '../../../src/m5-regwatch/report/report.service.js';
import {
  authorizationAt,
  dealAt,
  smeStatus,
} from '../../../src/m5-regwatch/test-support/authorizations.js';
import { createM5TestBed, type M5TestBed } from '../../../src/m5-regwatch/test-support/setup.js';

const ref = (type: string, id: string) => ({ module: 'm5' as const, type, id: id as never });

const SYNTH_TIMELINE = JSON.stringify({
  scenarios: {
    B: {
      paliers: [
        { id: 'B06', nom: 'SYNTH B06', debut_mois: 4, fin_mois: 16 },
        { id: 'B15', nom: 'SYNTH B15', debut_mois: 16, fin_mois: 24.5, depend_de: ['B06'] },
      ],
    },
  },
});

async function signNext(t: M5TestBed, ctx: RequestContext, id: string) {
  const ch = await t.reports.signChallenge(ctx, id);
  const nonce = t.biz.esign.nonceOf(ch.challengeId) ?? '';
  const idToken = t.biz.oidc.issueIdToken({ sub: ctx.actor.id, nonce });
  return t.reports.sign(ctx, id, { esign: { challengeId: ch.challengeId, idToken } });
}

describe('Fonctionnalité: Homologations, jalons, VAN et rapport mensuel du module M5', () => {
  it('@REQ-M5-027 Scénario: Conversion des mois du plan de référence en dates', async () => {
    const t = createM5TestBed();
    const ra = t.as('regulatory_affairs');
    // Soit le fichier timeline.json importé avec le jour 0 au 2026-12-01 (fichier synthétique)
    await t.baselineImport.importTimeline(ra, 'synthetic/timeline.json', SYNTH_TIMELINE);
    const b = (await t.milestones.listBaselines(ra, 'B'))[0];
    const ms = await t.milestones.listMilestones(ra, b?.id ?? '');
    // Alors B15 → 2028-12-15 et B06 → 2028-03-31
    expect(ms.find((m) => m.planCode === 'B15')?.baseEndDate).toBe('2028-12-15');
    expect(ms.find((m) => m.planCode === 'B06')?.baseEndDate).toBe('2028-03-31');
  });

  it('@REQ-M5-001 Scénario: Dépôt bloqué sans lettre d’autorisation du concédant', async () => {
    const t = createM5TestBed('2027-03-01T15:00:00Z');
    await t.seedReference();
    const p = await t.product({ name: 'Bio-Méthylphénidate ER', strengths: ['36 mg'] });
    await dealAt(t, p.productId, 'negotiation');
    const a = await authorizationAt(t, {
      subtype: 'admin_submission_loa',
      presentationIds: p.presentationIds,
      events: [{ event: 'start' }],
    });
    expect(a.status).toBe('in_preparation');
    await expect(
      t.authorizations.transition(t.as('regulatory_affairs'), a.id, { event: 'submit' }),
    ).rejects.toMatchObject({ details: { reason: 'M5_LOA_REQUIRED' } });
    const denied = t.core.audit
      .all()
      .filter((e) => e.entityId === a.id && e.metadata?.outcome === 'transition_denied');
    expect(denied).toHaveLength(1);
  });

  it('@REQ-M5-004 @REQ-M5-005 Scénario: Frais attendu avec réduction PME et crédit de 25 %', async () => {
    const t = createM5TestBed('2027-05-01T15:00:00Z');
    await t.seedReference();
    await smeStatus(t, '2027-01-10', '2028-01-10');
    const p = await t.product({ name: 'SYNTH-A', strengths: ['30 mg'] });
    await dealAt(t, p.productId, 'loa_received');
    const a = await authorizationAt(t, {
      subtype: 'admin_submission_loa',
      presentationIds: p.presentationIds,
      plannedSubmissionAt: '2027-05-03T14:00:00Z',
      events: [
        { event: 'start' },
        { event: 'submit', at: '2027-05-03T14:00:00Z' },
        { event: 'acknowledge', at: '2027-05-05T14:00:00Z' },
      ],
    });
    t.clock.set(new Date('2027-06-20T15:00:00Z'));
    await t.authorizations.evaluateClocks(t.as('regulatory_affairs'));
    const alerts = await t.store.alerts.list({ type: 'standard_exceeded', entityId: a.id });
    expect(alerts).toHaveLength(1);
    const v = await t.authorizations.get(t.as('regulatory_affairs'), a.id);
    expect(v.serviceStandardCode).toBe('HC_ADMIN_45');
    expect(v.feeExpectedCad).toBe('393.38');
  });

  it('@REQ-M5-005 Scénario: Statut PME expiré au moment du dépôt', async () => {
    const t = createM5TestBed('2027-05-01T15:00:00Z');
    await t.seedReference();
    await smeStatus(t, '2026-05-03', '2027-05-03');
    const p = await t.product({ name: 'SYNTH-B', strengths: ['10 mg'] });
    await dealAt(t, p.productId, 'loa_received');
    const a = await authorizationAt(t, {
      subtype: 'admin_submission_loa',
      presentationIds: p.presentationIds,
      plannedSubmissionAt: '2027-05-02T14:00:00Z',
      events: [{ event: 'start' }],
    });
    await expect(
      t.authorizations.transition(t.as('regulatory_affairs'), a.id, {
        event: 'submit',
        at: '2027-05-04T14:00:00Z',
      }),
    ).rejects.toMatchObject({ details: { reason: 'M5_SME_STATUS_INVALID' } });
  });

  it('@REQ-M5-007 Scénario: Échéance de déclaration de mise en marché', async () => {
    const t = createM5TestBed('2028-06-10T15:00:00Z');
    const p = await t.product({ name: 'SYNTH-C', strengths: ['5 mg'] });
    const dl = await t.authorizations.recordFirstSale(
      t.as('regulatory_affairs'),
      p.presentationIds[0] ?? '',
      '2028-06-10',
    );
    expect(dl.rule).toBe('M5_MARKET_NOTIFICATION_30D');
    expect(torontoDay(dl.dueAt)).toBe('2028-07-10');
    const rule = M5_DEADLINE_RULES.find((r) => r.code === 'M5_MARKET_NOTIFICATION_30D');
    expect(rule?.reminders?.map((r) => ('offset' in r ? r.offset : null))).toEqual([
      'P-10D',
      'P-5D',
      'P-2D',
      'P0D',
    ]);
  });

  it('@REQ-M5-027 Scénario: Glissement d’un jalon et recalcul de la VAN', async () => {
    const t = createM5TestBed('2027-02-01T15:00:00Z');
    const ra = t.as('regulatory_affairs');
    await t.baselineImport.importScenarioD(ra);
    const b = (await t.milestones.listBaselines(ra, 'D'))[0];
    const d15 = (await t.milestones.listMilestones(ra, b?.id ?? '')).find(
      (m) => m.planCode === 'D15',
    );
    expect(d15?.baseEndDate).toBe('2028-05-31');
    // Prévision ramenée à la référence, puis glissement à fin novembre 2028.
    await t.milestones.patch(ra, d15?.id ?? '', { forecastEndDate: '2028-05-31', reason: 'SYNTH' });
    await t.npv.recalculate(ra, { reason: 'Référence de démonstration' });
    const before = (await t.store.npvRuns.list()).length;
    t.clock.set(new Date('2027-02-02T15:00:00Z'));
    await t.core.transactions.run(ra, async (tctx) => {
      for (const m of await t.milestones.milestonesOf(b?.id ?? '')) {
        await t.store.milestones.save(tctx, { ...m, forecastInputDate: null });
      }
    });
    await t.milestones.patch(ra, d15?.id ?? '', {
      forecastEndDate: '2028-11-30',
      reason: 'Glissement SYNTH',
    });
    const runs = (await t.store.npvRuns.list()).filter((r) => !r.isReference);
    expect(runs.length).toBeGreaterThan(before - 1);
    const last = runs.sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime())[0];
    const inputs = last?.inputs as { products: { wave: string; launchMonth: number }[] };
    expect(
      inputs.products.filter((x) => x.wave === 'tdah').every((x) => x.launchMonth === 24),
    ).toBe(true);
    expect(last?.deltaVsReference).toBeLessThan(0);
    expect((await t.store.alerts.list({ type: 'npv_delta' })).length).toBeGreaterThan(0);
  });

  it('@REQ-M5-027 Scénario: Reproduction des valeurs de contrôle du modèle', () => {
    // Paramètres et revenus de référence publiés au §3.6 de la spec (défauts de `run` de
    // model_d.py) ; le fichier model_d.json de Biomed reste à importer pour les autres contrôles.
    const core = (
      [
        ['methylphenidate_er', 9.1, 18],
        ['lisdexamfetamine', 8.0, 18],
        ['amphetamine_xr', 2.4, 18],
        ['buprenorphine_naloxone', 1.6, 21],
        ['methadone', 1.3, 21],
        ['testosterone_inj', 0.4, 21],
        ['tapentadol', 2.0, 24],
        ['hydromorphone_inj', 1.0, 24],
      ] as const
    ).map(([key, revMaturity, launchMonth]) => ({ key, revMaturity, launchMonth }));
    const params = (share_f: number, supply: number, selling: number) => ({
      share_f,
      supply,
      selling,
      fixed: 2.5,
      upfront: 1.5,
      platform: { 2027: 2.0, 2028: 2.1 },
      dev: {},
      erosion: 0.035,
      price_f: 1.0,
      disc: 0.1,
      fixed_start: 2028,
    });
    const engine = new ModelDEngine();
    const base = engine.run(core, params(1, 0.4, 0.23));
    expect(Math.abs(base.npv - 22.9)).toBeLessThanOrEqual(0.05);
    expect(base.paybackYear).toBe(2030);
    expect(Math.abs(base.trough - -7.25)).toBeLessThanOrEqual(0.05);
    expect(Math.abs((base.ebitdaByYear[2033] ?? 0) - 6.89)).toBeLessThanOrEqual(0.05);
    const prudent = engine.run(core, params(0.625, 0.5, 0.25));
    expect(Math.abs(prudent.npv - -1.2)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(engine.run(core, params(1, 0.33, 0.23)).npv - 30.8)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(engine.run(core, params(1.5, 0.33, 0.23)).npv - 55.7)).toBeLessThanOrEqual(
      0.05,
    );
    const delayed = engine.run(
      core.map((c) => ({ ...c, launchMonth: c.launchMonth + 6 })),
      params(1, 0.4, 0.23),
    );
    expect(Math.abs(delayed.npv - 19.4)).toBeLessThanOrEqual(0.05);
    expect(roundHalfEven(base.npv)).toBe(22.9);
  });
  it('@REQ-M5-027 Scénario: Import initial idempotent', async () => {
    const t = createM5TestBed();
    const ra = t.as('regulatory_affairs');
    await t.baselineImport.importTimeline(ra, 'synthetic/timeline.json', SYNTH_TIMELINE);
    await t.baselineImport.importScenarioD(ra);
    const again1 = await t.baselineImport.importTimeline(
      ra,
      'synthetic/timeline.json',
      SYNTH_TIMELINE,
    );
    const again2 = await t.baselineImport.importScenarioD(ra);
    for (const r of [again1, again2]) {
      expect(r.created).toBe(0);
      expect(r.anomalies).toEqual([]);
    }
  });

  it('@REQ-M5-013 Scénario: Renouvellement de la licence RSD', async () => {
    const t = createM5TestBed('2027-01-01T15:00:00Z');
    await t.seedReference();
    const a = await authorizationAt(t, {
      subtype: 'rsd_dealer_licence',
      substanceIds: [SEED_IDS.substanceNarcotic],
      events: [
        { event: 'start' },
        { event: 'submit', at: '2027-04-01T14:00:00Z' },
        { event: 'acknowledge', at: '2027-04-02T14:00:00Z' },
        { event: 'accept', at: '2027-04-05T14:00:00Z' },
        { event: 'issue', at: '2028-03-31T14:00:00Z', number: 'SYNTH-RSD-1' },
        { event: 'activate', at: '2028-03-31T15:00:00Z' },
      ],
    });
    expect(a.expiresAt && torontoDay(a.expiresAt)).toBe('2031-03-31');
    const dl = (await t.platform.deadlines.listForEntity(ref('authorization', a.id))).find(
      (d) => d.rule === 'M5_RSD_RENEWAL_PREP',
    );
    expect(dl && torontoDay(dl.dueAt)).toBe('2030-12-01');
    // Tâche de préparation : ouverte 180 j avant l'expiration (60 j avant l'échéance).
    const rule = M5_DEADLINE_RULES.find((r) => r.code === 'M5_RSD_RENEWAL_PREP');
    expect((rule?.reminders?.[0] as { offset?: string } | undefined)?.offset).toBe('P-60D');
    expect(rule?.taskType).toBe('m5.rsd_renewal');
  });

  it('@REQ-M5-024 Scénario: Rapport mensuel signé et attribution LGO', async () => {
    const t = createM5TestBed('2027-04-01T14:00:00Z');
    const ra = t.as('regulatory_affairs');
    await t.baselineImport.importScenarioD(ra);
    const r = await t.reports.generate(ra, { period: '2027-03' });
    await signNext(t, ra, r.id);
    await signNext(t, t.as('qa'), r.id);
    const ok = await signNext(t, t.as('qp_rsd'), r.id);
    expect(ok.status).toBe('approved');
    const pdf = await t.reports.exportPdf(ra, r.id);
    const text = Buffer.from(pdf.bytes).toString('latin1');
    expect(text).toContain('Licence du gouvernement ouvert');
    expect((await t.reports.content(ra, r.id)).lines).toContain(`${OGL_ATTRIBUTION_FR}.`);
    const doc = await t.biz.documents.get(ra, ok.documentId as never);
    expect(doc.currentVersion.status).toBe('signed');
    await expect(
      t.biz.documents.updateContent(ra, doc.currentVersion.id, {
        tiptapJson: { type: 'doc' },
        revision: 1,
      }),
    ).rejects.toBeDefined();
  });

  it('@REQ-M5-028 Scénario: Double vérification du référentiel des frais', async () => {
    const t = createM5TestBed();
    const ra = t.as('regulatory_affairs');
    const v = await t.reference.propose(ra, 'fees', {
      code: 'HC_FEE_ADMIN_SUB',
      labelFr: 'Présentation administrative',
      labelEn: 'Administrative submission',
      amountCad: '1049.00',
      smeReductionPct: 50,
      creditIfStdMissed: 25,
      effectiveFrom: '2027-04-01',
      sourceUrl: 'https://exemple.test/frais',
    });
    expect(await t.reference.feeAt('HC_FEE_ADMIN_SUB', '2027-06-01')).toBeUndefined();
    await expect(
      t.reference.verify(ra, 'fees', v.id, { decision: 'confirmed' }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await t.reference.verify(t.as('qa'), 'fees', v.id, { decision: 'confirmed' });
    expect((await t.reference.feeAt('HC_FEE_ADMIN_SUB', '2027-06-01'))?.amountCad).toBe(1049);
  });

  it('@REQ-M5-027 Scénario: Le rôle executive_reader lit sans écrire (CR-M5-03)', async () => {
    const t = createM5TestBed('2027-04-01T14:00:00Z');
    const ra = t.as('regulatory_affairs');
    const exec = t.as('executive_reader');
    await t.baselineImport.importScenarioD(ra);
    const r = await t.reports.generate(ra, { period: '2027-03' });
    expect((await t.kpis.dashboard(exec, { scenario: 'D' })).asOf).toBeDefined();
    expect(await t.reports.list(exec)).toHaveLength(0);
    await expect(t.reports.exportPdf(exec, r.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const b = (await t.milestones.listBaselines(exec, 'D'))[0];
    const m = (await t.milestones.listMilestones(exec, b?.id ?? ''))[0];
    await expect(
      t.milestones.patch(exec, m?.id ?? '', { forecastEndDate: '2029-01-31', reason: 'x' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(t.npv.recalculate(exec, { reason: 'x' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
