// Tests d'acceptation M7 (spec §13) — revues techniques (lot M7-20).
// Titres identiques à `reviews.feature`. Données 100 % synthétiques.
import { describe, expect, it } from 'vitest';
import { programRef } from '../../../src/m7-quality/reviews/reviews.service.js';
import { inventoryWithEfvp } from '../../../src/m7-quality/test-support/fixtures.js';
import { createM7TestBed } from '../../../src/m7-quality/test-support/setup.js';

const DAY = 86_400_000;
const FILE = '01900000-0000-7000-8000-000000000401';

const restore = (integrityOk = true) => ({
  kind: 'restore_test',
  backupDate: '2026-12-06',
  scope: 'db',
  rtoMinutes: 45,
  rpoMinutes: 15,
  integrityOk,
  evidenceFileIds: [FILE],
});

describe("Fonctionnalité: Revues techniques d'exploitation", () => {
  it('@REQ-M7-012 @REQ-M7-021 Scénario: Test de restauration trimestriel manqué', async () => {
    const t = createM7TestBed();
    const admin = t.as(['admin_system']);
    // Étant donné un dernier test de restauration il y a 93 jours
    await t.svc.reviews.record(admin, 'restore_test', restore());
    expect((await t.svc.reviews.restoreStatus()).overdue).toBe(false);
    t.clock.advance(93 * DAY);
    // Quand la règle M7_RESTORE_TEST s'exécute
    const deliveries = await t.biz.deadlines.tick();
    // Alors admin_system et qa reçoivent une alerte
    const roles = deliveries
      .filter((d) => d.kind === 'escalation')
      .flatMap((d) => d.to)
      .map((r) => (r as { role?: string }).role);
    expect(roles).toEqual(expect.arrayContaining(['admin_system', 'qa']));
    const [dl] = await t.biz.deadlines.listForEntity(programRef('restore_test'));
    expect(dl?.status).toBe('missed');
    // Et l'indicateur « systèmes informatisés » du tableau GUI-0063 passe en alerte
    expect((await t.svc.reviews.restoreStatus()).overdue).toBe(true);
  });

  it("@REQ-M7-014 Scénario: Rupture de la chaîne de hachage de la piste d'audit", async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    // Étant donné une revue de piste d'audit sur M1
    await t.svc.reviews.record(t.as(['admin_system']), 'access_review', {
      kind: 'access_review',
      periodTo: '2026-12-06',
      usersChecked: 12,
      removals: 1,
    });
    // Quand la vérification de la chaîne de hachage échoue
    t.core.audit.tamperForTest(1n, { reason: 'altération synthétique' });
    const r = await t.svc.reviews.record(qa, 'audit_trail_review', {
      kind: 'audit_trail_review',
      scope: 'M1 : cas ICSR',
      method: 'random',
      sampleSize: 25,
      hashChainOk: true,
    });
    // Alors une déviation de source "system_incident" est ouverte
    expect(r.deviationId).not.toBeNull();
    const d = await t.svc.deviations.get(qa, r.deviationId!);
    expect(d.source).toBe('system_incident');
    // Et une CAPA est requise
    expect(d.status).toBe('capa_required');
    expect(r.summary).toContain('rompue');
  });

  it("@REQ-M7-016 @REQ-M7-017 Scénario: Revue périodique d'un système et revue des accès", async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    // Étant donné le système "BioVigil" de l'inventaire et des changements et déviations dans la période
    const systemId = await inventoryWithEfvp(t);
    await t.svc.deviations.create(t.as(['pv_specialist']), {
      planned: false,
      source: 'process',
      description: 'Écart de procédure synthétique.',
      detectedAt: t.clock.now().toISOString(),
      ownerId: '01900000-0000-7000-8000-0000000000d1',
    });
    // Quand l'AQ consigne la revue périodique "remains_validated"
    const r = await t.svc.reviews.record(qa, 'periodic_review', {
      kind: 'periodic_review',
      systemId,
      periodFrom: '2026-01-01',
      periodTo: '2026-12-31',
      conclusion: 'remains_validated',
    });
    // Alors les intrants agrégés de la période sont enregistrés et la prochaine revue est planifiée
    expect(r.summary).toBe('remains_validated');
    const row = await t.store.get<{ inputs: { deviations: number } }>('m7PeriodicReview', r.id);
    expect(row?.inputs.deviations).toBe(1);
    const [next] = await t.biz.deadlines.listForEntity(programRef('periodic_review', systemId));
    expect(next).toMatchObject({ rule: 'M7_PERIODIC_REVIEW', status: 'open' });
    expect(t.core.events.published('validation.periodic_review.completed')).toHaveLength(1);
    // Quand admin_system consigne la revue des accès
    await t.svc.reviews.record(t.as(['admin_system']), 'access_review', {
      kind: 'access_review',
      periodTo: '2026-12-06',
      usersChecked: 12,
      removals: 0,
    });
    // Alors l'échéance M7_ACCESS_REVIEW suivante est planifiée à 90 jours
    const [acc] = await t.biz.deadlines.listForEntity(programRef('access_review'));
    expect(Math.floor((new Date(acc!.dueAt).getTime() - t.clock.now().getTime()) / DAY)).toBe(90);
  });
});
