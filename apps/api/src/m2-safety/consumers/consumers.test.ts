// Consommateurs d'événements (M2-13) : candidats signaux depuis M3 et M4, idempotence (rejouer un
// événement ou le republier ne crée pas de doublon), échéance manquée → tâche. Synthétique.
import { coreDeadlineMissed, type ModuleCode, type UUID } from '@biovigil/contracts';
import { literatureSignalCandidateRaised } from '@biovigil/contracts/m3';
import { supplyComplaintAdverseEventDetected } from '@biovigil/contracts/m4';
import { describe, expect, it } from 'vitest';
import { scheduleFor } from '../test-support/fixtures.js';
import { createM2TestBed, SYNTH, type M2TestBed } from '../test-support/setup.js';

async function emit(t: M2TestBed, module: ModuleCode, def: unknown, payload: unknown) {
  await t.core.transaction(t.system(), (tctx) =>
    t.core.events.forModule(module).publish(tctx, def as never, payload as never),
  );
  await t.core.flush();
}

const candidate = {
  outcomeId: '019ac800-0000-7000-8000-000000000001',
  articleId: '019ac800-0000-7000-8000-000000000002',
  substanceId: SYNTH.tapentadol,
  meddraPtCode: 10041349,
  summary: 'SYNTH : résumé fictif.',
  citation: 'SYNTH Auteur et al., J Synth 2027',
};

describe('M2-13 consommateurs d’événements', () => {
  it('candidat de littérature : un seul signal même republié', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    await emit(t, 'm3', literatureSignalCandidateRaised, candidate);
    await emit(t, 'm3', literatureSignalCandidateRaised, candidate);
    await t.core.flush();
    const signals = await t.store.find('signal', { substanceId: SYNTH.tapentadol });
    expect(signals).toHaveLength(1);
    expect(signals[0]?.sourceType).toBe('literature');
    expect(signals[0]?.meddraPtCode).toBe(10041349);
  });

  it('plainte qualité avec issue clinique : signal sur la substance du calendrier', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    await scheduleFor(t);
    const payload = {
      complaintId: '019ac800-0000-7000-8000-000000000010',
      number: 'BIO-CMP-2027-000001',
      receivedAt: '2027-03-01T14:00:00.000Z',
      productPresentationId: SYNTH.din99999901,
    };
    await emit(t, 'm4', supplyComplaintAdverseEventDetected, payload);
    await emit(t, 'm4', supplyComplaintAdverseEventDetected, payload);
    const signals = await t.store.find('signal', { sourceType: 'quality_complaint' });
    expect(signals).toHaveLength(1);
    expect(signals[0]?.substanceId).toBe(SYNTH.methylphenidate);
  });

  it('échéance de M2 manquée : tâche de justification de retard', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    await emit(t, 'm0', coreDeadlineMissed, {
      deadlineId: SYNTH.evidence,
      rule: 'M2_SIGNAL_VALIDATION',
      entity: { module: 'm2', type: 'm2_signal', id: SYNTH.evidence as UUID },
      dueAt: '2027-02-28T05:00:00.000Z',
      lateByMinutes: 600,
    });
    const q = await t.biz.tasks.myQueue(t.as('pv_head'), { includeRoleQueues: true });
    expect(q.items.map((x) => x.type)).toContain('m2.deadline.late_justification');
  });
});
