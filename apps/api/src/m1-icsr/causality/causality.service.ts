/**
 * Causalité (lot M1-23 ; G.k.9.i, REQ-M1-008) : matrice produit suspect × réaction, méthodes
 * OMS-UMC (par défaut), Naranjo, opinion du déclarant, introspection globale ; possibilité
 * raisonnable dérivée de façon **prudente** ({@link ./methods.js}) ; enregistrement par le
 * médecin évaluateur ou `pv_head` (`m1.assessment.confirm`) dans la version brouillon, audité, et
 * proposition sans écriture par le spécialiste PV (`m1.assessment.propose`).
 *
 * Cas spontané : la causalité est implicite (REQ-M1-008) ; cas sollicité : chaque couple
 * suspect × réaction doit être évalué avant l'approbation (contrôle `causality_and_narrative` du
 * service des cas), et la déclarabilité exige une possibilité raisonnable.
 *
 * @packageDocumentation
 */
import type { JsonValue, RequestContext, UUID } from '@biovigil/contracts';
import {
  causalityMethodSchema,
  causalitySourceSchema,
  icsrCaseUpdated,
  rechallengeSchema,
} from '@biovigil/contracts/m1';
import { z } from 'zod';
import type { CaseService, CaseVersionState } from '../cases/case.service.js';
import {
  audit,
  fail,
  m1Ref,
  nowIso,
  parseInput,
  publish,
  write,
  type M1Platform,
} from '../common/platform.js';
import type { CausalityRecord, VersionSections } from '../store/model.js';
import {
  REPORTER_OPINIONS,
  WHO_UMC_CATEGORIES,
  naranjoReasonablePossibility,
  naranjoScore,
  whoUmcReasonablePossibility,
  type WhoUmcCategory,
} from './methods.js';

const amount = z
  .object({ value: z.number().nonnegative(), unit: z.string().min(1).max(50) })
  .strict();

/** Évaluation saisie pour un couple produit × réaction et une source. */
export const causalityAssessmentSchema = z
  .object({
    productSeq: z.number().int().positive(),
    reactionSeq: z.number().int().positive(),
    source: causalitySourceSchema,
    method: causalityMethodSchema.default('who_umc'),
    /** Résultat (G.k.9.i.2.r.3) ; dérivé pour OMS-UMC et Naranjo. */
    result: z.string().trim().min(1).max(100).optional(),
    whoUmc: z.enum(WHO_UMC_CATEGORIES).optional(),
    naranjoAnswers: z
      .array(z.enum(['yes', 'no', 'unknown']))
      .length(10)
      .optional(),
    /** Seulement plus prudent que la méthode (oui quand elle donne non), jamais l'inverse. */
    reasonablePossibility: z.boolean().optional(),
    onsetFromStart: amount.optional(),
    onsetFromLastDose: amount.optional(),
    rechallenge: rechallengeSchema.optional(),
    dechallenge: z.enum(['positive', 'negative', 'unknown', 'na']).optional(),
  })
  .strict();
/** Évaluation saisie. */
export type CausalityAssessmentInput = z.input<typeof causalityAssessmentSchema>;

/** Corps de `PUT /cases/{id}/versions/{v}/causality` (extension de `causalityPutBodySchema`). */
export const causalityAssessBodySchema = z
  .object({
    causalities: z.array(causalityAssessmentSchema).max(500),
    reason: z.string().trim().min(1).max(2000).optional(),
  })
  .strict();

/** Cellule de la matrice produit × réaction. */
export interface CausalityMatrixCell {
  productSeq: number;
  reactionSeq: number;
  assessments: CausalityRecord[];
  /** Au moins une source retient une possibilité raisonnable, ou causalité implicite (spontané). */
  reasonablePossibility: boolean;
  /** Évaluation exigée avant l'approbation (cas sollicité) et absente. */
  missing: boolean;
}

/** Matrice de causalité d'une version. */
export interface CausalityMatrix {
  caseId: UUID;
  versionNo: number;
  sourceNature: 'unsolicited' | 'solicited';
  /** Causalité implicite (cas spontané, REQ-M1-008). */
  implicit: boolean;
  cells: CausalityMatrixCell[];
}

/** Résout une évaluation : résultat et possibilité raisonnable selon la méthode. */
export function resolveAssessment(
  a: z.output<typeof causalityAssessmentSchema>,
): Pick<CausalityRecord, 'result' | 'reasonablePossibility'> {
  let result: string;
  let derived: boolean;
  switch (a.method) {
    case 'who_umc': {
      const cat = (a.whoUmc ?? a.result) as WhoUmcCategory | undefined;
      if (!cat || !(WHO_UMC_CATEGORIES as readonly string[]).includes(cat)) {
        fail('VALIDATION', 'causality_who_umc_category', {
          productSeq: a.productSeq,
          reactionSeq: a.reactionSeq,
        });
      }
      result = cat;
      derived = whoUmcReasonablePossibility(cat);
      break;
    }
    case 'naranjo': {
      if (!a.naranjoAnswers) {
        fail('VALIDATION', 'causality_naranjo_answers', {
          productSeq: a.productSeq,
          reactionSeq: a.reactionSeq,
        });
      }
      const n = naranjoScore(a.naranjoAnswers);
      result = `${n.category} (${n.score})`;
      derived = naranjoReasonablePossibility(n.category);
      break;
    }
    case 'reporter_opinion': {
      if (a.source !== 'reporter') fail('VALIDATION', 'causality_reporter_opinion_source');
      const r = a.result ?? 'unknown';
      if (!(REPORTER_OPINIONS as readonly string[]).includes(r)) {
        fail('VALIDATION', 'causality_reporter_opinion', {
          productSeq: a.productSeq,
          reactionSeq: a.reactionSeq,
        });
      }
      result = r;
      derived = r !== 'not_related';
      break;
    }
    default: {
      if (!a.result) fail('VALIDATION', 'causality_result_required', { method: a.method });
      result = a.result;
      derived = a.reasonablePossibility ?? true;
    }
  }
  if (a.reasonablePossibility === false && derived) {
    fail('VALIDATION', 'causality_not_prudent', {
      productSeq: a.productSeq,
      reactionSeq: a.reactionSeq,
      method: a.method,
      result,
    });
  }
  return { result, reasonablePossibility: a.reasonablePossibility ?? derived };
}

/** Couples produit suspect (ou en interaction) × réaction d'une version. */
export function suspectPairs(s: Pick<VersionSections, 'products' | 'reactions'>) {
  return s.products
    .filter((p) => p.role === 'suspect' || p.role === 'interacting')
    .flatMap((p) => s.reactions.map((r) => ({ productSeq: p.seq, reactionSeq: r.seq })));
}

/** Matrice d'une version (pure). */
export function buildMatrix(st: CaseVersionState): CausalityMatrix {
  const implicit = st.case.sourceNature === 'unsolicited';
  const cells = suspectPairs(st.sections).map(({ productSeq, reactionSeq }) => {
    const assessments = st.sections.causalities.filter(
      (c) => c.productSeq === productSeq && c.reactionSeq === reactionSeq,
    );
    return {
      productSeq,
      reactionSeq,
      assessments,
      reasonablePossibility: implicit || assessments.some((c) => c.reasonablePossibility),
      missing: !implicit && assessments.length === 0,
    };
  });
  return {
    caseId: st.case.id,
    versionNo: st.version.versionNo,
    sourceNature: st.case.sourceNature,
    implicit,
    cells,
  };
}

/** Service de la causalité. */
export class CausalityService {
  constructor(
    private readonly p: M1Platform,
    private readonly cases: CaseService,
  ) {}

  /** Évaluations résolues (sans écriture). */
  private resolveAll(
    st: CaseVersionState,
    raw: unknown,
    assessedById: UUID,
  ): { records: CausalityRecord[]; reason?: string } {
    const body = parseInput(causalityAssessBodySchema, raw);
    const pairs = new Set(suspectPairs(st.sections).map((x) => `${x.productSeq}x${x.reactionSeq}`));
    const seen = new Set<string>();
    const at = nowIso(this.p.clock);
    const records = body.causalities.map((a): CausalityRecord => {
      const pair = `${a.productSeq}x${a.reactionSeq}`;
      if (!pairs.has(pair)) fail('VALIDATION', 'causality_pair_unknown', { pair });
      const key = `${pair}:${a.source}`;
      if (seen.has(key)) fail('VALIDATION', 'causality_duplicate', { pair, source: a.source });
      seen.add(key);
      const r = resolveAssessment(a);
      return {
        productSeq: a.productSeq,
        reactionSeq: a.reactionSeq,
        source: a.source,
        method: a.method,
        ...r,
        ...(a.onsetFromStart ? { onsetFromStart: a.onsetFromStart } : {}),
        ...(a.onsetFromLastDose ? { onsetFromLastDose: a.onsetFromLastDose } : {}),
        ...(a.rechallenge ? { rechallenge: a.rechallenge } : {}),
        ...(a.dechallenge ? { dechallenge: a.dechallenge } : {}),
        assessedById,
        assessedAt: at,
      };
    });
    return { records, ...(body.reason ? { reason: body.reason } : {}) };
  }

  /** Proposition du spécialiste PV : matrice calculée, rien n'est enregistré. */
  async propose(
    ctx: RequestContext,
    caseId: UUID,
    versionNo: number,
    raw: unknown,
  ): Promise<CausalityMatrix> {
    await this.p.authz.assert(ctx, 'm1.assessment.propose', { entity: m1Ref('icsr_case', caseId) });
    const st = await this.cases.state(caseId, versionNo);
    const { records } = this.resolveAll(st, raw, ctx.actor.id);
    return buildMatrix({ ...st, sections: { ...st.sections, causalities: records } });
  }

  /** `PUT /cases/{id}/versions/{v}/causality` : remplace les évaluations de la version. */
  async confirm(
    ctx: RequestContext,
    caseId: UUID,
    versionNo: number,
    raw: unknown,
  ): Promise<CausalityMatrix> {
    const entity = m1Ref('icsr_case', caseId);
    return write(this.p, ctx, 'm1.assessment.confirm', { entity }, async (tctx) => {
      const st = await this.cases.state(caseId, versionNo);
      const { records, reason } = this.resolveAll(st, raw, tctx.actor.id);
      const saved = await this.cases.saveDerived(
        tctx,
        st,
        { ...st.sections, causalities: records },
        {},
      );
      await audit(this.p, tctx, {
        action: 'update',
        entity: m1Ref('icsr_case_version', st.version.id),
        before: { causalities: st.sections.causalities as unknown as JsonValue },
        after: { causalities: records as unknown as JsonValue },
        reason: reason ?? 'causality_assessment',
        metadata: { caseId, versionNo, assessments: records.length },
      });
      await publish(this.p, tctx, icsrCaseUpdated, {
        caseId,
        versionNo,
        changedSections: ['G'],
      });
      return buildMatrix(saved);
    });
  }

  /** Matrice d'une version (lecture `m1.case.read`). */
  async matrix(ctx: RequestContext, caseId: UUID, versionNo?: number): Promise<CausalityMatrix> {
    await this.p.authz.assert(ctx, 'm1.case.read', { entity: m1Ref('icsr_case', caseId) });
    return buildMatrix(await this.cases.state(caseId, versionNo));
  }
}
