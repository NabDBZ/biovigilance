// Tests d'acceptation M7 (spec §13) — continuité (lot M7-26).
// Titres identiques à `continuity.feature`. Données 100 % synthétiques.
import { describe, expect, it } from 'vitest';
import { M7_CONTINUITY_PROGRAM_ID } from '../../../src/m7-quality/continuity/continuity.service.js';
import { signedVersion } from '../../../src/m7-quality/test-support/fixtures.js';
import { createM7TestBed } from '../../../src/m7-quality/test-support/setup.js';

const A = '01900000-0000-7000-8000-000000000801';
const B = '01900000-0000-7000-8000-000000000802';
const DAY = 86_400_000;

describe('Fonctionnalité: Plan de continuité', () => {
  it('@REQ-M7-020 @REQ-M7-024 Scénario: Retour après une panne et saisie rétrospective', async () => {
    const t = createM7TestBed();
    const head = t.as(['pv_head'], A);
    const qa = t.as(['qa'], B);
    // Étant donné une activation de continuité N3 close
    const act = await t.svc.continuity.activate(head, {
      level: 'N3',
      reason: 'Panne de la région infonuagique (synthétique)',
    });
    expect(t.core.events.published('continuity.plan.activated')).toHaveLength(1);
    const closed = await t.svc.continuity.close(head, act.id, { backlogCount: 3 });
    expect(closed.deviationId).not.toBeNull();
    expect((await t.svc.deviations.get(qa, closed.deviationId!)).source).toBe('continuity');
    // Et 3 cas saisis sur papier pendant la panne
    // Quand ils sont saisis dans BioVigil
    const entries = [];
    for (let i = 1; i <= 3; i++) {
      entries.push(
        await t.svc.continuity.recordRetro(head, act.id, {
          entityRef: `icsr_case:01900000-0000-7000-8000-00000000090${i}`,
        }),
      );
    }
    // Alors chacun est marqué "retro_entry" et exige la vérification d'une seconde personne
    expect(
      t.core.audit.all().filter((e) => (e.after as { retro_entry?: boolean } | null)?.retro_entry),
    ).toHaveLength(3);
    await expect(t.svc.continuity.verifyRetro(head, entries[0]!.id)).rejects.toMatchObject({
      details: { reason: 'second_person_required' },
    });
    await t.svc.continuity.verifyRetro(qa, entries[0]!.id);
    await t.svc.continuity.verifyRetro(qa, entries[1]!.id);
    // Et le rapport de rapprochement ne peut être signé que lorsque les 3 sont vérifiés
    const report = await signedVersion(t, 'SYNTH rapport de rapprochement');
    await expect(
      t.svc.continuity.signReconciliation(qa, act.id, {
        reconciliationVersionId: report,
        esign: await t.esign(qa, { snapshot: { a: act.id } }),
      }),
    ).rejects.toMatchObject({ details: { reason: 'retro_not_verified', pending: 1 } });
    await t.svc.continuity.verifyRetro(qa, entries[2]!.id);
    const signed = await t.svc.continuity.signReconciliation(qa, act.id, {
      reconciliationVersionId: report,
      esign: await t.esign(qa, { snapshot: { a: act.id } }),
    });
    expect(signed.reconciliationVersionId).toBe(report);
  });

  it('@REQ-M7-031 @REQ-M7-020 Scénario: Le plan est activé une seule fois, la trousse hors ligne est datée et le test annuel est suivi', async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    // Étant donné une activation N2 ouverte
    await t.svc.continuity.activate(qa, {
      level: 'N2',
      reason: 'Échéance de 15 jours à risque (synthétique)',
    });
    // Alors une seconde activation est refusée
    await expect(t.svc.continuity.activate(qa, { level: 'N3', reason: 'x' })).rejects.toMatchObject(
      { details: { reason: 'activation_active' } },
    );
    // Quand la trousse hors ligne est exportée
    const kit = await t.svc.continuity.offlineKit(qa);
    // Alors elle porte une version datée, une empreinte et les canaux de repli
    expect(kit.version).toMatch(/^KIT-2026-12-07-[0-9a-f]{8}$/);
    expect(kit.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(kit.fallbackChannels).toContain('fax');
    expect(kit.forms).toContain('CIOMS-I');
    expect((await t.svc.continuity.status()).offlineKitVersion).toBe(kit.version);
    // Quand un test complet du plan est consigné
    await t.svc.continuity.recordTest(qa, { type: 'full', result: 'pass' });
    // Alors l'échéance M7_CONTINUITY_TEST suivante est planifiée à 365 jours
    const [d] = await t.biz.deadlines.listForEntity({
      module: 'm7',
      type: 'continuity_test',
      id: M7_CONTINUITY_PROGRAM_ID,
    });
    expect(Math.floor((new Date(d!.dueAt).getTime() - t.clock.now().getTime()) / DAY)).toBe(365);
  });
});
