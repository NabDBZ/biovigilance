// Valeurs réglementaires du référentiel initial (§5.6) et règles d'échéance du §6 pour les
// exigences REQ-M5-006, -010, -011, -012, -014, -016, -017, -019, -021 : chaque valeur vient du
// registre 04 ou de la spec (aucune valeur inventée). Calcul par le moteur de M0.
import { M5_DEADLINE_RULES } from '@biovigil/contracts/m5';
import { describe, expect, it } from 'vitest';
import { torontoDay } from '../common/dates.js';
import { createM5TestBed } from '../test-support/setup.js';

async function bed() {
  const t = createM5TestBed('2026-12-01T15:00:00Z');
  await t.seedReference();
  return t;
}
const fee = async (t: Awaited<ReturnType<typeof bed>>, code: string, day: string) =>
  (await t.reference.feeAt(code, day as never))?.amountCad;
const std = async (t: Awaited<ReturnType<typeof bed>>, code: string) =>
  (await t.reference.standardAt(code, '2026-12-01' as never))?.totalDays;
const rule = (code: string) => {
  const r = M5_DEADLINE_RULES.find((x) => x.code === code);
  if (!r) throw new Error(`règle ${code} absente`);
  return r;
};
const due = (t: Awaited<ReturnType<typeof bed>>, code: string, day0: string) =>
  torontoDay(t.platform.deadlines.compute(rule(code), { day0: day0 as never }).dueAt);

describe('Référentiel initial et règles d’échéance de M5', () => {
  it('@REQ-M5-006 droit de vendre : 5 626 $ puis 5 784 $ au 1er avril 2027, PME 25 %, paiement 30 j', async () => {
    const t = await bed();
    expect(await fee(t, 'HC_FEE_RTS_RX', '2026-10-01')).toBe(5626);
    expect(await fee(t, 'HC_FEE_RTS_RX', '2027-04-02')).toBe(5784);
    expect((await t.reference.feeAt('HC_FEE_RTS_RX', '2026-10-01' as never))?.smeReductionPct).toBe(
      25,
    );
    expect(due(t, 'M5_RIGHT_TO_SELL_PAYMENT_30D', '2027-10-01')).toBe('2027-10-31');
  });

  it('@REQ-M5-010 @REQ-M5-011 normes du BSC : licence 270 j, renouvellement 90 j, modification et permis 45 j ; avis d’intention de refuser 10 j', async () => {
    const t = await bed();
    expect(await std(t, 'OCS_NEW_LICENCE_270')).toBe(270);
    expect(await std(t, 'OCS_RENEWAL_90')).toBe(90);
    expect(await std(t, 'OCS_AMENDMENT_45')).toBe(45);
    expect(await std(t, 'OCS_PERMIT_45')).toBe(45);
    expect(await std(t, 'OCS_PERSONNEL_45')).toBe(45);
    expect(due(t, 'M5_OCS_INTENT_TO_REFUSE_10D', '2027-03-01')).toBe('2027-03-11');
  });

  it('@REQ-M5-012 @REQ-M5-017 frais de licence de distributeur et de LEPP (bâtiment étranger)', async () => {
    const t = await bed();
    expect(await fee(t, 'OCS_FEE_LICENCE', '2026-12-01')).toBe(6078);
    expect(await fee(t, 'OCS_FEE_LICENCE', '2027-04-02')).toBe(6200);
    expect(await fee(t, 'HC_FEE_DEL_IMPORT', '2026-12-01')).toBe(38916);
    expect(await fee(t, 'HC_FEE_DEL_IMPORT', '2027-04-02')).toBe(40006);
    expect(await fee(t, 'HC_FEE_DEL_FOREIGN', '2026-12-01')).toBe(1107);
  });

  it('@REQ-M5-014 avis de cessation au moins 30 j avant (RSD art. 29) et avis de nouveau produit', async () => {
    const t = await bed();
    expect(due(t, 'M5_RSD_CESSATION_NOTICE_30D', '2027-06-30')).toBe('2027-05-31');
    expect(rule('M5_RSD_NEW_PRODUCT_NOTICE').computation.kind).toBe('offset_before');
  });

  it('@REQ-M5-016 LEPP : réponse à un avis de lacunes (jours civils, prudent) et examen annuel avant le 1er avril', async () => {
    const t = await bed();
    expect(due(t, 'M5_DEL_DEFICIENCY_RESPONSE', '2027-02-01')).toBe('2027-03-03');
    // Échéance le 31 mars (veille du 1er avril de l'année visée par la règle annuelle).
    expect(due(t, 'M5_DEL_ANNUAL_REVIEW', '2027-04-01')).toMatch(/-03-31$/);
  });

  it('@REQ-M5-019 RAMQ : statistiques semestrielles et rapport annuel des génériques', async () => {
    const t = await bed();
    expect(due(t, 'M5_RAMQ_STATS_H1', '2027-09-01')).toBe('2027-09-01');
    expect(due(t, 'M5_RAMQ_STATS_H2', '2027-03-01')).toBe('2027-03-01');
    expect(due(t, 'M5_RAMQ_GENERIC_ANNUAL_REPORT', '2027-03-01')).toBe('2027-03-01');
  });

  it('@REQ-M5-021 INESSS : 0 $ pour un générique multisource, 10 542 $ pour une nouvelle teneur', async () => {
    const t = await bed();
    expect(await fee(t, 'INESSS_FEE_MULTISOURCE', '2026-12-01')).toBe(0);
    expect(await fee(t, 'INESSS_FEE_NEW_STRENGTH', '2026-12-01')).toBe(10542);
  });
});
