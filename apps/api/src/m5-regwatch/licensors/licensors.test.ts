// M5-06 : pipeline des concédants — contacts PII chiffrés et masqués, conditions financières
// filtrées selon la permission (et lecture auditée), étapes, diligence, comparaison des offres.
// Données synthétiques (préfixe SYNTH). REQ-M5-001.
import { describe, expect, it } from 'vitest';
import { createM5TestBed } from '../test-support/setup.js';

const PRODUCT = '019acb00-0000-7000-9000-00000000f001';
const DOC = '019acb00-0000-7000-9000-00000000d001';

async function bed() {
  const t = createM5TestBed('2027-01-15T15:00:00Z');
  const ra = t.as('regulatory_affairs');
  const deal = await t.licensors.create(ra, {
    candidateName: 'SYNTH Pharma Inc.',
    productId: PRODUCT,
    licensorDins: ['99000901'],
    contacts: [{ fullName: 'Contact Synthétique', email: 'contact@exemple.test' }],
  });
  return { t, ra, deal };
}

describe('M5-06 concédants', () => {
  it('contacts chiffrés au repos (enveloppe pii:) et masqués dans les réponses', async () => {
    const { t, deal } = await bed();
    expect(deal.contacts[0]?.fullName).toEqual({ masked: true, kind: 'contact' });
    const stored = (await t.store.dealContacts.list({ dealId: deal.id }))[0]!;
    expect(stored.fullName.startsWith('pii:')).toBe(true);
    expect(stored.fullName).not.toContain('Synthétique');
    expect(
      JSON.stringify(
        await t.core.audit.history(t.as('qa'), {
          module: 'm5',
          type: 'licensor_deal',
          id: deal.id as never,
        }),
      ),
    ).not.toContain('Synthétique');
    expect(deal.diligence).toHaveLength(10);
  });

  it('@REQ-M5-001 champs financiers : absents sans permission, présents et audités avec', async () => {
    const { t, ra, deal } = await bed();
    await t.licensors.patch(ra, deal.id, {
      financials: { offerSupplyPricePct: '40.00', offerRoyaltyPct: '8.00', offerTermYears: 7 },
      reason: 'SYNTH offre reçue',
    });
    const pv = await t.licensors.get(t.as('pv_head'), deal.id);
    expect(pv.financials).toBeUndefined();
    const mine = await t.licensors.get(ra, deal.id);
    expect(mine.financials?.offerSupplyPricePct).toBe('40.00');
    await expect(
      t.licensors.patch(t.as('pv_head'), deal.id, {
        financials: { offerRoyaltyPct: '1.00' },
        reason: 'SYNTH',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const cmp = await t.licensors.compare(ra, { productId: PRODUCT });
    expect(cmp.offers[0]).toMatchObject({
      effectiveCostPct: '48.00',
      thresholdAlerts: ['effective_cost_above_threshold', 'term_below_minimum'],
    });
    await expect(
      t.licensors.compare(t.as('pv_head'), { productId: PRODUCT }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('@REQ-M5-001 étapes : entente signée exige le document ; LoA après l’entente ; abandon motivé', async () => {
    const { t, ra, deal } = await bed();
    await expect(
      t.licensors.patch(ra, deal.id, { stage: 'agreement_signed' }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await t.licensors.patch(ra, deal.id, { stage: 'nda_signed' });
    await expect(t.licensors.patch(ra, deal.id, { stage: 'contacted' })).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    await t.licensors.patch(ra, deal.id, { stage: 'agreement_signed', stageDocumentId: DOC });
    const loa = await t.licensors.patch(ra, deal.id, {
      stage: 'loa_received',
      stageDocumentId: DOC,
    });
    expect(loa.loaDocumentId).toBe(DOC);
    expect(
      (await t.core.flush(), t.core.events.published('homologation.licensor_deal.stage_changed'))
        .length > 0,
    ).toBe(true);
    await expect(
      t.licensors.patch(ra, deal.id, { stage: 'abandoned', abandonReason: 'SYNTH' }),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    const d2 = await t.licensors.create(ra, { candidateName: 'SYNTH B', productId: PRODUCT });
    await expect(t.licensors.patch(ra, d2.id, { stage: 'abandoned' })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    const ab = await t.licensors.patch(ra, d2.id, { stage: 'abandoned', abandonReason: 'SYNTH' });
    expect(ab.abandonReason).toBe('SYNTH');
  });

  it('diligence et lecture des listes', async () => {
    const { t, ra, deal } = await bed();
    const d = await t.licensors.diligence(ra, deal.id, 'QA_AUDIT', { status: 'ok' });
    expect(d.diligence.find((i) => i.itemCode === 'QA_AUDIT')?.status).toBe('ok');
    await expect(
      t.licensors.diligence(ra, deal.id, 'NOPE', { status: 'ok' }),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await t.licensors.list(t.as('qa'))).toHaveLength(1);
    // Démasquage : réservé à l'écriture de la fiche, puis contrôlé par M0 (PiiCrypto).
    await expect(
      t.licensors.revealContact(t.as('pv_head'), deal.id, deal.contacts[0]!.id),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
