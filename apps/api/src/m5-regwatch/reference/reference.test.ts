// M5-03 : référentiel des normes et des frais (REQ-M5-004, REQ-M5-005, REQ-M5-028).
// Données synthétiques ; montants publics du §5.6 de la spec.
import { describe, expect, it } from 'vitest';
import { createM5TestBed } from '../test-support/setup.js';
import { computeExpectedCad } from './reference.service.js';

describe('M5-03 Référentiel des frais et des normes', () => {
  it('arrondi au cent : 1 049 $ × 0,5 × 0,75 = 393,38 $', () => {
    expect(computeExpectedCad(1049, 50, 25)).toBe(393.38);
    expect(computeExpectedCad(1020, 0, 0)).toBe(1020);
    expect(computeExpectedCad(5626, 25, 0)).toBe(4219.5);
  });

  it('une proposition n’est jamais utilisée avant la double vérification', async () => {
    const t = createM5TestBed();
    const ra = t.as('regulatory_affairs');
    const v = await t.reference.propose(ra, 'fees', {
      code: 'HC_FEE_ADMIN_SUB',
      labelFr: 'Présentation administrative',
      labelEn: 'Administrative submission',
      amountCad: '1049.00',
      unit: 'per_submission',
      smeReductionPct: 50,
      creditIfStdMissed: 25,
      effectiveFrom: '2027-04-01',
      sourceUrl: 'https://exemple.test/frais',
    });
    expect(v.status).toBe('proposed');
    expect(await t.reference.feeAt('HC_FEE_ADMIN_SUB', '2027-05-03')).toBeUndefined();
    // L'auteur ne peut pas vérifier sa propre saisie.
    await expect(
      t.reference.verify(t.other('regulatory_affairs'), 'fees', v.id, { decision: 'confirmed' }),
    ).resolves.toMatchObject({ status: 'active' });
    const fee = await t.reference.expectedFee({
      feeCode: 'HC_FEE_ADMIN_SUB',
      at: '2027-05-03',
      smeApplied: true,
      creditApplied: true,
    });
    expect(fee?.expectedCad).toBe(393.38);
  });

  it('l’auteur ne vérifie pas sa propre version (four_eyes_required)', async () => {
    const t = createM5TestBed();
    const ra = t.as('regulatory_affairs');
    const v = await t.reference.propose(ra, 'standards', {
      code: 'SYNTH_STD',
      labelFr: 'Norme SYNTH',
      labelEn: 'SYNTH standard',
      totalDays: 45,
      effectiveFrom: '2026-04-01',
      sourceUrl: 'https://exemple.test/norme',
    });
    await expect(
      t.reference.verify(ra, 'standards', v.id, { decision: 'confirmed' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      t.reference.verify(t.as('qa'), 'standards', v.id, { decision: 'rejected' }),
    ).rejects.toMatchObject({ code: 'REASON_REQUIRED' });
  });

  it('graine §5.6 : versions par date d’effet ; QO-39 270 j civils ; QO-44 45 j au total', async () => {
    const t = createM5TestBed();
    await t.seedReference();
    expect((await t.reference.feeAt('HC_FEE_ADMIN_SUB', '2027-03-31'))?.amountCad).toBe(1020);
    expect((await t.reference.feeAt('HC_FEE_ADMIN_SUB', '2027-04-01'))?.amountCad).toBe(1049);
    expect((await t.reference.standardAt('OCS_NEW_LICENCE_270', '2027-01-01'))?.totalDays).toBe(
      270,
    );
    expect((await t.reference.standardAt('HC_ADMIN_45', '2027-01-01'))?.totalDays).toBe(45);
    // Idempotent
    const again = await t.reference.seedV1(t.as('regulatory_affairs'));
    expect(again.proposed).toBe(0);
    // Le rôle de lecture seule ne propose pas.
    await expect(
      t.reference.propose(t.as('executive_reader'), 'fees', {
        code: 'X',
        labelFr: 'x',
        labelEn: 'x',
        amountCad: '1',
        effectiveFrom: '2026-04-01',
        sourceUrl: 'https://exemple.test',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
