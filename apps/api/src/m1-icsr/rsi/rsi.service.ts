/**
 * RSI et monographies (lot M1-22) : gestion des RSI versionnées (monographie canadienne d'un
 * produit, `DocumentVersion` de M0) et de leurs termes (PT, gravité mentionnée), activation signée
 * (`approved`, `icsr.rsi.activated`), recherche de la RSI en vigueur à une date d'effet et
 * proposition du caractère prévu d'une version de cas (REQ-M1-004).
 *
 * Une RSI activée est figée (termes inclus, déclencheur `icsr_rsi_term_guard`) ; une nouvelle
 * monographie crée une nouvelle RSI, et l'activation borne la période de la précédente.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type EsignProof,
  type IsoInstant,
  type RequestContext,
  type SignatureChallenge,
  type UUID,
} from '@biovigil/contracts';
import { icsrRsiActivated } from '@biovigil/contracts/m1';
import type { M1Flags } from '../common/flags.js';
import {
  audit,
  fail,
  m1Ref,
  newId,
  nowIso,
  publish,
  write,
  type M1Platform,
} from '../common/platform.js';
import { toMs } from '../common/time.js';
import { signedTargetHash, toCanonicalValue } from '../cases/snapshot.js';
import type { RsiRecord, VersionSections } from '../store/model.js';
import type { IcsrRepository } from '../store/repository.js';
import { proposeForSections, rsiInForce, type ExpectednessProposal } from './expectedness.js';

/** Terme d'une RSI. */
export interface RsiTermInput {
  ptCode: number;
  qualifier?: string;
  fatalListed?: boolean;
}

/** Entrée de création d'une RSI. */
export interface RsiCreateInput {
  productId: UUID;
  documentVersionId: UUID;
  effectiveFrom: IsoInstant;
  effectiveTo?: IsoInstant;
  meddraVersion: string;
  terms: RsiTermInput[];
}

const normTerms = (terms: readonly RsiTermInput[]) => {
  const seen = new Set<number>();
  return terms.map((t) => {
    if (!Number.isInteger(t.ptCode) || t.ptCode < 10_000_000 || t.ptCode > 99_999_999) {
      fail('VALIDATION', 'rsi_pt_code');
    }
    if (seen.has(t.ptCode)) fail('VALIDATION', 'rsi_duplicate_pt', { ptCode: t.ptCode });
    seen.add(t.ptCode);
    return {
      ptCode: t.ptCode,
      ...(t.qualifier ? { qualifier: t.qualifier } : {}),
      fatalListed: Boolean(t.fatalListed),
    };
  });
};

/** Service des RSI. */
export class RsiService {
  constructor(
    private readonly p: M1Platform,
    private readonly repo: IcsrRepository,
    private readonly flags: M1Flags,
  ) {}

  async require(id: UUID): Promise<RsiRecord> {
    return (await this.repo.getRsi(id)) ?? fail('NOT_FOUND', 'rsi_not_found', { rsiId: id });
  }

  /** `POST /rsi` : nouvelle RSI (brouillon). */
  async create(ctx: RequestContext, input: RsiCreateInput): Promise<RsiRecord> {
    return write(this.p, ctx, 'm1.rsi.manage', undefined, async (tctx) => {
      if (input.effectiveTo && toMs(input.effectiveTo) <= toMs(input.effectiveFrom)) {
        fail('VALIDATION', 'rsi_period');
      }
      const rec: RsiRecord = {
        id: newId(this.p.clock),
        productId: input.productId,
        documentVersionId: input.documentVersionId,
        effectiveFrom: new Date(input.effectiveFrom).toISOString(),
        ...(input.effectiveTo ? { effectiveTo: new Date(input.effectiveTo).toISOString() } : {}),
        meddraVersion: input.meddraVersion,
        status: 'draft',
        createdAt: nowIso(this.p.clock),
        terms: normTerms(input.terms),
      };
      await this.repo.saveRsi(tctx, rec);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m1Ref('icsr_reference_safety_info', rec.id),
        after: JSON.parse(JSON.stringify(rec)),
      });
      return rec;
    });
  }

  /** `PUT /rsi/{id}/terms` : termes d'une RSI brouillon. */
  async putTerms(
    ctx: RequestContext,
    rsiId: UUID,
    terms: RsiTermInput[],
    reason: string,
  ): Promise<RsiRecord> {
    const entity = m1Ref('icsr_reference_safety_info', rsiId);
    return write(this.p, ctx, 'm1.rsi.manage', { entity }, async (tctx) => {
      const before = await this.require(rsiId);
      if (before.status !== 'draft') fail('LOCKED', 'rsi_terms_frozen', { rsiId });
      const after = { ...before, terms: normTerms(terms) };
      await this.repo.saveRsi(tctx, after);
      await audit(this.p, tctx, {
        action: 'update',
        entity,
        before: { terms: before.terms },
        after: { terms: after.terms },
        reason,
      });
      return after;
    });
  }

  private snapshotOf(r: RsiRecord) {
    return toCanonicalValue({
      productId: r.productId,
      documentVersionId: r.documentVersionId,
      effectiveFrom: r.effectiveFrom,
      effectiveTo: r.effectiveTo,
      meddraVersion: r.meddraVersion,
      terms: r.terms,
    });
  }

  /** Défi de signature de l'activation (instantané de la RSI calculé ici). */
  async activationChallenge(ctx: RequestContext, rsiId: UUID): Promise<SignatureChallenge> {
    const r = await this.require(rsiId);
    if (r.status !== 'draft') fail('INVALID_STATE', 'rsi_not_draft', { rsiId });
    await this.p.authz.assert(ctx, 'm1.rsi.manage', {
      entity: m1Ref('icsr_reference_safety_info', rsiId),
    });
    return this.p.esign.createChallenge(ctx, {
      target: {
        kind: 'entity_snapshot',
        entity: m1Ref('icsr_reference_safety_info', rsiId),
        snapshot: this.snapshotOf(r),
      },
      meaning: 'approved',
    });
  }

  /**
   * Activation signée (`approved`) : la RSI devient la référence à partir de `effectiveFrom` ; la
   * RSI active précédente du produit, sans fin ou chevauchante, est bornée à cette date.
   */
  async activate(ctx: RequestContext, rsiId: UUID, esign: EsignProof): Promise<RsiRecord> {
    const entity = m1Ref('icsr_reference_safety_info', rsiId);
    return write(this.p, ctx, 'm1.rsi.manage', { entity }, async (tctx) => {
      const r = await this.require(rsiId);
      if (r.status !== 'draft') fail('INVALID_STATE', 'rsi_not_draft', { rsiId });
      if (!r.terms.length) fail('VALIDATION', 'rsi_without_terms', { rsiId });
      const sig = await this.p.esign.sign(tctx, esign);
      if (
        sig.meaning !== 'approved' ||
        sig.signedHash !== signedTargetHash(entity, this.snapshotOf(r))
      ) {
        throw new BiovigilError('HASH_MISMATCH', 'm1.errors.rsi_changed', { rsiId });
      }
      const now = nowIso(this.p.clock);
      for (const prev of await this.repo.listRsi(r.productId)) {
        if (prev.id === r.id || prev.status !== 'active') continue;
        const overlaps = !prev.effectiveTo || toMs(prev.effectiveTo) > toMs(r.effectiveFrom);
        if (overlaps && toMs(prev.effectiveFrom) < toMs(r.effectiveFrom)) {
          // Période de la précédente bornée (son historique sert aux cas évalués avant).
          const bounded = { ...prev, effectiveTo: r.effectiveFrom };
          // Termes inchangés : seule la période est fermée (autorisé par la garde des termes).
          await this.repo.saveRsi(tctx, bounded);
          await audit(this.p, tctx, {
            action: 'update',
            entity: m1Ref('icsr_reference_safety_info', prev.id),
            before: { effectiveTo: prev.effectiveTo ?? null },
            after: { effectiveTo: r.effectiveFrom },
            reason: `superseded_by:${r.id}`,
          });
        } else if (overlaps) {
          fail('CONFLICT', 'rsi_period_overlap', { rsiId, otherRsiId: prev.id });
        }
      }
      const active: RsiRecord = {
        ...r,
        status: 'active',
        approvedSignatureId: sig.id,
        activatedAt: now,
      };
      await this.repo.saveRsi(tctx, active);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity,
        before: { status: 'draft' },
        after: { status: 'active', approvedSignatureId: sig.id },
        reason: 'rsi_activated',
      });
      await publish(this.p, tctx, icsrRsiActivated, {
        productId: r.productId,
        rsiId: r.id,
        effectiveFrom: r.effectiveFrom,
      });
      return active;
    });
  }

  /** RSI en vigueur pour un produit à une date d'effet. */
  async inForce(productId: UUID, at: IsoInstant): Promise<RsiRecord | undefined> {
    return rsiInForce(await this.repo.listRsi(productId), productId, at);
  }

  /**
   * Proposition du caractère prévu pour une version : RSI en vigueur au moment de l'évaluation
   * (`assessedAt`, défaut : maintenant) pour chaque produit suspect de Biomed.
   */
  async propose(
    sections: Pick<VersionSections, 'products' | 'reactions'>,
    assessedAt?: IsoInstant,
  ): Promise<ExpectednessProposal[]> {
    const at = assessedAt ?? nowIso(this.p.clock);
    const byProduct = new Map<UUID, RsiRecord | undefined>();
    for (const p of sections.products) {
      if (p.productId && !byProduct.has(p.productId))
        byProduct.set(p.productId, await this.inForce(p.productId, at));
    }
    return proposeForSections(
      sections,
      (id) => byProduct.get(id),
      await this.flags.bool('FATAL_NOT_LISTED_IS_UNEXPECTED'),
    );
  }
}
