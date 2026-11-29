/**
 * Tri de niveau 2 et issues (lot M3-09 ; spec §3.1 étapes 9 et 10, §3.2, §3.4) :
 * - issues multiples par paire article × substance, **un cas par patient identifiable**
 *   (`valid_case` exige la grille des 4 critères complète pour ce patient au tri L2) ;
 * - assistant d'attribution du produit (`attributeProduct`, décision finale du PSQ) ;
 * - **jour 0 calculé par le serveur** (`computeLiteratureDay0`, politique prudente
 *   `m3.day0.policy = retrieval`) ;
 * - contrôle croisé avec M1 (DC-M3-02) : un cas existant pour ce patient est **lié** au lieu
 *   d'en créer un nouveau (`linked_existing`) ;
 * - confirmation par le PSQ (e-sign `reviewed`, `TPL-M3-L2-FORM`) ; modification du jour 0 avec
 *   motif et permission `m3.day0.override`, auditée ; renvoi par le PSQ (suppression logique) ;
 * - événements : `literature.case.identified` (+ `M3_LIT_CASE_HANDOFF`, transmission à M1 par le
 *   lot M3-10), `literature.signal_candidate.raised`, `literature.asr_finding.recorded`.
 *
 * REQ-M3-009 à REQ-M3-012, REQ-M3-014, REQ-M3-015.
 *
 * @packageDocumentation
 */
import type {
  EsignProof,
  IsoDate,
  JsonValue,
  RequestContext,
  SignatureChallenge,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  attributeProduct,
  computeLiteratureDay0,
  literatureAsrFindingRecorded,
  literatureCaseIdentified,
  literatureSignalCandidateRaised,
  m3OutcomeConfirmBodySchema,
  m3OutcomesBodySchema,
  type M3AttributionInput,
  type M3AttributionProposal,
  type M3Day0Result,
} from '@biovigil/contracts/m3';
import { meetM3, scheduleM3 } from '../common/deadlines.js';
import {
  audit,
  json,
  jsonObject,
  m3Fail,
  m3Ref,
  newId,
  nowIso,
  parseM3Input,
  publish,
  write,
  type M3Platform,
} from '../common/platform.js';
import type { ArticleService } from '../articles/article.service.js';
import type { DedupeService } from '../dedupe/dedupe.service.js';
import { current } from '../screening/l1/screening.service.js';
import type { ArticleRow, OutcomeRow } from '../store/model.js';
import type { M3Store } from '../store/store.js';

const outcomeRef = (id: UUID) => m3Ref('m3_article_outcome', id);
const articleRef = (id: UUID) => m3Ref('m3_article', id);

/** Citation bibliographique sans PII (titre, revue, année, identifiants). */
export function citationOf(a: ArticleRow): string {
  const parts = [
    a.title.replace(/\.$/, ''),
    a.journal,
    a.pubDate ?? (a.pubYear ? String(a.pubYear) : null),
    a.pmid ? `PMID: ${a.pmid}` : null,
    a.doi ? `doi: ${a.doi}` : null,
  ];
  return parts.filter(Boolean).join('. ').slice(0, 1000);
}

/** Date de publication au format de l'événement (`AAAA`, `AAAA-MM` ou `AAAA-MM-JJ`). */
export function publicationDateOf(a: ArticleRow): string {
  return String(a.pubYear ?? Number(a.firstRetrievedAt.slice(0, 4)));
}

/** Correspondance proposition de l'assistant → issue. */
export function outcomeFromAttribution(p: M3AttributionProposal): {
  type: OutcomeRow['type'];
  exclusionCriterion?: OutcomeRow['exclusionCriterion'];
  presumedOwnProduct: boolean;
} {
  switch (p.decision) {
    case 'not_applicable':
      return { type: 'not_applicable', presumedOwnProduct: false };
    case 'other_mah_product_suspected':
      return { type: 'other_mah_product_suspected', presumedOwnProduct: false };
    case 'excluded_not_own_product':
      return {
        type: 'excluded_not_own_product',
        exclusionCriterion: p.exclusionCriterion ?? 'other_characteristic',
        presumedOwnProduct: false,
      };
    case 'own_product':
      return { type: 'valid_case', presumedOwnProduct: false };
    case 'presumed_own_product':
      return { type: 'valid_case', presumedOwnProduct: true };
  }
}

/** Options de proposition (assistant d'attribution par issue, champ hors contrat : demande §6). */
export interface ProposeOptions {
  attribution?: (M3AttributionInput | undefined)[];
}

/** Crochet appelé après la confirmation d'un cas valide (transmission à M1, lot M3-10). */
export type CaseConfirmedHook = (ctx: RequestContext, outcome: OutcomeRow) => Promise<void>;

/** Service des issues. */
export class OutcomeService {
  onCaseConfirmed?: CaseConfirmedHook;

  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
    private readonly articles: ArticleService,
    private readonly dedupe: DedupeService,
  ) {}

  async require(id: UUID): Promise<OutcomeRow> {
    const o = await this.store.get('outcomes', id);
    if (!o || o.deletedAt) m3Fail('NOT_FOUND', 'outcome_not_found', { id });
    return o;
  }

  /** Assistant d'attribution (§3.4) : proposition et sa justification (étape). */
  async assist(ctx: RequestContext, input: M3AttributionInput) {
    await this.p.authz.assert(ctx, 'm3.outcome.propose');
    const proposal = attributeProduct(input);
    return { proposal, outcome: outcomeFromAttribution(proposal) };
  }

  /** Jour 0 d'un article (§3.2) selon la décision L1 et les copies reçues. */
  async day0For(article: ArticleRow, substanceId: UUID): Promise<M3Day0Result> {
    const l1 = current(
      await this.store.list('screenings', { articleId: article.id, substanceId }),
      'L1',
    );
    const received = (await this.store.list('copies', { articleId: article.id }))
      .map((c) => c.receivedAt)
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort();
    const fullText = l1?.l1Decision === 'needs_full_text' && received[0];
    return computeLiteratureDay0({
      firstRetrievedAt: article.firstRetrievedAt,
      criteriaSource: fullText ? 'full_text' : 'notice',
      ...(fullText ? { fullTextReceivedAt: received[0] } : {}),
      isConferenceAbstract: article.isConferenceAbstract,
      ...(article.receivedByContractorAt
        ? { receivedByContractorAt: article.receivedByContractorAt }
        : {}),
    });
  }

  /** `POST /articles/:id/outcomes` (jour 0 calculé par le serveur). */
  async propose(
    ctx: RequestContext,
    articleId: UUID,
    body: unknown,
    opts: ProposeOptions = {},
  ): Promise<OutcomeRow[]> {
    const input = parseM3Input(m3OutcomesBodySchema, body);
    return write(this.p, ctx, 'm3.outcome.propose', undefined, async (tctx) => {
      const article = await this.articles.require(articleId);
      const out: OutcomeRow[] = [];
      const existing = (await this.store.list('outcomes', { articleId })).filter(
        (o) => !o.deletedAt,
      );
      for (const [i, raw] of input.entries()) {
        const substanceId = raw.substanceId as UUID;
        if (!(await this.articles.substancesOf(article)).includes(substanceId)) {
          m3Fail('VALIDATION', 'article_not_for_substance', { index: i });
        }
        const attribution =
          opts.attribution?.[i] ?? (raw.attribution as M3AttributionInput | undefined);
        const fromAssistant = attribution
          ? outcomeFromAttribution(attributeProduct(attribution))
          : undefined;
        const type = raw.type;
        let day0: { day0: IsoDate; basis: OutcomeRow['day0Basis'] } | undefined;
        let link: { caseId: UUID } | undefined;
        if (type === 'valid_case') {
          if (raw.patientIndex === undefined)
            m3Fail('VALIDATION', 'patient_index_required', { index: i });
          const l2 = current(await this.store.list('screenings', { articleId, substanceId }), 'L2');
          const crit = l2?.criteriaChecklist?.find((c) => c.patientIndex === raw.patientIndex);
          if (!crit || !(crit.reporter && crit.patient && crit.product && crit.reaction)) {
            m3Fail('VALIDATION', 'minimum_criteria_not_met', {
              index: i,
              patientIndex: raw.patientIndex,
            });
          }
          const dup = [...existing, ...out].find(
            (o) =>
              o.type === 'valid_case' &&
              o.substanceId === substanceId &&
              o.patientIndex === raw.patientIndex,
          );
          if (dup)
            m3Fail('CONFLICT', 'patient_already_has_case', { patientIndex: raw.patientIndex });
          const d = await this.day0For(article, substanceId);
          day0 = { day0: d.day0, basis: d.basis };
          const cases = await this.dedupe.m1Cases(ctx, article);
          const match = cases.find((c) => c.literaturePatientIndex === String(raw.patientIndex));
          if (match) link = { caseId: match.caseId as UUID };
        }
        const now = nowIso(this.p);
        const row: OutcomeRow = {
          id: newId(this.p.clock),
          articleId,
          substanceId,
          presentationIds: raw.presentationIds as UUID[],
          type,
          patientIndex: raw.patientIndex ?? null,
          patientDescriptor: raw.patientDescriptor ?? null,
          missingCriterion: raw.missingCriterion ?? null,
          exclusionCriterion: raw.exclusionCriterion ?? fromAssistant?.exclusionCriterion ?? null,
          // Sans assistant : marque non précisée → produit présumé Biomed (REQ-M3-011, prudent).
          presumedOwnProduct:
            type === 'valid_case' ? (fromAssistant?.presumedOwnProduct ?? true) : false,
          day0: day0?.day0 ?? null,
          day0Basis: day0?.basis ?? null,
          day0OverrideReason: null,
          summary: raw.summary ?? null,
          meddraPtCode: raw.meddraPtCode ?? null,
          meddraVersion: null,
          proposedById: ctx.actor.id,
          confirmedById: null,
          confirmedAt: null,
          handoffStatus: link ? 'linked_existing' : null,
          m1CaseId: link?.caseId ?? null,
          m2SignalId: null,
          m1IntakeId: null,
          handoffAttempts: 0,
          handoffError: null,
          handedOffAt: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          deletedReason: null,
        };
        await this.store.insert(tctx, 'outcomes', row);
        await audit(this.p, tctx, {
          action: 'create',
          entity: outcomeRef(row.id),
          after: json(row),
          metadata: {
            attributionStep: attribution ? attributeProduct(attribution).step : null,
            linkedExistingCase: !!link,
          },
        });
        out.push(row);
      }
      return out;
    });
  }

  /** Défi de signature `reviewed` du PSQ (instantané calculé par le serveur). */
  async signChallenge(ctx: RequestContext, id: UUID): Promise<SignatureChallenge> {
    await this.p.authz.assert(ctx, 'm3.outcome.confirm');
    const o = await this.require(id);
    return this.p.esign.createChallenge(ctx, {
      target: { kind: 'entity_snapshot', entity: outcomeRef(id), snapshot: snapshotOf(o) },
      meaning: 'reviewed',
    });
  }

  /** `POST /outcomes/:id/confirm` (PSQ, e-sign `reviewed` ; jour 0 modifié : motif). */
  async confirm(ctx: RequestContext, id: UUID, body: unknown): Promise<OutcomeRow> {
    const input = parseM3Input(m3OutcomeConfirmBodySchema, body);
    const confirmed = await write(this.p, ctx, 'm3.outcome.confirm', undefined, async (tctx) => {
      const before = await this.require(id);
      if (before.confirmedAt) m3Fail('INVALID_STATE', 'outcome_already_confirmed', { id });
      if (input.day0Override) {
        await this.p.authz.assert(ctx, 'm3.day0.override');
        if (before.type !== 'valid_case') m3Fail('VALIDATION', 'day0_only_for_cases');
      }
      const signature = await this.p.esign.sign(tctx, {
        ...(input.esign as EsignProof),
        ...(input.reason ? { reason: input.reason } : {}),
      });
      const article = await this.articles.require(before.articleId);
      const after: OutcomeRow = {
        ...before,
        ...(input.day0Override
          ? { day0: input.day0Override, day0OverrideReason: input.reason ?? null }
          : {}),
        confirmedById: ctx.actor.id,
        confirmedAt: nowIso(this.p),
        handoffStatus: before.type === 'valid_case' ? (before.handoffStatus ?? 'pending') : null,
        updatedAt: nowIso(this.p),
      };
      await this.store.update(tctx, 'outcomes', after);
      await audit(this.p, tctx, {
        action: 'sign',
        entity: outcomeRef(id),
        before: json({ day0: before.day0, confirmedAt: null }),
        after: json({
          day0: after.day0,
          confirmedAt: after.confirmedAt,
          signatureId: signature.id,
        }),
        ...(input.day0Override ? { reason: input.reason ?? '' } : {}),
        metadata: { day0Overridden: !!input.day0Override },
      });
      await this.p.documents.publish(tctx, {
        template: 'TPL-M3-L2-FORM',
        title: `Évaluation de niveau 2 — ${article.pmid ?? article.doi ?? article.id}`,
        language: 'fr',
        content: jsonObject({
          citation: citationOf(article),
          outcome: snapshotOf(after),
          signatureId: signature.id,
        }),
        entity: outcomeRef(id),
      });
      await this.emit(tctx, after, article);
      const pending = (await this.store.list('outcomes', { articleId: before.articleId })).filter(
        (o) => !o.deletedAt && !o.confirmedAt && o.id !== id,
      );
      if (pending.length === 0)
        await meetM3(this.p, tctx, articleRef(before.articleId), 'M3_LIT_L2_REVIEW', { ref: id });
      return after;
    });
    if (
      confirmed.type === 'valid_case' &&
      confirmed.handoffStatus === 'pending' &&
      this.onCaseConfirmed
    ) {
      await this.onCaseConfirmed(ctx, confirmed);
    }
    return this.require(id);
  }

  private async emit(tctx: TxRequestContext, o: OutcomeRow, article: ArticleRow) {
    const summary = (o.summary ?? article.title).slice(0, 2000);
    switch (o.type) {
      case 'valid_case':
        await publish(this.p, tctx, literatureCaseIdentified, {
          outcomeId: o.id,
          articleId: o.articleId,
          substanceId: o.substanceId,
          day0: o.day0 as IsoDate,
          day0Basis: o.day0Basis ?? 'notice_retrieval',
          presumedOwnProduct: o.presumedOwnProduct,
        });
        if (o.handoffStatus !== 'linked_existing') {
          await scheduleM3(
            this.p,
            tctx,
            'M3_LIT_CASE_HANDOFF',
            outcomeRef(o.id),
            o.day0 as IsoDate,
            { ownerRole: 'pv_specialist' },
          );
        }
        break;
      case 'signal_candidate':
        await publish(this.p, tctx, literatureSignalCandidateRaised, {
          outcomeId: o.id,
          articleId: o.articleId,
          substanceId: o.substanceId,
          ...(o.meddraPtCode ? { meddraPtCode: o.meddraPtCode } : {}),
          summary,
          citation: citationOf(article),
        });
        break;
      case 'asr_relevant':
      case 'secondary_data_study':
        await publish(this.p, tctx, literatureAsrFindingRecorded, {
          outcomeId: o.id,
          articleId: o.articleId,
          substanceId: o.substanceId,
          type: o.type,
          summary,
          citation: citationOf(article),
          publicationDate: publicationDateOf(article),
        });
        break;
      default:
        break;
    }
  }

  /** Renvoi par le PSQ (`outcomes_pending_qhp → to_screen_l2`) : suppression logique motivée. */
  async sendBack(ctx: RequestContext, id: UUID, reason: string): Promise<void> {
    await write(this.p, ctx, 'm3.outcome.confirm', undefined, async (tctx) => {
      const before = await this.require(id);
      if (before.confirmedAt) m3Fail('INVALID_STATE', 'outcome_already_confirmed');
      if (!reason.trim()) m3Fail('REASON_REQUIRED', 'reason_required');
      await this.store.update(tctx, 'outcomes', {
        ...before,
        deletedAt: nowIso(this.p),
        deletedReason: reason,
      });
      await audit(this.p, tctx, {
        action: 'soft_delete',
        entity: outcomeRef(id),
        before: json(before),
        reason,
      });
    });
  }

  /** Issues (écrans, synthèse de période). */
  async list(
    ctx: RequestContext,
    filter: { substanceId?: UUID; type?: OutcomeRow['type'] } = {},
  ): Promise<OutcomeRow[]> {
    await this.p.authz.assert(ctx, 'm3.article.read');
    return (
      await this.store.list('outcomes', {
        ...(filter.substanceId ? { substanceId: filter.substanceId } : {}),
        ...(filter.type ? { type: filter.type } : {}),
      })
    )
      .filter((o) => !o.deletedAt)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
}

function snapshotOf(o: OutcomeRow): JsonValue {
  return json({
    id: o.id,
    articleId: o.articleId,
    substanceId: o.substanceId,
    type: o.type,
    patientIndex: o.patientIndex,
    missingCriterion: o.missingCriterion,
    exclusionCriterion: o.exclusionCriterion,
    presumedOwnProduct: o.presumedOwnProduct,
    day0: o.day0,
    day0Basis: o.day0Basis,
  });
}
