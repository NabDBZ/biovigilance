// Tests d'acceptation M7 (spec §13) — bibliothèque de PNF et formation (lots M7-16, M7-17).
// Titres identiques à `sops-training.feature`. Données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { signedVersion } from '../../../src/m7-quality/test-support/fixtures.js';
import { createM7TestBed, type M7TestBed } from '../../../src/m7-quality/test-support/setup.js';

const SPEC_A = '01900000-0000-7000-8000-0000000000b1' as UUID;
const SPEC_B = '01900000-0000-7000-8000-0000000000b2' as UUID;
const DAY = 86_400_000;

async function effectivePv003(t: M7TestBed) {
  const qa = t.as(['qa']);
  await t.svc.sops.loadCatalogue(qa);
  const sop = (await t.svc.sops.list(qa)).items.find((s) => s.code === 'PNF-PV-003')!;
  await t.svc.training.putMatrix(qa, {
    requirements: [{ sopId: sop.id, role: 'pv_specialist', blocksFunction: 'm1.case.submit' }],
  });
  t.directory.set('pv_specialist', [SPEC_A, SPEC_B]);
  const versionId = await signedVersion(t, 'SYNTH PNF-PV-003 v2');
  const effectiveDate = new Date(t.clock.now().getTime() + 10 * DAY).toISOString().slice(0, 10);
  const head = t.as(['pv_head']);
  await t.svc.sops.makeEffective(head, sop.id, { versionId, effectiveDate });
  return { sop, versionId, effectiveDate };
}

describe('Fonctionnalité: Bibliothèque de PNF et formation', () => {
  it('@REQ-M7-026 Scénario: La bibliothèque des 49 PNF du §10.2 est chargée une seule fois', async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    // Étant donné une bibliothèque de PNF vide
    expect((await t.svc.sops.list(qa)).items).toHaveLength(0);
    // Quand l'AQ charge le catalogue deux fois
    const first = await t.svc.sops.loadCatalogue(qa);
    const second = await t.svc.sops.loadCatalogue(qa);
    expect(first.created).toHaveLength(49);
    expect(second.created).toHaveLength(0);
    // Alors les 49 PNF existent une seule fois, au statut "planned", liées à leurs modules
    const items = (await t.svc.sops.list(qa)).items;
    expect(new Set(items.map((s) => s.code)).size).toBe(49);
    expect(items.every((s) => s.status === 'planned')).toBe(true);
    expect(items.find((s) => s.code === 'PNF-PV-003')?.platformFeatures).toEqual(['m1', 'm6']);
    expect(items.filter((s) => s.family === 'PRP')).toHaveLength(6);
  });

  it("@REQ-M7-026 Scénario: Formation exigée avant la date d'effet d'une PNF", async () => {
    const t = createM7TestBed();
    // Étant donné la PNF "PNF-PV-003" version 2 approuvée avec une date d'effet dans 10 jours
    // Et la matrice qui exige cette PNF pour le rôle pv_specialist
    // Quand la version est approuvée
    const { sop, effectiveDate } = await effectivePv003(t);
    // Alors chaque pv_specialist reçoit une attribution due au plus tard à la date d'effet
    for (const id of [SPEC_A, SPEC_B]) {
      const mine = await t.svc.training.mine(t.as(['pv_specialist'], id));
      expect(mine.items).toHaveLength(1);
      expect(mine.items[0]!.dueAt <= `${effectiveDate}T05:00:00.000Z`).toBe(true);
    }
    expect(t.core.events.published('training.assignment.created')).toHaveLength(2);
    expect(t.core.events.published('quality.sop.effective')).toHaveLength(1);
    expect((await t.svc.sops.get(t.as(['qa']), sop.id)).nextReviewAt).not.toBeNull();
    // Et, si l'option de blocage est active, un pv_specialist non formé ne peut pas soumettre un ICSR après la date d'effet
    const specialist = t.as(['pv_specialist'], SPEC_A);
    await expect(t.svc.training.assertTrained(specialist, 'm1.case.submit')).resolves.toBe(
      undefined,
    );
    t.clock.advance(11 * DAY);
    await expect(t.svc.training.assertTrained(specialist, 'm1.case.submit')).rejects.toMatchObject({
      details: { reason: 'training_required', sops: ['PNF-PV-003'] },
    });
    await expect(
      t.svc.training.assertTrained(specialist, 'm2.signal.assess'),
    ).resolves.toBeUndefined();
  });

  it('@REQ-M7-026 @REQ-M7-019 Scénario: L\'attestation de formation est une signature "acknowledged" de la personne formée', async () => {
    const t = createM7TestBed();
    await effectivePv003(t);
    // Étant donné une attribution de formation à un pv_specialist
    const trainee = t.as(['pv_specialist'], SPEC_A);
    const [a] = (await t.svc.training.mine(trainee)).items;
    // Quand une autre personne tente de l'attester
    const other = t.as(['pv_specialist'], SPEC_B);
    await expect(
      t.svc.training.complete(other, a!.id, {
        method: 'read_and_understand',
        esign: await t.esign(other, { snapshot: { training: a!.id } }, 'acknowledged'),
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    // Alors l'action est refusée
    // Quand la personne formée l'atteste avec une signature "acknowledged"
    const done = await t.svc.training.complete(trainee, a!.id, {
      method: 'quiz',
      score: 90,
      esign: await t.esign(trainee, { snapshot: { training: a!.id } }, 'acknowledged'),
    });
    // Alors l'attribution est "completed" et l'échéance M7_TRAINING_BEFORE_EFFECTIVE est respectée
    expect(done).toMatchObject({ status: 'completed', method: 'quiz', score: 90 });
    const [d] = await t.biz.deadlines.listForEntity({
      module: 'm7',
      type: 'training_assignment',
      id: a!.id as UUID,
    });
    expect(d).toMatchObject({ rule: 'M7_TRAINING_BEFORE_EFFECTIVE', status: 'met' });
    t.clock.advance(11 * DAY);
    await expect(t.svc.training.assertTrained(trainee, 'm1.case.submit')).resolves.toBeUndefined();
  });
});
