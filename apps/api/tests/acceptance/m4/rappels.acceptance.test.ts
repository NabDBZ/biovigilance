// Tests d'acceptation M4 (spec §13) — rappels (lots M4-07 à M4-09, jalon D3). Titres identiques à
// `rappels.feature`. Données 100 % synthétiques.
import type { BiovigilError, UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { RecordingSubmissionPort } from '../../../src/m4-recalls/common/submissions.js';
import {
  DOC,
  letters,
  newRecall,
  report,
  sentByM6,
} from '../../../src/m4-recalls/test-support/fixtures.js';
import { createM4TestBed, type M4TestBed } from '../../../src/m4-recalls/test-support/setup.js';

async function reason(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return (e as BiovigilError).details?.reason ?? (e as Error).message;
  }
  throw new Error('aurait dû échouer');
}

const ref = (id: UUID) => ({ module: 'm4' as const, type: 'recall', id });

async function deadline(t: M4TestBed, recallId: UUID, rule: string) {
  return (await t.platform.deadlines.listForEntity(ref(recallId))).find((d) => d.rule === rule);
}

describe('Fonctionnalité: Rappels de drogues', () => {
  it('@REQ-M4-001 @REQ-M4-006 Scénario: Échéance de 24 h à la décision de rappel', async () => {
    // Étant donné une ERS signée le "2027-03-10T14:05:00-05:00" avec la décision "rappel" (classe II)
    const t = createM4TestBed('2027-03-10T19:05:00Z');
    // Quand le rappel est créé
    const { recallId } = await newRecall(t, 'II');
    const recall = await t.recalls.get(t.as('qa'), recallId);
    expect(recall.decisionAt).toBe('2027-03-10T19:05:00.000Z');
    expect(recall.number).toMatch(/^BIO-RAP-2027-\d{4}$/);
    // Alors une échéance "M4_RECALL_HC_INITIAL_24H" existe avec due_at "2027-03-11T14:05:00-05:00"
    const d24 = await deadline(t, recallId, 'M4_RECALL_HC_INITIAL_24H');
    expect(Date.parse(d24!.dueAt)).toBe(Date.parse('2027-03-11T14:05:00-05:00'));
    // Et une échéance "M4_RECALL_HC_STRATEGY_72H" existe avec due_at "2027-03-13T14:05:00-05:00"
    const d72 = await deadline(t, recallId, 'M4_RECALL_HC_STRATEGY_72H');
    expect(Date.parse(d72!.dueAt)).toBe(Date.parse('2027-03-13T14:05:00-05:00'));
    // Prélancement : échéance = début prévu ; lots et quantités repris des ventes importées.
    const pre = await deadline(t, recallId, 'M4_RECALL_COMMS_PRELAUNCH');
    expect(Date.parse(pre!.dueAt)).toBe(Date.parse('2027-03-12T13:00:00Z'));
    expect(recall.lots[0]).toMatchObject({
      qtyManufacturedOrImported: 1000,
      qtyDistributedCa: 652,
      qtyExported: 50,
      qtyOnHandAtDecision: 298,
      distributionFrom: '2027-01-10',
      distributionTo: '2027-02-10',
    });
    expect(t.core.events.published('supply.recall.decided')).toHaveLength(1);
  });

  it('@REQ-M4-002 Scénario: Lancement bloqué sans copie des communications à Santé Canada', async () => {
    const t = createM4TestBed('2027-03-10T19:05:00Z');
    const { recallId } = await newRecall(t, 'II');
    // Étant donné un rappel "hc_notified" dont la lettre de rappel n'a pas été transmise à SC
    await report(t, recallId, 'initial_24h', DOC.frm0356, '2027-03-10T21:00:00Z');
    await report(t, recallId, 'strategy_72h', DOC.strategy, '2027-03-11T15:00:00Z');
    await letters(t, recallId);
    expect((await t.recalls.get(t.as('qa'), recallId)).status).toBe('hc_notified');
    // Quand l'utilisateur "qa" lance le rappel
    const qa = t.as('qa');
    const challenge = await t.recalls.actionChallenge(qa, recallId, 'launch');
    // Alors la réponse est 409 "M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY"
    const err = await t.recalls
      .launch(qa, recallId, { esign: t.proof(qa, challenge) })
      .catch((e: BiovigilError) => e);
    expect((err as BiovigilError).httpStatus).toBe(409);
    expect((err as BiovigilError).details?.reason).toBe('M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY');
    // Et le statut reste "hc_notified"
    expect((await t.recalls.get(t.as('qa'), recallId)).status).toBe('hc_notified');
  });

  it("@REQ-M4-007 Scénario: Avis aux clients d'un rappel de type I dans les 24 h suivant l'avis à SC", async () => {
    const t = createM4TestBed('2027-03-10T19:05:00Z');
    const { recallId } = await newRecall(t, 'I');
    // Étant donné un rappel de classe "I" dont le FRM-0356 initial a été envoyé le "2027-03-10T16:00:00-05:00"
    t.clock.set('2027-03-10T21:05:00Z');
    await report(t, recallId, 'initial_24h', DOC.frm0356, '2027-03-10T21:00:00Z');
    // Alors une échéance "M4_RECALL_CUSTOMER_NOTICE_T1_24H" a due_at "2027-03-11T16:00:00-05:00"
    const d = await deadline(t, recallId, 'M4_RECALL_CUSTOMER_NOTICE_T1_24H');
    expect(Date.parse(d!.dueAt)).toBe(Date.parse('2027-03-11T16:00:00-05:00'));
    expect(d!.status).toBe('open');
    // Et elle n'est respectée que lorsque tous les destinataires ont notified_at renseigné :
    // vérifié avec la liste des destinataires (lot M4-08, scénario D3 ci-dessous).
  });

  it("@REQ-M4-001 @REQ-M4-003 @REQ-M4-006 @REQ-M4-008 Scénario: Rapports à Santé Canada par M6 en mode paquet ; échéances respectées à l'instant prouvé", async () => {
    const submissions = new RecordingSubmissionPort();
    const t = createM4TestBed('2027-03-10T19:05:00Z', { submissions });
    // Étant donné un rappel de classe "I" décidé
    const { recallId } = await newRecall(t, 'I');
    // Quand le FRM-0356 initial, la stratégie et la copie des communications FR et EN sont demandés
    t.clock.set('2027-03-10T22:00:00Z');
    const initial = await report(t, recallId, 'initial_24h', DOC.frm0356);
    await letters(t, recallId);
    expect(
      await reason(
        t.recalls.createHcReport(t.as('qa'), recallId, {
          type: 'final_30d',
          documentVersionId: DOC.final,
        }),
      ),
    ).toBe('M4_INVALID_TRANSITION');
    // Alors chaque demande vise "HC_ROEB" par courriel, en mode paquet, avec l'échéance
    const req = submissions.requests[0]!;
    expect(req).toMatchObject({ sourceModule: 'm4', authority: 'HC_ROEB', channelHint: 'email' });
    const d24 = await deadline(t, recallId, 'M4_RECALL_HC_INITIAL_24H');
    expect(req.deadlineId).toBe(d24!.id);
    expect(initial.report.submissionId).toBe(initial.submissionId);
    expect(t.core.events.published('supply.recall.hc_report_prepared')).toHaveLength(1);
    // Et l'envoi consigné par M6 marque les échéances respectées
    await sentByM6(t, initial.submissionId, '2027-03-10T21:30:00Z');
    expect((await deadline(t, recallId, 'M4_RECALL_HC_INITIAL_24H'))!.status).toBe('met');
    expect((await t.recalls.get(t.as('qa'), recallId)).status).toBe('hc_notified');
    await report(t, recallId, 'strategy_72h', DOC.strategy, '2027-03-10T22:00:00Z');
    expect((await deadline(t, recallId, 'M4_RECALL_HC_STRATEGY_72H'))!.status).toBe('met');
    const comms = await report(t, recallId, 'comms_prelaunch', DOC.commsCover);
    expect(submissions.requests.at(-1)!.documentVersionIds).toEqual([
      DOC.commsCover,
      DOC.letterFr,
      DOC.letterEn,
    ]);
    await sentByM6(t, comms.submissionId, '2027-03-10T22:00:00Z');
    // Et le rappel passe à "hc_notified" puis à "ready_to_launch"
    const r = await t.recalls.get(t.as('qa'), recallId);
    expect(r.status).toBe('ready_to_launch');
    expect(r.hcReports.every((h) => h.sentAt)).toBe(true);
    expect((await t.recalls.communications(recallId)).every((c) => c.copySentToHcAt)).toBe(true);
  });

  it('@REQ-M4-013 Scénario: Rappel simulé annuel', async () => {
    const t = createM4TestBed('2027-01-15T20:00:00Z');
    // Étant donné un rappel simulé consigné le "2027-01-15"
    const mock = await t.recalls.mockRecall(t.as('qa'), {
      performedAt: '2027-01-15T19:00:00Z',
      lotId: '019acb00-0000-7000-9000-000000410001',
      hoursToFullTraceability: 3.5,
      findings: 'Traçabilité complète en 3,5 h (synthétique).',
      documentVersionId: DOC.final,
    });
    // Alors l'échéance "M4_RECALL_MOCK_ANNUAL" du suivant est le "2028-01-15" à 23 h 59 HE
    const [d] = await t.platform.deadlines.listForEntity({
      module: 'm4',
      type: 'mock_recall',
      id: mock.id,
    });
    expect(d!.rule).toBe('M4_RECALL_MOCK_ANNUAL');
    expect(Date.parse(d!.dueAt)).toBe(Date.parse('2028-01-15T23:59:59-05:00'));
  });
});
