// Tests d'acceptation M4 — retours et commandes écrites (lot M4-10). Titres identiques à
// `retours.feature`. Données 100 % synthétiques.
import type { BiovigilError, UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { dispositionOptions } from '../../../src/m4-recalls/returns/return.service.js';
import { SYNTH_LOT, customer } from '../../../src/m4-recalls/test-support/fixtures.js';
import { createM4TestBed, type M4TestBed } from '../../../src/m4-recalls/test-support/setup.js';

const QP = '019acb00-0000-7000-9000-0000004f1001' as UUID;

async function pharmacy(t: M4TestBed) {
  const c = customer(t, 7, 'pharmacy');
  await t.core.transactions.run(t.as('qa'), (tctx) => t.store.insert(tctx, 'm4Customer', c));
  return c.id;
}

async function newReturn(t: M4TestBed, customerId: UUID, controlled: boolean) {
  return t.returns.create(t.as('qp_rsd'), {
    type: 'commercial',
    customerId,
    controlled,
    lines: [{ lotId: SYNTH_LOT, qtyDeclared: 20 }],
  });
}

describe('Fonctionnalité: Retours et commandes écrites', () => {
  it('@REQ-M4-018 Scénario: Un retour du marché est dirigé par défaut vers la destruction', async () => {
    const t = createM4TestBed('2027-03-10T15:00:00Z');
    const r = await newReturn(t, await pharmacy(t), false);
    await t.returns.authorize(t.as('qa'), r.id, { authorizationNo: 'RA-SYNTH-1' });
    const q = await t.returns.receive(t.as('qa'), r.id, {
      receivedAt: '2027-03-10T14:00:00Z',
      tamperEvident: true,
      lines: [{ lotId: SYNTH_LOT, qtyReceived: 20 }],
    });
    expect(q.status).toBe('quarantined');
    // Quand l'AQ ouvre la décision sans évaluation écrite → seule disposition proposée : "destroy"
    expect(q.dispositionOptions).toEqual(['destroy']);
    expect(dispositionOptions(false)).toEqual(['destroy']);
  });

  it("@REQ-M4-059 Scénario: Retour d'une pharmacie sans commande écrite de Biomed", async () => {
    const t = createM4TestBed('2027-03-10T15:00:00Z');
    const r = await newReturn(t, await pharmacy(t), true);
    const err = await t.returns
      .authorize(t.as('qp_rsd'), r.id, { authorizationNo: 'RA-SYNTH-2' })
      .catch((e: BiovigilError) => e);
    expect((err as BiovigilError).details?.reason).toBe('M4_RETURN_MISSING_WRITTEN_ORDER');
    expect((err as BiovigilError).httpStatus).toBe(400);
  });

  it('@REQ-M4-059 @REQ-M4-062 @REQ-M4-063 @REQ-M4-060 @REQ-M4-012 Scénario: Retour RSD avec commande écrite, réception en présence du RQ, écart et quarantaine', async () => {
    const t = createM4TestBed('2027-03-10T15:00:00Z');
    t.designations.set(QP, ['qp']);
    const customerId = await pharmacy(t);
    const qp = t.as('qp_rsd');
    // Étant donné une commande écrite signée par le RQ (art. 92(3))
    const body = {
      counterpartyId: customerId,
      basis: 'RSD_92',
      forDestruction: false,
      orderDate: '2027-03-10',
      signedByPersonId: QP,
      lines: [{ lotId: SYNTH_LOT, qtyUnits: 20 }],
    };
    const ch = await t.returns.writtenOrderChallenge(qp, body);
    const order = await t.returns.writtenOrder(qp, { ...body, esign: t.proof(qp, ch) });
    expect(order.retentionUntil).toBe('2029-03-10');
    // Quand le retour est autorisé, reçu en présence du RQ avec 2 unités de moins que déclaré
    const r = await newReturn(t, customerId, true);
    await t.returns.authorize(qp, r.id, {
      authorizationNo: 'RA-SYNTH-3',
      writtenOrderId: order.id,
    });
    const q = await t.returns.receive(qp, r.id, {
      receivedAt: '2027-03-10T14:30:00Z',
      qpPresentPersonId: QP,
      tamperEvident: true,
      lines: [{ lotId: SYNTH_LOT, qtyReceived: 18 }],
    });
    // Alors il est mis en quarantaine et un incident RSD est ouvert pour l'écart
    expect(q.status).toBe('quarantined');
    expect(q.lines[0]!.discrepancy).toBe(-2);
    expect(t.core.events.published('supply.rsd_incident.detected')).toHaveLength(1);
    // Et la décision de l'AQ, avec une évaluation écrite, peut le remettre en stock
    const qa = t.as('qa');
    const input = {
      qaEvaluation:
        'Emballage scellé, entreposage conforme, aucun risque de contrefaçon (synthétique).',
      disposition: 'restock',
    };
    const c2 = await t.returns.qaChallenge(qa, r.id, input);
    const d = await t.returns.qaDecision(qa, r.id, { ...input, esign: t.proof(qa, c2) });
    expect(d.status).toBe('restocked');
    expect(t.core.events.published('supply.return.disposed')).toHaveLength(1);
  });
});
