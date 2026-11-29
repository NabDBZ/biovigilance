// Tests d'acceptation M4 — fin d'un rappel (lot M4-09). Titres identiques à `rappels-fin.feature`.
// Données 100 % synthétiques.
import type { BiovigilError, UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import {
  DOC,
  freezeConsignees,
  launch,
  newRecall,
  sentByM6,
  toReadyToLaunch,
} from '../../../src/m4-recalls/test-support/fixtures.js';
import { createM4TestBed, type M4TestBed } from '../../../src/m4-recalls/test-support/setup.js';

async function inProgress(t: M4TestBed, cls: 'I' | 'II', ackAll: boolean) {
  const { recallId } = await newRecall(t, cls);
  await toReadyToLaunch(t, recallId, '2027-03-10T21:00:00Z');
  const list = await freezeConsignees(t, recallId);
  await launch(t, recallId);
  t.clock.set('2027-03-11T15:00:00Z');
  const qa = t.as('qa');
  for (const [i, c] of list.consignees.entries()) {
    await t.consignees.patch(qa, recallId, c.id as UUID, {
      notifiedAt: '2027-03-11T14:00:00Z',
      notificationChannel: 'email',
      ...(ackAll || i > 0 ? { ackReceivedAt: '2027-03-11T14:30:00Z', response: 'returned' } : {}),
    });
  }
  return { recallId, list };
}

async function end(t: M4TestBed, recallId: UUID, endedAt: string) {
  const qa = t.as('qa');
  const challenge = await t.recalls.actionChallenge(qa, recallId, 'end', {
    endedAt: new Date(endedAt).toISOString(),
    type1WaiverDocVersionId: null,
  });
  return t.recalls.end(qa, recallId, { endedAt, esign: t.proof(qa, challenge) });
}

describe("Fonctionnalité: Fin d'un rappel", () => {
  it("@REQ-M4-009 @REQ-M4-010 Scénario: Fin d'un rappel de type I refusée s'il reste des non-répondants", async () => {
    const t = createM4TestBed('2027-03-10T19:05:00Z');
    // Étant donné un rappel de classe "I" "in_progress" avec 1 destinataire sans accusé
    const { recallId } = await inProgress(t, 'I', false);
    expect(await t.recalls.nonResponders(recallId)).toBe(1);
    // Quand le responsable AQ termine le rappel sans dérogation signée
    const err = await end(t, recallId, '2027-03-11T14:50:00Z').catch((e: BiovigilError) => e);
    // Alors la réponse est 409 "M4_TYPE1_NON_RESPONDERS"
    expect((err as BiovigilError).httpStatus).toBe(409);
    expect((err as BiovigilError).details?.reason).toBe('M4_TYPE1_NON_RESPONDERS');
  });

  it('@REQ-M4-004 Scénario: Rapport final 30 jours après la fin', async () => {
    const t = createM4TestBed('2027-03-10T19:05:00Z');
    const { recallId } = await inProgress(t, 'II', true);
    // Étant donné un rappel terminé le "2027-04-30"
    t.clock.set('2027-04-30T20:00:00Z');
    await end(t, recallId, '2027-04-30T16:00:00Z');
    // Alors l'échéance "M4_RECALL_FINAL_REPORT_30D" est le "2027-05-30" à 23 h 59, heure de l'Est
    const d = (
      await t.platform.deadlines.listForEntity({ module: 'm4', type: 'recall', id: recallId })
    ).find((x) => x.rule === 'M4_RECALL_FINAL_REPORT_30D');
    expect(Date.parse(d!.dueAt)).toBe(Date.parse('2027-05-30T23:59:59-04:00'));
  });

  it("@REQ-M4-009 @REQ-M4-010 @REQ-M4-004 Scénario: Vérification d'efficacité, réconciliation figée, rapport final transmis et clôture", async () => {
    const t = createM4TestBed('2027-03-10T19:05:00Z');
    // Étant donné un rappel de classe "II" en cours dont tous les destinataires ont accusé réception
    const { recallId, list } = await inProgress(t, 'II', true);
    // Quand une vérification d'efficacité est consignée et 300 unités sont déclarées retournées
    const qa = t.as('qa');
    await t.closeout.addCheck(qa, recallId, {
      performedAt: '2027-03-11T14:55:00Z',
      method: 'ack_tracking',
      consigneesTotal: 5,
      notified: 5,
      responded: 5,
      nonResponders: 0,
      result: 'complete',
    });
    await t.consignees.patch(qa, recallId, list.consignees[0]!.id as UUID, { qtyReturned: 300 });
    // Alors la réconciliation du lot indique 652 distribuées, 300 retournées et 352 introuvables
    const rec = await t.closeout.reconciliation(qa, recallId);
    expect(rec.lots[0]).toMatchObject({ distributed: 652, returned: 300, unaccounted: 352 });
    // Quand le rapport final est transmis par M6
    t.clock.set('2027-04-30T20:00:00Z');
    await end(t, recallId, '2027-04-30T16:00:00Z');
    const fr = await t.closeout.finalReport(qa, recallId, DOC.final);
    await sentByM6(t, fr.submissionId, '2027-05-20T15:00:00Z');
    // Alors le rappel passe à "final_report_submitted", la réconciliation est figée, puis clos
    const r = await t.recalls.get(qa, recallId);
    expect(r.status).toBe('final_report_submitted');
    expect(r.lots[0]).toMatchObject({ qtyReturned: 300, qtyUnaccounted: 352 });
    const final = r.deadlines.find((d) => d.rule === 'M4_RECALL_FINAL_REPORT_30D');
    expect(final?.status).toBe('met');
    const challenge = await t.recalls.actionChallenge(qa, recallId, 'close', {
      capaRef: 'CAPA-SYNTH-9',
    });
    const closed = await t.recalls.close(qa, recallId, {
      capaRef: 'CAPA-SYNTH-9',
      esign: t.proof(qa, challenge),
    });
    expect(closed.status).toBe('closed');
    expect(t.core.events.published('supply.recall.closed')).toHaveLength(1);
  });
});
