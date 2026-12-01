/**
 * Proposition du caractère prévu (lot M1-22) — fonctions pures. « Imprévue » = nature, gravité ou
 * fréquence non indiquée dans les mentions de risque de la **monographie canadienne** (RSI) en
 * vigueur au moment de l'évaluation (REQ-M1-004). Un décès non mentionné comme tel rend la
 * réaction imprévue (`FATAL_NOT_LISTED_IS_UNEXPECTED`, prudent : vrai). Sans RSI applicable, la
 * proposition est « imprévue » (valeur prudente).
 *
 * @packageDocumentation
 */
import type { IsoInstant, UUID } from '@biovigil/contracts';
import { toMs } from '../common/time.js';
import type { ReactionRecord, RsiRecord, VersionSections } from '../store/model.js';

/** Motif d'une proposition (code sans PII). */
export type ExpectednessReason =
  | 'pt_listed'
  | 'pt_not_listed'
  | 'fatal_not_listed'
  | 'no_rsi_in_force';

/** Proposition pour un couple (produit suspect Biomed, réaction). */
export interface ExpectednessProposal {
  productSeq: number;
  reactionSeq: number;
  rsiId?: UUID;
  /** `true` = prévu selon la RSI. */
  systemProposal: boolean;
  reason: ExpectednessReason;
}

/** RSI active en vigueur à `at` pour un produit (la plus récente si plusieurs). */
export function rsiInForce(
  all: readonly RsiRecord[],
  productId: UUID,
  at: IsoInstant,
): RsiRecord | undefined {
  const t = toMs(at);
  return all
    .filter(
      (r) =>
        r.productId === productId &&
        r.status === 'active' &&
        toMs(r.effectiveFrom) <= t &&
        (r.effectiveTo === undefined || t < toMs(r.effectiveTo)),
    )
    .sort((a, b) => toMs(b.effectiveFrom) - toMs(a.effectiveFrom))[0];
}

/** Vrai si la réaction est fatale (E.i.3.2a ou issue E.i.7 = décès). */
export function isFatal(r: Pick<ReactionRecord, 'seriousDeath' | 'outcome'>): boolean {
  return r.seriousDeath || r.outcome === 'fatal';
}

/** Proposition pour une réaction selon une RSI. */
export function proposeOne(
  rsi: RsiRecord | undefined,
  reaction: Pick<ReactionRecord, 'ptCode' | 'seriousDeath' | 'outcome'>,
  fatalNotListedIsUnexpected: boolean,
): { systemProposal: boolean; reason: ExpectednessReason } {
  if (!rsi) return { systemProposal: false, reason: 'no_rsi_in_force' };
  const term = rsi.terms.find((x) => x.ptCode === reaction.ptCode);
  if (!term) return { systemProposal: false, reason: 'pt_not_listed' };
  if (fatalNotListedIsUnexpected && isFatal(reaction) && !term.fatalListed) {
    return { systemProposal: false, reason: 'fatal_not_listed' };
  }
  return { systemProposal: true, reason: 'pt_listed' };
}

/**
 * Propositions pour tous les couples (produit suspect ou interactif de Biomed, réaction) d'une
 * version, avec la RSI en vigueur à `assessedAt`.
 */
export function proposeForSections(
  sections: Pick<VersionSections, 'products' | 'reactions'>,
  rsiByProduct: (productId: UUID) => RsiRecord | undefined,
  fatalNotListedIsUnexpected: boolean,
): ExpectednessProposal[] {
  const out: ExpectednessProposal[] = [];
  for (const p of sections.products) {
    if (!p.isBiomedProduct || (p.role !== 'suspect' && p.role !== 'interacting')) continue;
    const rsi = p.productId ? rsiByProduct(p.productId) : undefined;
    for (const r of sections.reactions) {
      const { systemProposal, reason } = proposeOne(rsi, r, fatalNotListedIsUnexpected);
      out.push({
        productSeq: p.seq,
        reactionSeq: r.seq,
        ...(rsi ? { rsiId: rsi.id } : {}),
        systemProposal,
        reason,
      });
    }
  }
  return out;
}
