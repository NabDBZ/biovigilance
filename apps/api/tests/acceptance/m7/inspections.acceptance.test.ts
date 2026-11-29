// Tests d'acceptation M7 (spec §13) — inspections, mode inspecteur, tableau GUI-0063 (lots M7-21 à M7-23).
// Titres identiques à `inspections.feature`. Données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { signedVersion } from '../../../src/m7-quality/test-support/fixtures.js';
import { createM7TestBed, type M7TestBed } from '../../../src/m7-quality/test-support/setup.js';

const ASSIGNEE = '01900000-0000-7000-8000-000000000501' as UUID;
const INSPECTOR = '01900000-0000-7000-8000-000000000502' as UUID;
const HOUR = 3_600_000;

async function inProgress(t: M7TestBed) {
  const head = t.as(['pv_head']);
  const i = await t.svc.inspections.create(head, {
    authority: 'HC_GVP',
    inspectors: [{ name: 'Inspecteur synthétique', title: 'Inspecteur BPV' }],
  });
  await t.svc.inspections.patch(head, i.id, { status: 'in_progress' });
  return { head, id: i.id };
}

describe('Fonctionnalité: Inspections BPV', () => {
  it("@REQ-M7-032 @REQ-M7-033 Scénario: Demande d'un inspecteur suivie sur 72 heures", async () => {
    // lundi 7 décembre 2026, 10 h HE = 15 h UTC
    const t = createM7TestBed('2026-12-07T15:00:00Z');
    // Étant donné une inspection BPV en cours
    const { head, id } = await inProgress(t);
    expect((await t.svc.inspections.get(head, id)).inspectors).toEqual([
      { name: { masked: true }, title: { masked: true } },
    ]);
    // Quand pv_head consigne une demande à 10 h HE le lundi
    const r = await t.svc.inspections.requests.create(head, id, {
      requestedAt: '2026-12-07T15:00:00Z',
      description: 'Dossiers des ICSR graves de 2026',
      assigneeId: ASSIGNEE,
    });
    // Alors l'échéance est fixée à 10 h HE le jeudi
    expect(r.dueAt).toBe('2026-12-10T15:00:00.000Z');
    // Et un rappel est envoyé à +4 h et à +24 h si la demande n'est pas servie
    t.clock.advance(4 * HOUR + 60_000);
    const first = await t.biz.deadlines.tick();
    t.clock.advance(20 * HOUR);
    const second = await t.biz.deadlines.tick();
    expect(first.filter((d) => d.kind === 'reminder')).toHaveLength(1);
    expect(second.filter((d) => d.kind === 'reminder')).toHaveLength(1);
    const served = await t.svc.inspections.provide(head, r.id, {
      providedRefs: ['export:icsr-graves-2026'],
    });
    expect(served.providedAt).not.toBeNull();
    const [dl] = await t.biz.deadlines.listForEntity({
      module: 'm7',
      type: 'inspector_request',
      id: r.id as UUID,
    });
    expect(dl?.status).toBe('met');
  });

  it("@REQ-M7-032 Scénario: Chaque observation reçoit une CAPA et l'inspection ne se clôt qu'une fois les CAPA closes", async () => {
    const t = createM7TestBed();
    const { head, id } = await inProgress(t);
    // Étant donné une inspection dont l'avis de fin est reçu sans délai de réponse dans la lettre
    const exit = await t.svc.inspections.patch(head, id, {
      status: 'exit_notice_received',
      rating: 'NC',
    });
    // Alors l'échéance de réponse est fixée à 15 jours par défaut
    expect(
      Math.round((new Date(exit.responseDueAt!).getTime() - t.clock.now().getTime()) / (24 * HOUR)),
    ).toBe(15);
    // Quand une observation de risque 1 est consignée
    const o = await t.svc.inspections.observations.create(head, id, {
      number: '1',
      riskLevel: 1,
      category: 'adverse_reaction_reporting',
      text: 'ICSR graves non déclarés (synthétique).',
    });
    // Alors une CAPA de risque 1 lui est liée et "inspection.observation.recorded" est publié
    const capa = await t.svc.capas.get(head, o.capaIds[0]!);
    expect(capa).toMatchObject({ gvpRiskLevel: 1, sourceType: 'inspection' });
    expect(t.core.events.published('inspection.observation.recorded')).toHaveLength(1);
    // Et l'inspection ne peut pas être close tant que la CAPA est ouverte
    await t.svc.inspections.patch(head, id, {
      status: 'responded',
      responseSentSubmissionId: '01900000-0000-7000-8000-000000000601',
    });
    await expect(t.svc.inspections.patch(head, id, { status: 'closed' })).rejects.toMatchObject({
      details: { reason: 'capa_open' },
    });
    const [resp] = await t.biz.deadlines.listForEntity({
      module: 'm7',
      type: 'inspection',
      id: id as UUID,
    });
    expect(resp).toMatchObject({ rule: 'M7_INSPECTION_RESPONSE', status: 'met' });
  });

  it('@REQ-M7-017 @REQ-M7-022 @REQ-M7-013 @REQ-M7-023 Scénario: Le mode inspecteur est limité et tracé', async () => {
    const t = createM7TestBed('2026-12-07T15:00:00Z');
    const { head, id } = await inProgress(t);
    t.directory.set('read_only_auditor', [INSPECTOR]);
    // Étant donné une session inspecteur limitée au module M1 et valide jusqu'à 17 h
    const s = await t.svc.inspector.open(head, id, {
      userId: INSPECTOR,
      scopeModules: ['m1'],
      startsAt: '2026-12-07T15:00:00Z',
      endsAt: '2026-12-07T22:00:00Z',
      justification: 'Inspection BPV annoncée (synthétique)',
    });
    expect(t.m0Sessions.size).toBe(1);
    expect(t.core.events.published('inspection.session.started')).toHaveLength(1);
    const insp = t.as(['read_only_auditor'], INSPECTOR);
    // Quand l'inspecteur ouvre un cas ICSR
    await t.svc.inspector.assertAccess(insp, 'm1', {
      type: 'icsr_case',
      id: '01900000-0000-7000-8000-000000000701',
    });
    // Alors la consultation est inscrite à la piste d'audit
    expect(
      t.core.audit
        .all()
        .some(
          (e) =>
            e.entityId === s.id && (e.metadata as { consultation?: boolean } | null)?.consultation,
        ),
    ).toBe(true);
    await expect(
      t.svc.inspector.assertAccess(insp, 'm1', { type: 'icsr_case', id: s.id }, true),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    // Quand il tente d'ouvrir le module M4
    // Alors l'accès est refusé
    await expect(
      t.svc.inspector.assertAccess(insp, 'm4', { type: 'recall', id: s.id }),
    ).rejects.toMatchObject({
      details: { cause: 'out_of_scope' },
    });
    // Quand une copie conforme lui est remise
    const v = await signedVersion(t, 'SYNTH PNF-PV-001');
    const copy = await t.svc.inspector.copy(head, s.id, { documentVersionId: v });
    // Alors elle porte les métadonnées, l'historique et le filigrane « Copie pour inspection »
    expect(copy.watermark).toMatch(/^Copie pour inspection — /);
    expect(copy.metadata.signatures.map((x) => x.meaning)).toEqual(['reviewed', 'approved']);
    expect([...t.m0Sessions.values()][0]?.items).toEqual([v]);
    // Quand il est 17 h 01
    t.clock.advance(7 * HOUR + 60_000);
    // Alors la session est expirée
    await expect(
      t.svc.inspector.assertAccess(insp, 'm1', { type: 'icsr_case', id: s.id }),
    ).rejects.toMatchObject({
      details: { cause: 'session_expired' },
    });
    const revoked = await t.svc.inspector.revoke(head, s.id);
    expect(revoked.revokedAt).not.toBeNull();
  });

  it('@REQ-M7-032 @REQ-M7-012 Scénario: Le tableau GUI-0063 signale les écarts avec un risque indicatif', async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    // Étant donné aucune PNF de PV en vigueur et aucun test de restauration
    await t.svc.sops.loadCatalogue(qa);
    // Quand pv_head consulte le tableau de préparation à l'inspection
    const d = await t.svc.dashboards.gvp(t.as(['pv_head']), {
      from: '2026-01-01',
      to: '2026-12-31',
    });
    const by = (code: string) => d.indicators.find((i) => i.code === code)!;
    // Alors l'indicateur « Procédures » est en alerte avec un risque potentiel 2
    expect(by('pv_sops_effective')).toMatchObject({
      numerator: 0,
      denominator: 15,
      alert: true,
      potentialRisk: 2,
    });
    // Et l'indicateur « systèmes informatisés » est en alerte
    expect(by('quarterly_restore_test')).toMatchObject({ alert: true });
    expect(d.disclaimerKey).toBe('m7.gvp.indicative_only');
  });
});
