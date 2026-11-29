// Tests d'acceptation M4 — destinataires, lancement et jalon D3 (lot M4-08). Titres identiques à
// `rappels-destinataires.feature`. Données 100 % synthétiques.
import type { BiovigilError, UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import {
  DOC,
  SYNTH_LOT,
  freezeConsignees,
  launch,
  letters,
  newRecall,
  report,
  toReadyToLaunch,
} from '../../../src/m4-recalls/test-support/fixtures.js';
import { createM4TestBed, type M4TestBed } from '../../../src/m4-recalls/test-support/setup.js';

const rref = (id: UUID) => ({ module: 'm4' as const, type: 'recall', id });
const deadline = async (t: M4TestBed, id: UUID, rule: string, type = 'recall') =>
  (await t.platform.deadlines.listForEntity({ ...rref(id), type })).find((d) => d.rule === rule);

describe("Fonctionnalité: Destinataires et lancement d'un rappel", () => {
  it('@REQ-M4-014 Scénario: Liste des destinataires complète depuis les ventes importées', async () => {
    const t = createM4TestBed('2027-03-10T19:05:00Z');
    // Étant donné des ventes importées du lot "L123" à 3 grossistes et 2 hôpitaux, dont 1 échantillon
    const { recallId, customers } = await newRecall(t, 'II');
    // Quand la liste des destinataires est générée pour "L123" avec les échantillons
    const list = await t.consignees.generate(t.as('qa'), recallId, {
      lotIds: [SYNTH_LOT],
      includeSamples: true,
      includeInTransit: false,
    });
    // Alors elle contient exactement 5 clients avec leurs quantités par lot
    expect(list.consignees).toHaveLength(5);
    expect(new Set(list.consignees.map((c) => c.customerId)).size).toBe(5);
    const first = list.consignees.find((c) => c.customerId === customers[0]!.id)!;
    expect(first.shippedByLot).toEqual([
      { lotId: SYNTH_LOT, qtyUnits: 300, firstShip: '2027-01-10', lastShip: '2027-02-10' },
    ]);
    expect(list.consignees.find((c) => c.customerId === customers[3]!.id)!.level).toBe('hospital');
    // Et sans les échantillons, elle en contient 4
    const noSamples = await t.consignees.compute([SYNTH_LOT], {
      includeSamples: false,
      includeInTransit: false,
    });
    expect(noSamples).toHaveLength(4);
  });

  it("@REQ-M4-007 Scénario: L'avis aux clients n'est respecté que lorsque tous les destinataires sont avisés", async () => {
    const t = createM4TestBed('2027-03-10T19:05:00Z');
    const { recallId } = await newRecall(t, 'I');
    await toReadyToLaunch(t, recallId, '2027-03-10T21:00:00Z');
    const list = await freezeConsignees(t, recallId);
    await launch(t, recallId);
    t.clock.set('2027-03-10T21:45:00Z');
    const qa = t.as('qa');
    // Quand 4 destinataires sont avisés
    for (const c of list.consignees.slice(0, 4)) {
      await t.consignees.patch(qa, recallId, c.id as UUID, {
        notifiedAt: '2027-03-10T21:30:00Z',
        notificationChannel: 'email',
      });
    }
    // Alors l'échéance "M4_RECALL_CUSTOMER_NOTICE_T1_24H" reste ouverte
    expect((await deadline(t, recallId, 'M4_RECALL_CUSTOMER_NOTICE_T1_24H'))!.status).toBe('open');
    // Quand le 5e est avisé
    const last = list.consignees[4]!;
    const patched = await t.consignees.patch(qa, recallId, last.id as UUID, {
      notifiedAt: '2027-03-10T21:40:00Z',
      notificationChannel: 'email',
    });
    // Alors elle est respectée et chaque avis porte une échéance de relance
    const notice = await deadline(t, recallId, 'M4_RECALL_CUSTOMER_NOTICE_T1_24H');
    expect(notice!.status).toBe('met');
    expect(notice!.metAt).toBe('2027-03-10T21:40:00.000Z');
    const follow = await deadline(
      t,
      last.id as UUID,
      'M4_RECALL_FOLLOWUP_NONRESPONDER',
      'recall_consignee',
    );
    expect(follow!.status).toBe('open');
    // Et l'accusé par lien unique respecte la relance du destinataire (aucune PII dans le jeton)
    expect(patched.ackToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
    await t.consignees.acknowledge(patched.ackToken!, { response: 'no_stock' });
    const after = await deadline(
      t,
      last.id as UUID,
      'M4_RECALL_FOLLOWUP_NONRESPONDER',
      'recall_consignee',
    );
    expect(after!.status).toBe('met');
  });

  it('@REQ-M4-001 @REQ-M4-002 @REQ-M4-003 @REQ-M4-006 Scénario: Jalon D3 — rappel de type I : FRM-0356 en 24 h, stratégie en 72 h, lancement bloqué sans copie des communications', async () => {
    // Étant donné une ERS de type "I" signée le "2027-03-10T14:05:00-05:00"
    const t = createM4TestBed('2027-03-10T19:05:00Z');
    const { recallId } = await newRecall(t, 'I');
    // Quand le FRM-0356 initial est transmis par M6 en mode paquet le "2027-03-10T18:00:00-05:00"
    await report(t, recallId, 'initial_24h', DOC.frm0356, '2027-03-10T23:00:00Z');
    // Et la stratégie est transmise le "2027-03-12T10:00:00-05:00"
    await report(t, recallId, 'strategy_72h', DOC.strategy, '2027-03-12T15:00:00Z');
    // Alors les échéances de 24 h et de 72 h sont respectées à la minute près
    const d24 = await deadline(t, recallId, 'M4_RECALL_HC_INITIAL_24H');
    const d72 = await deadline(t, recallId, 'M4_RECALL_HC_STRATEGY_72H');
    expect(d24).toMatchObject({ status: 'met', metAt: '2027-03-10T23:00:00.000Z' });
    expect(Date.parse(d24!.dueAt)).toBe(Date.parse('2027-03-11T19:05:00Z'));
    expect(d72).toMatchObject({ status: 'met', metAt: '2027-03-12T15:00:00.000Z' });
    expect(Date.parse(d72!.dueAt)).toBe(Date.parse('2027-03-13T19:05:00Z'));
    // Et le lancement est refusé tant que la copie des communications n'est pas transmise
    await letters(t, recallId);
    await freezeConsignees(t, recallId);
    const blocked = await launch(t, recallId).catch((e: BiovigilError) => e);
    expect((blocked as BiovigilError).httpStatus).toBe(409);
    expect((blocked as BiovigilError).details?.reason).toBe('M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY');
    expect((await t.recalls.get(t.as('qa'), recallId)).status).toBe('hc_notified');
    // Quand la copie des lettres FR et EN est transmise et la liste des destinataires gelée
    await report(t, recallId, 'comms_prelaunch', DOC.commsCover, '2027-03-12T16:00:00Z');
    // Alors le rappel est lancé et l'événement "supply.recall.launched" est publié
    const launched = await launch(t, recallId);
    expect(launched.status).toBe('in_progress');
    expect(t.core.events.published('supply.recall.launched')).toHaveLength(1);
    expect((await deadline(t, recallId, 'M4_RECALL_COMMS_PRELAUNCH'))!.status).toBe('met');
  });
});
