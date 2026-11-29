// M1-22 : RSI versionnées et proposition du caractère prévu selon la date d'effet.
// REQ-M1-004. Données synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { dump } from '../test-support/canary.js';
import { SYNTH_PRODUCT_ID, SYNTH_TERMS, activeRsi, fullSections } from '../test-support/cases.js';
import { createM1TestBed } from '../test-support/setup.js';
import type { ReactionRecord, RsiRecord } from '../store/model.js';
import { isFatal, proposeForSections, proposeOne, rsiInForce } from './expectedness.js';

const rsi = (over: Partial<RsiRecord> = {}): RsiRecord => ({
  id: '019acb00-0000-7000-9000-0000000f0001' as UUID,
  productId: SYNTH_PRODUCT_ID,
  documentVersionId: '019acb00-0000-7000-9000-0000000f0002' as UUID,
  effectiveFrom: '2026-01-01T05:00:00.000Z',
  meddraVersion: '29.1',
  status: 'active',
  createdAt: '2026-01-01T05:00:00.000Z',
  terms: [{ ptCode: SYNTH_TERMS.somnolence.ptCode, fatalListed: false }],
  ...over,
});

const reaction = (over: Partial<ReactionRecord> = {}) => ({
  ptCode: SYNTH_TERMS.somnolence.ptCode,
  seriousDeath: false,
  outcome: 'recovered' as const,
  ...over,
});

describe('M1-22 proposition du caractère prévu (pur)', () => {
  it('@REQ-M1-004 PT listé = prévu ; PT absent = imprévu ; sans RSI = imprévu (prudent)', () => {
    expect(proposeOne(rsi(), reaction(), true)).toEqual({
      systemProposal: true,
      reason: 'pt_listed',
    });
    expect(proposeOne(rsi(), reaction({ ptCode: SYNTH_TERMS.hepatitis.ptCode }), true)).toEqual({
      systemProposal: false,
      reason: 'pt_not_listed',
    });
    expect(proposeOne(undefined, reaction(), true)).toEqual({
      systemProposal: false,
      reason: 'no_rsi_in_force',
    });
  });

  it('@REQ-M1-004 un décès non mentionné rend la réaction imprévue (FATAL_NOT_LISTED_IS_UNEXPECTED)', () => {
    expect(isFatal({ seriousDeath: false, outcome: 'fatal' })).toBe(true);
    expect(proposeOne(rsi(), reaction({ seriousDeath: true }), true).reason).toBe(
      'fatal_not_listed',
    );
    expect(proposeOne(rsi(), reaction({ outcome: 'fatal' }), false).systemProposal).toBe(true);
    const fatalListed = rsi({
      terms: [{ ptCode: SYNTH_TERMS.somnolence.ptCode, fatalListed: true }],
    });
    expect(proposeOne(fatalListed, reaction({ seriousDeath: true }), true).systemProposal).toBe(
      true,
    );
  });

  it('retient la RSI active en vigueur à la date d’évaluation', () => {
    const old = rsi({ effectiveTo: '2027-06-01T04:00:00.000Z' });
    const next = rsi({
      id: '019acb00-0000-7000-9000-0000000f0003' as UUID,
      effectiveFrom: '2027-06-01T04:00:00.000Z',
    });
    const draft = rsi({
      id: '019acb00-0000-7000-9000-0000000f0004' as UUID,
      status: 'draft',
      effectiveFrom: '2027-01-01T05:00:00.000Z',
    });
    expect(rsiInForce([old, next, draft], SYNTH_PRODUCT_ID, '2027-03-04T15:00:00Z')?.id).toBe(
      old.id,
    );
    expect(rsiInForce([old, next, draft], SYNTH_PRODUCT_ID, '2027-06-01T04:00:00Z')?.id).toBe(
      next.id,
    );
    expect(rsiInForce([old], SYNTH_PRODUCT_ID, '2025-12-31T00:00:00Z')).toBeUndefined();
  });

  it('ne propose que pour les produits suspects ou interactifs de Biomed', () => {
    const s = fullSections();
    const products = [
      { ...(s.products as Record<string, unknown>[])[0], seq: 1 },
      { seq: 2, role: 'concomitant', isBiomedProduct: true, productId: SYNTH_PRODUCT_ID },
      { seq: 3, role: 'suspect', isBiomedProduct: false, productId: SYNTH_PRODUCT_ID },
    ] as never;
    const reactions = [
      { seq: 1, ...reaction() },
      { seq: 2, ...reaction({ ptCode: SYNTH_TERMS.hepatitis.ptCode }) },
    ] as never;
    const out = proposeForSections({ products, reactions }, () => rsi(), true);
    expect(out.map((o) => `${o.productSeq}x${o.reactionSeq}:${o.systemProposal}`)).toEqual([
      '1x1:true',
      '1x2:false',
    ]);
  });
});

describe('M1-22 service des RSI', () => {
  it('@REQ-M1-004 proposition correcte selon la date d’effet (deux monographies successives)', async () => {
    const t = createM1TestBed();
    await activeRsi(t, {
      effectiveFrom: '2026-01-01T05:00:00Z',
      terms: [{ ptCode: SYNTH_TERMS.somnolence.ptCode }],
    });
    const v2 = await activeRsi(t, {
      effectiveFrom: '2027-06-01T04:00:00Z',
      terms: [{ ptCode: SYNTH_TERMS.somnolence.ptCode }, { ptCode: SYNTH_TERMS.hepatitis.ptCode }],
    });
    const sections = {
      products: [
        { seq: 1, role: 'suspect', isBiomedProduct: true, productId: SYNTH_PRODUCT_ID },
      ] as never,
      reactions: [{ seq: 1, ...reaction({ ptCode: SYNTH_TERMS.hepatitis.ptCode }) }] as never,
    };
    expect((await t.rsi.propose(sections, '2027-03-04T15:00:00Z'))[0]).toMatchObject({
      systemProposal: false,
      reason: 'pt_not_listed',
    });
    expect((await t.rsi.propose(sections, '2027-07-01T15:00:00Z'))[0]).toMatchObject({
      systemProposal: true,
      rsiId: v2.id,
    });
    // La précédente est bornée à la date d'effet de la nouvelle.
    const all = await t.repo.listRsi(SYNTH_PRODUCT_ID);
    expect(all.find((r) => r.id !== v2.id)?.effectiveTo).toBe('2027-06-01T04:00:00.000Z');
    await t.core.flush();
    expect(t.core.events.published('icsr.rsi.activated')).toHaveLength(2);
  });

  it('fige les termes d’une RSI activée et exige la permission de gestion', async () => {
    const t = createM1TestBed();
    const r = await activeRsi(t, { terms: [{ ptCode: SYNTH_TERMS.somnolence.ptCode }] });
    expect(
      dump(await t.rsi.putTerms(t.as('pv_head'), r.id, [], 'SYNTH').catch((e: unknown) => e)),
    ).toContain('rsi_terms_frozen');
    await expect(
      t.rsi.create(t.as('pv_specialist'), {
        productId: SYNTH_PRODUCT_ID,
        documentVersionId: r.documentVersionId,
        effectiveFrom: '2027-01-01T05:00:00Z',
        meddraVersion: '29.1',
        terms: [],
      }),
    ).rejects.toThrow();
  });

  it('refuse un PT invalide ou en double, une RSI sans terme, un chevauchement non résolu', async () => {
    const t = createM1TestBed();
    const ctx = t.as('regulatory_affairs');
    const base = {
      productId: SYNTH_PRODUCT_ID,
      documentVersionId: '019acb00-0000-7000-9000-0000000e0009' as UUID,
      effectiveFrom: '2027-01-01T05:00:00Z',
      meddraVersion: '29.1',
    };
    await expect(t.rsi.create(ctx, { ...base, terms: [{ ptCode: 12 }] })).rejects.toThrow();
    await expect(
      t.rsi.create(ctx, { ...base, terms: [{ ptCode: 10041349 }, { ptCode: 10041349 }] }),
    ).rejects.toThrow();
    const empty = await t.rsi.create(ctx, { ...base, terms: [] });
    const c = await t.rsi.activationChallenge(ctx, empty.id);
    const idToken = t.biz.oidc.issueIdToken({
      sub: ctx.actor.id,
      nonce: t.biz.esign.nonceOf(c.challengeId) ?? '',
    });
    expect(
      dump(
        await t.rsi
          .activate(ctx, empty.id, { challengeId: c.challengeId, idToken })
          .catch((e: unknown) => e),
      ),
    ).toContain('rsi_without_terms');
    // Une RSI plus ancienne que l'active ne peut pas s'intercaler.
    await activeRsi(t, { effectiveFrom: '2027-01-01T05:00:00Z', terms: [{ ptCode: 10041349 }] });
    await expect(
      activeRsi(t, { effectiveFrom: '2026-06-01T04:00:00Z', terms: [{ ptCode: 10041349 }] }),
    ).rejects.toThrow();
  });
});
