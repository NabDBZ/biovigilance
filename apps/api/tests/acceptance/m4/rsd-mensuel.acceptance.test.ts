// Tests d'acceptation M4 — rapport mensuel RSD (lot M4-15). Titres identiques à
// `rsd-mensuel.feature`. Données 100 % synthétiques.
import type { BiovigilError, UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { newId } from '../../../src/m4-recalls/common/platform.js';
import {
  DOC,
  SYNTH_BATCH,
  SYNTH_LOT,
  sentByM6,
} from '../../../src/m4-recalls/test-support/fixtures.js';
import {
  SYNTH_FACILITY_LICENCE,
  SYNTH_PRESENTATION,
  SYNTH_SUBSTANCE,
  createM4TestBed,
  type M4TestBed,
} from '../../../src/m4-recalls/test-support/setup.js';

const COUNTER = '019acb00-0000-7000-9000-0000004e1001' as UUID;
const VERIFIER = '019acb00-0000-7000-9000-0000004e1002' as UUID;

/** Mouvements de janvier 2027 à l'installation : réception 500, ventes 120, perte explicable 0. */
async function seedJanuary(t: M4TestBed) {
  await t.core.transactions.run(t.as('qp_rsd'), async (tctx) => {
    await t.store.insert(tctx, 'm4Lot', {
      id: SYNTH_LOT,
      productPresentationId: SYNTH_PRESENTATION,
      lotNumber: 'LOXY-1',
      manufacturedAt: null,
      expiresAt: '2028-12-31',
      licensorPartnerId: null,
      qtyManufacturedOrImported: null,
    });
    for (const [type, qty, day] of [
      ['receipt', 500, '2027-01-05'],
      ['sale', -100, '2027-01-12'],
      ['sale', -20, '2027-01-20'],
    ] as const) {
      await t.store.insert(tctx, 'm4StockMovement', {
        id: newId(t.clock),
        batchId: SYNTH_BATCH,
        erpMovementId: `ERP-${day}-${type}`,
        type,
        occurredAt: `${day}T15:00:00.000Z`,
        facilityLicenceId: SYNTH_FACILITY_LICENCE,
        lotId: SYNTH_LOT,
        location: 'vault',
        qtyUnits: qty,
        qtyBase: null,
        customerId: null,
        isSample: false,
        documentRef: null,
        writtenOrderRef: type === 'sale' ? 'WO-SYNTH' : null,
        writtenOrderDate: null,
        correctionOfId: null,
      });
    }
  });
}

async function count(t: M4TestBed, qty: number) {
  const qp = t.as('qp_rsd');
  const body = {
    facilityLicenceId: SYNTH_FACILITY_LICENCE,
    asOf: '2027-02-01T04:30:00Z',
    countedByPersonId: COUNTER,
    verifiedByPersonId: VERIFIER,
    lines: [{ lotId: SYNTH_LOT, location: 'vault', qtyPhysical: qty }],
  };
  const ch = await t.monthly.countChallenge(qp, body);
  return t.monthly.physicalCount(qp, { ...body, esign: t.proof(qp, ch) });
}

async function sign(t: M4TestBed, id: UUID) {
  const qp = t.as('qp_rsd');
  const ch = await t.monthly.signChallenge(qp, id);
  return t.monthly.sign(qp, id, { esign: t.proof(qp, ch) });
}

describe('Fonctionnalité: Rapport mensuel RSD', () => {
  it('@REQ-M4-050 @REQ-M4-051 Scénario: Rapport mensuel « néant »', async () => {
    const t = createM4TestBed('2027-03-02T15:00:00Z');
    // Quand le rapport de "2027-02" est généré
    const r = await t.monthly.generate(t.as('qp_rsd'), '2027-02', {
      facilityLicenceId: SYNTH_FACILITY_LICENCE,
    });
    // Alors il est marqué isNil et ne contient que la page couverture
    expect(r.isNil).toBe(true);
    expect(r.lines).toHaveLength(0);
    // Et son échéance "M4_RSD_MONTHLY_REPORT_15D" est le "2027-03-15" à 23 h 59
    const [d] = await t.platform.deadlines.listForEntity({
      module: 'm4',
      type: 'rsd_monthly_report',
      id: r.id,
    });
    expect(Date.parse(d!.dueAt)).toBe(Date.parse('2027-03-15T23:59:59-04:00'));
  });

  it('@REQ-M4-050 @REQ-M4-052 Scénario: Rapport mensuel bloqué par un écart non rattaché', async () => {
    const t = createM4TestBed('2027-02-02T15:00:00Z');
    await seedJanuary(t);
    // Étant donné un inventaire physique signé qui diffère de 10 unités du théorique (380 → 370)
    await count(t, 370);
    const r = await t.monthly.generate(t.as('qp_rsd'), '2027-01', {
      facilityLicenceId: SYNTH_FACILITY_LICENCE,
    });
    expect(r.status).toBe('reconciling');
    const units = r.lines.find((l) => l.unit === 'units')!;
    expect(units).toMatchObject({
      received: '500.000000',
      sold: '120.000000',
      closingTheoretical: '380.000000',
      physicalCount: '370.000000',
      variance: '-10.000000',
    });
    // Quand le RQ demande la signature du rapport → 409
    const err = await sign(t, r.id).catch((e: BiovigilError) => e);
    expect((err as BiovigilError).httpStatus).toBe(409);
    expect((err as BiovigilError).details?.reason).toBe('M4_MONTHLY_UNRECONCILED_VARIANCE');
  });

  it('@REQ-M4-050 @REQ-M4-051 @REQ-M4-052 Scénario: Écart rattaché à un incident, rapport en unités et en mg signé et transmis par M6', async () => {
    const t = createM4TestBed('2027-02-02T15:00:00Z');
    await seedJanuary(t);
    await count(t, 370);
    const qp = t.as('qp_rsd');
    const r = await t.monthly.generate(qp, '2027-01', {
      facilityLicenceId: SYNTH_FACILITY_LICENCE,
    });
    // Étant donné le même écart rattaché à un incident RSD
    const inc = await t.rsd.create(qp, {
      facilityLicenceId: SYNTH_FACILITY_LICENCE,
      knowledgeAt: '2027-02-02T14:30:00Z',
      type: 'inventory_discrepancy',
      description: 'Écart de 10 unités au dénombrement (synthétique).',
      lines: [{ substanceId: SYNTH_SUBSTANCE, qtyUnits: 10, qtyBase: '100.000000' }],
    });
    for (const l of r.lines) await t.monthly.attachVariance(qp, r.id, l.id, inc.id as UUID);
    // Quand le RQ signe et transmet le rapport
    await sign(t, r.id);
    const sub = await t.monthly.submit(qp, r.id, DOC.final);
    await sentByM6(t, sub.submissionId as UUID, '2027-02-10T15:00:00Z');
    // Alors l'envoi consigné par M6 le marque "submitted" et respecte l'échéance du 15
    const got = await t.monthly.get(qp, r.id);
    expect(got.status).toBe('submitted');
    const [d] = await t.platform.deadlines.listForEntity({
      module: 'm4',
      type: 'rsd_monthly_report',
      id: r.id,
    });
    expect(d!.status).toBe('met');
    expect(t.core.events.published('supply.rsd_monthly_report.submitted')).toHaveLength(1);
    // Et le rapport contient des lignes en unités et en mg (QO-35)
    const mg = got.lines.find((l) => l.unit === 'mg')!;
    expect(mg).toMatchObject({ received: '5000.000000', variance: '-100.000000' });
  });
});
