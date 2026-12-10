// Tests unitaires des CAPA (lot M7-15) : preuve du jour 0 de `M7_CAPA_PLAN` et signatures
// `approved` sur l'instantané calculé par M7 (DC-M0-ESIGN). Données 100 % synthétiques.
import { SigningRuleRegistry } from '@biovigil/esign';
import { M7_CAPA_PLAN_DAYS } from '@biovigil/contracts/m7';
import type { DeadlineService, UUID } from '@biovigil/contracts';
import { describe, expect, it, vi } from 'vitest';
import { M7_SIGNING_RULES, registerM7SigningRules } from '../common/signing-rules.js';
import { createM7TestBed, requireDay0Evidence } from '../test-support/setup.js';

const OWNER = '01900000-0000-7000-8000-0000000000d1';
const DAY = 86_400_000;

const reason = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { details?: { reason?: string }; message?: string }) =>
      e.details?.reason ?? e.message ?? String(e),
  );

function capaInput(t: ReturnType<typeof createM7TestBed>, gvpRiskLevel?: 1 | 2 | 3) {
  return {
    sourceType: 'inspection' as const,
    sourceId: '01900000-0000-7000-8000-0000000000f1',
    ...(gvpRiskLevel ? { gvpRiskLevel } : {}),
    actionType: 'corrective' as const,
    description: 'Corriger la file des ICSR (synthétique).',
    ownerId: OWNER,
    dueAt: new Date(t.clock.now().getTime() + 20 * DAY).toISOString(),
    effectivenessCriteria: 'Aucun retard sur 3 mois.',
  };
}

describe('REQ-M7-018 CAPA : preuve du jour 0 de M7_CAPA_PLAN', () => {
  it('le banc reproduit le moteur réel : une planification sans preuve du jour 0 est refusée', async () => {
    const t = createM7TestBed();
    const strict = requireDay0Evidence(t.biz.deadlines.forModule('m7'));
    const ctx = t.as(['qa']);
    await expect(
      t.core.transactions.run(ctx, (tctx) =>
        strict.schedule(tctx, {
          rule: 'M7_CAPA_PLAN',
          entity: { module: 'm7', type: 'capa', id: OWNER as never },
          day0: '2026-12-07' as never,
          day0At: t.clock.now().toISOString() as never,
        }),
      ),
    ).rejects.toMatchObject({ i18nKey: 'errors.deadlines.day0_evidence_required' });
  });

  it('la création planifie M7_CAPA_PLAN avec la preuve du jour 0 (ouverture de la CAPA)', async () => {
    const t = createM7TestBed();
    const schedule = vi.spyOn(t.platform.deadlines as DeadlineService, 'schedule');
    const c = await t.svc.capas.create(t.as(['qa']), capaInput(t));
    expect(c.status).toBe('planned');
    const input = schedule.mock.calls.find(([, i]) => i.rule === 'M7_CAPA_PLAN')?.[1];
    expect(input?.day0At).toBe(t.clock.now().toISOString());
    expect(input?.day0Evidence?.note).toContain(c.number);
    // Sans variante : l'échéance vient du registre (aucun plafond calculé par M7).
    expect(input?.notAfter).toBeUndefined();
  });

  it('risque 1 GVP : plafond de la variante du registre, preuve du jour 0 comprise', async () => {
    const t = createM7TestBed();
    const schedule = vi.spyOn(t.platform.deadlines as DeadlineService, 'schedule');
    const c = await t.svc.capas.create(t.as(['pv_head']), capaInput(t, 1));
    const input = schedule.mock.calls.find(([, i]) => i.rule === 'M7_CAPA_PLAN')?.[1];
    expect(input?.day0Evidence?.note).toContain('risque 1 GVP');
    expect(new Date(input!.notAfter!).getTime() - t.clock.now().getTime()).toBe(
      M7_CAPA_PLAN_DAYS.gvpRisk1 * DAY,
    );
    const [plan] = await t.biz.deadlines.listForEntity({
      module: 'm7',
      type: 'capa',
      id: c.id as UUID,
    });
    expect(plan?.status).toBe('open');
  });
});

describe('REQ-M7-019 CAPA : signature `approved` liée à l’instantané', () => {
  it('défi seulement depuis un état admis, puis consommé par la transition', async () => {
    const t = createM7TestBed();
    const head = t.as(['pv_head']);
    const c = await t.svc.capas.create(head, capaInput(t));
    await expect(
      reason(t.svc.capas.signChallenge(head, c.id, { decision: 'closed' })),
    ).resolves.toBe('invalid_transition');
    const challenge = await t.svc.capas.signChallenge(head, c.id, { decision: 'in_progress' });
    expect(challenge.meaning).toBe('approved');
    const started = await t.svc.capas.patch(head, c.id, {
      status: 'in_progress',
      esign: t.proof(head, challenge),
    });
    expect(started.status).toBe('in_progress');
    await expect(
      reason(t.svc.capas.signChallenge(head, c.id, { decision: 'in_progress' })),
    ).resolves.toBe('invalid_transition');
  });

  it('une signature d’une autre entité est refusée (signature_target_mismatch)', async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    const a = await t.svc.capas.create(qa, capaInput(t));
    const b = await t.svc.capas.create(qa, capaInput(t));
    const forA = await t.svc.capas.signChallenge(qa, a.id, { decision: 'in_progress' });
    await expect(
      reason(t.svc.capas.patch(qa, b.id, { status: 'in_progress', esign: t.proof(qa, forA) })),
    ).resolves.toBe('signature_target_mismatch');
    expect((await t.svc.capas.get(qa, b.id)).status).toBe('planned');
  });
});

describe('Règles de signature de M7 déclarées à @biovigil/esign', () => {
  it('déclare change_request, deviation et capa (`approved`), une seule fois', () => {
    const registry = new SigningRuleRegistry();
    expect(registerM7SigningRules(registry)).toBe(M7_SIGNING_RULES.length);
    expect(registerM7SigningRules(registry)).toBe(0);
    for (const type of ['change_request', 'deviation', 'capa']) {
      expect(registry.snapshotRule('m7', type, 'approved')).toBeDefined();
    }
    expect(registerM7SigningRules(undefined)).toBe(0);
  });
});
