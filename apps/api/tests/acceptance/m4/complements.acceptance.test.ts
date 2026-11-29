// Tests d'acceptation M4 — compléments (lot M4-22). Titres identiques à `complements.feature`.
// Données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import {
  createHha,
  decide,
  freezeConsignees,
  launch,
  recallDecision,
  seedSales,
  toReadyToLaunch,
} from '../../../src/m4-recalls/test-support/fixtures.js';
import {
  SYNTH_FACILITY_LICENCE,
  SYNTH_SUBSTANCE,
  createM4TestBed,
} from '../../../src/m4-recalls/test-support/setup.js';

describe('Fonctionnalité: Compléments de couverture de M4', () => {
  it('@REQ-M4-015 Scénario: Rappel ordonné par le ministre : avis écrit du début en 24 h', async () => {
    const t = createM4TestBed('2027-03-10T19:05:00Z');
    await seedSales(t);
    const h = await createHha(t);
    const out = await decide(
      t,
      h.id as UUID,
      recallDecision('I', { orderedByMinister: true, orderReceivedAt: '2027-03-10T18:00:00Z' }),
    );
    const recallId = out.recallId as UUID;
    await toReadyToLaunch(t, recallId, '2027-03-10T21:00:00Z');
    await freezeConsignees(t, recallId);
    const r = await launch(t, recallId);
    const d = r.deadlines.find((x) => x.rule === 'M4_RECALL_ORDERED_START_24H');
    expect(Date.parse(d!.dueAt) - Date.parse(r.startedAt!)).toBe(24 * 3600_000);
  });

  it('@REQ-M4-030 Scénario: Demande de renseignements du ministre sur une pénurie (échéance fixée)', async () => {
    const t = createM4TestBed('2027-03-01T16:00:00Z');
    const r = await t.shortages.authorityRequest(t.as('regulatory_affairs'), {
      authority: 'HC_SHORTAGES',
      basis: 'C.01.014.93',
      receivedAt: '2027-03-01T15:00:00Z',
      dueAt: '2027-03-08T21:00:00Z',
    });
    const d = r.deadlines.find((x) => x.rule === 'M4_SHORTAGE_HC_INFO_REQUEST');
    expect(Date.parse(d!.dueAt)).toBe(Date.parse('2027-03-08T21:00:00Z'));
  });

  it('@REQ-M4-049 Scénario: Perte en transit déclarée au ministre en 72 h', async () => {
    const t = createM4TestBed('2027-03-06T15:00:00Z');
    const inc = await t.rsd.create(t.as('qp_rsd'), {
      facilityLicenceId: SYNTH_FACILITY_LICENCE,
      knowledgeAt: '2027-03-06T14:30:00Z',
      inTransit: true,
      carrierName: 'Transporteur fictif',
      description: 'Colis manquant à la livraison (synthétique).',
      lines: [{ substanceId: SYNTH_SUBSTANCE, qtyUnits: 6 }],
    });
    const q = await t.rsd.qualify(t.as('qp_rsd'), inc.id as UUID, { type: 'transit_loss' });
    const d = q.deadlines.find((x) => x.rule === 'M4_RSD_LOSS_MINISTER_72H');
    expect(Date.parse(d!.dueAt)).toBe(Date.parse('2027-03-09T14:30:00Z'));
  });
});
