// Tests d'acceptation M7 (spec §13) — gestion des changements (lot M7-13).
// Titres identiques à `changes.feature`. Données 100 % synthétiques.
import { activeRulesOf } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { seed } from '../../../src/m7-quality/test-support/fixtures.js';
import { createM7TestBed, type M7TestBed } from '../../../src/m7-quality/test-support/setup.js';

const REQUESTER = '01900000-0000-7000-8000-0000000000c1';

async function draft(t: M7TestBed, category = 'major') {
  const author = t.as(['pv_specialist'], REQUESTER);
  const c = await t.svc.changes.create(author, {
    title: 'SYNTH règle M1',
    description: 'Ajuster la règle d’échéance de M1 (synthétique).',
    reason: 'Correction',
    category,
    linkedPrUrls: ['https://git.exemple.test/biovigil/pull/42'],
  });
  return { author, id: c.id };
}

const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { details?: { reason?: string } }) => `m7.errors.${e.details?.reason ?? '?'}`,
  );

describe('Fonctionnalité: Gestion des changements', () => {
  it("@REQ-M7-015 Scénario: L'analyse d'impact propose les REQ touchés", async () => {
    const t = createM7TestBed();
    const m1Reqs = [...new Set(activeRulesOf('m1').flatMap((r) => r.reqs))].filter((r) =>
      r.startsWith('REQ-M1-'),
    );
    await seed(t, 'm7TestCase', {
      key: 'apps/api/tests/acceptance/m1/delais.acceptance.test.ts::it::delais',
      type: 'acceptance',
      filePath: 'apps/api/tests/acceptance/m1/delais.acceptance.test.ts',
      title: 'délais M1',
      reqCodes: [m1Reqs[0]],
      active: true,
    });
    await seed(t, 'm7TestCase', {
      key: 'apps/api/tests/acceptance/m4/x.acceptance.test.ts::it::x',
      type: 'acceptance',
      filePath: 'apps/api/tests/acceptance/m4/x.acceptance.test.ts',
      title: 'M4',
      reqCodes: ['REQ-M4-001'],
      active: true,
    });
    // Étant donné une demande de changement liée à une PR qui modifie "packages/deadlines/rules/m1"
    const { author, id } = await draft(t);
    await t.svc.changes.act(author, id, 'submit', {});
    // Quand l'analyse d'impact s'exécute
    const qa = t.as(['qa']);
    const impact = await t.svc.changes.analyzeImpact(qa, id, {
      changedPaths: ['packages/deadlines/rules/m1'],
    });
    // Alors les REQ de M1 liés aux règles d'échéance sont listés
    expect(m1Reqs.length).toBeGreaterThan(0);
    expect(impact.impactedReqCodes).toEqual([...m1Reqs].sort());
    expect(impact.modules).toEqual(['m1']);
    expect(impact.ruleCodes.every((c) => c.startsWith('M1_'))).toBe(true);
    // Et les tests de régression correspondants sont proposés pour la revalidation
    expect(impact.regressionTests.map((x) => x.filePath)).toEqual([
      'apps/api/tests/acceptance/m1/delais.acceptance.test.ts',
    ]);
    expect((await t.svc.changes.get(qa, id)).impactedReqCodes).toEqual(impact.impactedReqCodes);
  });

  it("@REQ-M7-015 @REQ-M7-025 @REQ-M7-005 Scénario: Un changement qui touche la PV exige l'approbation de pv_head puis de l'AQ", async () => {
    const t = createM7TestBed();
    // Étant donné une demande de changement qui touche des REQ de M1
    const { author, id } = await draft(t);
    await t.svc.changes.act(author, id, 'submit', {});
    const admin = t.as(['admin_system']);
    await t.svc.changes.patch(admin, id, {
      gxpImpact: true,
      impactedReqCodes: ['REQ-M1-002'],
      revalidationScope: 'Tests d’acceptation M1 (délais).',
    });
    await t.svc.changes.act(admin, id, 'submit', {});
    // Quand le demandeur tente d'approuver sa propre demande
    const self = t.as(['pv_head', 'pv_specialist'], REQUESTER);
    expect(
      await reasonOf(
        t.svc.changes.act(self, id, 'approve', {
          esign: await t.esign(self, { snapshot: { change: id } }),
        }),
      ),
    ).toBe('m7.errors.self_approval');
    // Alors l'action est refusée avec "m7.errors.self_approval"
    // Quand pv_head puis qa signent "approved"
    const qa = t.as(['qa']);
    expect(
      await reasonOf(
        t.svc.changes.act(qa, id, 'approve', {
          esign: await t.esign(qa, { snapshot: { change: id } }),
        }),
      ),
    ).toBe('m7.errors.forbidden');
    const head = t.as(['pv_head']);
    // (défi créé par M7 sur l'instantané calculé côté serveur, DC-M0-ESIGN)
    const afterHead = await t.svc.changes.act(head, id, 'approve', {
      esign: t.proof(head, await t.svc.changes.signChallenge(head, id)),
    });
    expect(afterHead.status).toBe('pending_approval');
    const done = await t.svc.changes.act(qa, id, 'approve', {
      esign: t.proof(qa, await t.svc.changes.signChallenge(qa, id)),
    });
    // Alors la demande passe à "approved" et chaque transition est inscrite à la piste d'audit
    expect(done.status).toBe('approved');
    expect(done.approvedSignatureIds).toHaveLength(2);
    const trail = t.core.audit
      .all()
      .filter((e) => e.entityType === 'change_request' && e.entityId === id)
      .map((e) => e.action);
    expect(trail).toEqual(['create', 'status_change', 'update', 'status_change', 'sign', 'sign']);
    expect(t.core.events.published('quality.change.status_changed')).toHaveLength(3);
  });

  it("@REQ-M7-015 Scénario: Un changement d'urgence exige une approbation rétrospective en 2 jours ouvrables", async () => {
    const t = createM7TestBed();
    // Étant donné une demande de changement de catégorie "emergency"
    const { id } = await draft(t, 'emergency');
    // Quand admin_system la met en production en urgence
    const admin = t.as(['admin_system']);
    const em = await t.svc.changes.act(admin, id, 'implement', {
      reason: 'Panne bloquante de la file des ICSR (synthétique)',
    });
    // Alors elle passe à "emergency_implemented" et l'échéance M7_EMERGENCY_CHANGE_RETRO est ouverte
    expect(em.status).toBe('emergency_implemented');
    const ref = { module: 'm7' as const, type: 'change_request', id: id as never };
    const [d] = await t.biz.deadlines.listForEntity(ref);
    expect(d).toMatchObject({ rule: 'M7_EMERGENCY_CHANGE_RETRO', status: 'open' });
    expect(new Date(d!.dueAt).getTime() - t.clock.now().getTime()).toBeLessThanOrEqual(
      3 * 86_400_000,
    );
    // Quand l'AQ signe l'approbation rétrospective
    const qa = t.as(['qa']);
    const done = await t.svc.changes.act(qa, id, 'approve', {
      esign: t.proof(qa, await t.svc.changes.signChallenge(qa, id)),
    });
    // Alors l'échéance est respectée et la demande passe à "implemented"
    expect(done.status).toBe('implemented');
    expect((await t.biz.deadlines.listForEntity(ref))[0]?.status).toBe('met');
  });
});
