// Tests d'acceptation M7 (spec §13) — déviations et CAPA (lots M7-14, M7-15).
// Titres identiques à `deviations-capa.feature`. Données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { createM7TestBed, type M7TestBed } from '../../../src/m7-quality/test-support/setup.js';

const OWNER = '01900000-0000-7000-8000-0000000000d1';
const DAY = 86_400_000;

export const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { details?: { reason?: string } }) => `m7.errors.${e.details?.reason ?? '?'}`,
  );

const ref = (type: string, id: string) => ({ module: 'm7' as const, type, id: id as UUID });

async function deadline(t: M7TestBed, type: string, id: string, rule: string) {
  return (await t.biz.deadlines.listForEntity(ref(type, id))).find((d) => d.rule === rule);
}

describe('Fonctionnalité: Déviations et CAPA', () => {
  it('@REQ-M7-027 Scénario: Une déviation planifiée exige une approbation préalable', async () => {
    const t = createM7TestBed();
    const user = t.as(['pv_specialist']);
    // Étant donné une déviation planifiée au statut "opened" sans approbation
    const d = await t.svc.deviations.create(user, {
      planned: true,
      source: 'process',
      description: 'Saisie différée de la file M3 pendant une maintenance (synthétique).',
      detectedAt: t.clock.now().toISOString(),
      ownerId: OWNER,
    });
    expect(d.status).toBe('opened');
    // Quand l'utilisateur tente de la marquer "appliquée"
    // Alors l'action est refusée avec "m7.errors.planned_deviation_not_approved"
    expect(await reasonOf(t.svc.deviations.act(user, d.id, 'apply', {}))).toBe(
      'm7.errors.planned_deviation_not_approved',
    );
    // Quand l'AQ l'approuve par une signature "approved"
    const qa = t.as(['qa']);
    const approval = await t.svc.deviations.signChallenge(qa, d.id, {
      decision: 'approve_planned',
    });
    await t.svc.deviations.act(qa, d.id, 'approve', { esign: t.proof(qa, approval) });
    // Alors elle peut être appliquée
    const applied = await t.svc.deviations.act(user, d.id, 'apply', {});
    expect(applied.appliedAt).not.toBeNull();
    expect(applied.approvedBeforeAt! <= applied.appliedAt!).toBe(true);
  });

  it('@REQ-M7-018 @REQ-M7-027 Scénario: Un incident critique est enquêté, sa cause fondamentale alimente une CAPA', async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    // Étant donné une déviation de source "system_incident" ouverte avec une échéance d'enquête de 30 jours
    const d = await t.svc.deviations.create(t.as(['admin_system']), {
      planned: false,
      source: 'system_incident',
      description: 'Indisponibilité du relais d’outbox pendant 3 h (synthétique).',
      detectedAt: t.clock.now().toISOString(),
      ownerId: OWNER,
    });
    const dl = await deadline(t, 'deviation', d.id, 'M7_DEVIATION_INVESTIGATION');
    expect(dl?.status).toBe('open');
    expect(Math.floor((new Date(dl!.dueAt).getTime() - t.clock.now().getTime()) / DAY)).toBe(30);
    expect(t.core.events.published('quality.deviation.opened')).toHaveLength(1);
    // Quand l'enquête conclut, signature à l'appui, à une cause fondamentale systémique
    await t.svc.deviations.patch(qa, d.id, { status: 'under_investigation' });
    expect(await reasonOf(t.svc.deviations.patch(qa, d.id, { status: 'capa_required' }))).toBe(
      'm7.errors.root_cause_required',
    );
    const investigation = { rootCause: 'Surveillance du relais absente.', systemic: true };
    const challenge = await t.svc.deviations.signChallenge(qa, d.id, {
      decision: 'capa_required',
      ...investigation,
    });
    // (un instantané différent de celui du défi est refusé, REQ-M7-019)
    expect(
      await reasonOf(
        t.svc.deviations.patch(qa, d.id, {
          status: 'capa_required',
          rootCause: 'Autre cause.',
          systemic: true,
          esign: t.proof(qa, challenge),
        }),
      ),
    ).toBe('m7.errors.signature_target_mismatch');
    const concluded = await t.svc.deviations.patch(qa, d.id, {
      status: 'capa_required',
      ...investigation,
      esign: t.proof(
        qa,
        await t.svc.deviations.signChallenge(qa, d.id, {
          decision: 'capa_required',
          ...investigation,
        }),
      ),
    });
    // Alors la déviation passe à "capa_required" et l'échéance d'enquête est respectée
    expect(concluded.status).toBe('capa_required');
    expect((await deadline(t, 'deviation', d.id, 'M7_DEVIATION_INVESTIGATION'))?.status).toBe(
      'met',
    );
    // Et elle ne peut pas être close tant que sa CAPA n'est pas close
    await t.svc.capas.create(qa, {
      sourceType: 'deviation',
      sourceId: d.id,
      actionType: 'corrective',
      description: 'Ajouter une alerte de supervision du relais.',
      ownerId: OWNER,
      dueAt: new Date(t.clock.now().getTime() + 30 * DAY).toISOString(),
      effectivenessCriteria: 'Aucune interruption non détectée sur 90 jours.',
    });
    expect(
      await reasonOf(
        t.svc.deviations.patch(qa, d.id, {
          status: 'closed',
          esign: await t.esign(qa, { snapshot: { deviation: d.id } }),
        }),
      ),
    ).toBe('m7.errors.capa_open');
  });

  it("@REQ-M7-018 @REQ-M7-030 @REQ-M7-032 Scénario: Cycle d'une CAPA avec vérification de l'efficacité", async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    const head = t.as(['pv_head']);
    // Étant donné une CAPA issue d'une observation de risque 1
    const c = await t.svc.capas.create(head, {
      sourceType: 'inspection',
      sourceId: '01900000-0000-7000-8000-0000000000f1',
      gvpRiskLevel: 1,
      actionType: 'corrective',
      description: 'Déclarer les ICSR graves en retard et corriger la file.',
      ownerId: OWNER,
      dueAt: new Date(t.clock.now().getTime() + 5 * DAY).toISOString(),
      effectivenessCriteria: '100 % des ICSR graves déclarés dans les 15 jours sur 3 mois.',
    });
    // Alors l'échéance M7_CAPA_PLAN est d'au plus 5 jours
    const plan = await deadline(t, 'capa', c.id, 'M7_CAPA_PLAN');
    expect(new Date(plan!.dueAt).getTime() - t.clock.now().getTime()).toBeLessThanOrEqual(5 * DAY);
    // Quand le plan est approuvé puis la CAPA mise en œuvre
    await t.svc.capas.patch(head, c.id, {
      status: 'in_progress',
      esign: t.proof(
        head,
        await t.svc.capas.signChallenge(head, c.id, { decision: 'in_progress' }),
      ),
    });
    expect((await deadline(t, 'capa', c.id, 'M7_CAPA_PLAN'))?.status).toBe('met');
    await t.svc.capas.patch(head, c.id, { status: 'implemented' });
    // Alors l'échéance M7_CAPA_EFFECTIVENESS est ouverte à 90 jours
    const eff = await deadline(t, 'capa', c.id, 'M7_CAPA_EFFECTIVENESS');
    expect(Math.floor((new Date(eff!.dueAt).getTime() - t.clock.now().getTime()) / DAY)).toBe(90);
    // Quand la vérification conclut à l'inefficacité
    await t.svc.capas.patch(qa, c.id, { status: 'effectiveness_check' });
    const re = await t.svc.capas.patch(qa, c.id, { status: 'reopened', effective: false });
    // Alors la CAPA est rouverte
    expect(re.status).toBe('reopened');
    // Quand elle est de nouveau mise en œuvre puis jugée efficace par l'AQ
    await t.svc.capas.patch(head, c.id, { status: 'in_progress' });
    await t.svc.capas.patch(head, c.id, { status: 'implemented' });
    await t.svc.capas.patch(qa, c.id, { status: 'effectiveness_check' });
    expect(
      await reasonOf(
        t.svc.capas.patch(head, c.id, {
          status: 'closed',
          effective: true,
          esign: await t.esign(head, { snapshot: { capa: c.id } }),
        }),
      ),
    ).not.toBe('ok');
    const closed = await t.svc.capas.patch(qa, c.id, {
      status: 'closed',
      effective: true,
      esign: t.proof(qa, await t.svc.capas.signChallenge(qa, c.id, { decision: 'closed' })),
    });
    // Alors elle est close et l'événement "quality.capa.closed" est publié
    expect(closed.status).toBe('closed');
    expect(t.core.events.published('quality.capa.closed')).toHaveLength(1);
  });
});
