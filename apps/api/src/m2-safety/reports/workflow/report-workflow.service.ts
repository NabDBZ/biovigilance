/**
 * Flux d'un RSA ou d'un RSSP (lot M2-08 ; M2 §3.1 étapes 7 à 9, §3.8, §4 ; REQ-M2-003, 004, 005,
 * 012, 013, 015, 020) :
 *
 * - conclusion sur le **changement important** obligatoire avant la revue ; « significatif » crée
 *   l'avis immédiatement (`M2_HC_SIG_CHANGE_NOTIFY`, 72 h), sans attendre la fin du RSA ;
 * - `drafting` → `in_review` : version figée par le dépôt documentaire, signature `authored` ;
 * - `in_review` → `drafting` : révision demandée, commentaire obligatoire (signatures invalidées) ;
 * - `in_review` → `final` : signatures `reviewed` (medical_reviewer) puis `approved` (pv_head),
 *   **signataires PSQ** (`m2.qhp_roles`, DC-M2-04) et **séparation des tâches** bloquante (le
 *   signataire `authored` ne signe pas `approved`) ; version verrouillée (WORM) par M0 ;
 *   `M2_HC_ASR_FINALIZE_70D` satisfaite ; `safety.report.finalized` ;
 * - `scheduled|data_locked|compiled` → `cancelled` : pv_head, justification ;
 * - rapport rédigé avec l'assistant IA (IA-01 §7, lot L7) : barrière avant `in_review` (sections
 *   IA *QA faite*, suggestions résolues, annexe 7 réappliquée) et mention « Rédaction assistée par
 *   IA » au manifeste de chaque signature (raison de la signature, figée avec elle, réservée à
 *   l'enregistrement : jamais rendue dans le rapport final, QO-IA-07) ;
 * - soumission : jamais d'office (REQ-M2-005) — refus `409` `m2.errors.asrRequiresRequest` sans
 *   demande de Santé Canada liée ; la transmission passe par M6 (`POST /api/v1/m6/submissions`,
 *   lot M2-10).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type EsignProof,
  type JsonValue,
  type RequestContext,
  type SignatureChallenge,
  type SignatureMeaning,
  type SignInput,
  type TxRequestContext,
  type IsoInstant,
  type UUID,
  type VersionView,
} from '@biovigil/contracts';
import {
  M2_FEATURE_FLAGS,
  m2ReportListQuerySchema,
  m2ReportSubmitBodySchema,
  m2ReportTransitionBodySchema,
  m2SignificantChangeConclusionBodySchema,
  safetyReportFinal,
  safetyReportFinalized,
  safetyReportSubmissionRequested,
} from '@biovigil/contracts/m2';
import {
  audit,
  fail,
  m2Ref,
  nowIso,
  paginate,
  parseInput,
  publish,
  write,
  type M2Platform,
} from '../../common/platform.js';
import type { M6SubmissionPort } from '../../adapters/m6/m6-client.js';
import type { SignificantChangeService } from '../../significant-change/notice.service.js';
import type { ReportDocumentService } from '../document.service.js';
import type { ReportRecord } from '../../store/model.js';
import type { M2Store } from '../../store/store.js';
import { reportView } from '../views.js';
import type { AiReviewGatePort } from './ai-review-gate.js';

const reportRef = (id: string) => m2Ref('m2_periodic_report', id);

/** Rôles PSQ par défaut (`m2.qhp_roles`, repli tant qu'aucune désignation `qhp` n'existe). */
export const DEFAULT_QHP_ROLES: readonly string[] = (M2_FEATURE_FLAGS.find(
  (f) => f.key === 'm2.qhp_roles',
)?.prudentDefault as string[] | undefined) ?? ['medical_reviewer', 'pv_head'];

/** États qu'une annulation peut quitter (§3.8). */
const CANCELLABLE = new Set(['scheduled', 'data_locked', 'compiled']);

/** Service du flux des rapports. */
export class ReportWorkflowService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
    private readonly notices: SignificantChangeService,
    private readonly deps: {
      m6?: M6SubmissionPort;
      documents?: ReportDocumentService;
      /** Relecture IA (barrière avant la revue, mention au manifeste de signature). */
      aiReview?: AiReviewGatePort;
    } = {},
  ) {}

  /**
   * Entrée de signature : la preuve, complétée de la mention IA (manifeste de signature, figée
   * avec la signature) si une exécution de l'assistant existe pour ce rapport. La mention est
   * marquée `reasonRecordOnly` (décision QO-IA-07 du 2026-12-04) : elle reste inscrite à
   * l'enregistrement de signature et à la piste d'audit, mais n'est pas reproduite dans le rapport
   * remis à Santé Canada (page de signatures du DOCX et du PDF/A).
   */
  private async signInput(
    r: ReportRecord,
    esign: EsignProof,
  ): Promise<{ input: SignInput; disclosure: string | null }> {
    const disclosure = (await this.deps.aiReview?.signatureDisclosure(r.id)) ?? null;
    return {
      input: disclosure ? { ...esign, reason: disclosure, reasonRecordOnly: true } : esign,
      disclosure,
    };
  }

  /** Rôles PSQ en vigueur (indicateur `m2.qhp_roles`, sinon valeur prudente). */
  private async qhpRoles(): Promise<readonly string[]> {
    const settings = this.p.settings as { flagValue?: (k: string) => Promise<unknown> };
    try {
      const v = await settings.flagValue?.('m2.qhp_roles');
      if (Array.isArray(v) && v.every((x) => typeof x === 'string') && v.length) return v;
    } catch {
      // Valeur prudente.
    }
    return DEFAULT_QHP_ROLES;
  }

  private async assertQhp(ctx: RequestContext): Promise<void> {
    const roles = await this.qhpRoles();
    if (!ctx.actor.roles.some((r) => roles.includes(r))) {
      fail('FORBIDDEN', 'signer_not_qhp', { roles: [...roles] });
    }
  }

  private async require(id: string): Promise<ReportRecord> {
    const r = await this.store.get('report', id);
    if (!r || r.deletedAt) fail('NOT_FOUND', 'report_not_found', { reportId: id });
    return r;
  }

  private async currentVersion(ctx: RequestContext, r: ReportRecord): Promise<VersionView> {
    if (!r.documentId) fail('INVALID_STATE', 'report_without_document', { reportId: r.id });
    return (await this.p.documents.get(ctx, r.documentId as UUID)).currentVersion;
  }

  async list(ctx: RequestContext, query: unknown) {
    const q = parseInput(m2ReportListQuerySchema, query);
    await this.p.authz.assert(ctx, 'm2.report.read');
    const all = await this.store.find('report', {
      ...(q.status ? { status: q.status } : {}),
      ...(q.substanceId ? { substanceId: q.substanceId } : {}),
      ...(q.type ? { type: q.type } : {}),
    });
    const sorted = all.sort((a, b) =>
      a.periodEnd < b.periodEnd ? -1 : a.periodEnd > b.periodEnd ? 1 : a.number < b.number ? -1 : 1,
    );
    return paginate(sorted.map(reportView), q);
  }

  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm2.report.read', { entity: reportRef(id) });
    const r = await this.require(id);
    return { ...reportView(r), deadlines: await this.p.deadlines.listForEntity(reportRef(id)) };
  }

  /**
   * Défi de signature sur la version du document du rapport. Pour `authored`, la version est
   * d'abord soumise en revue (gel + hachage par M0) : la signature porte sur la version figée.
   */
  async signChallenge(
    ctx: RequestContext,
    id: UUID,
    meaning: Extract<SignatureMeaning, 'authored' | 'reviewed' | 'approved'>,
  ): Promise<SignatureChallenge> {
    const r = await this.require(id);
    const perm =
      meaning === 'authored'
        ? 'm2.report.edit'
        : meaning === 'reviewed'
          ? 'm2.report.review_sign'
          : 'm2.report.approve';
    await this.p.authz.assert(ctx, perm, { entity: reportRef(id) });
    let v = await this.currentVersion(ctx, r);
    if (meaning === 'authored') {
      this.assertReadyForReview(r);
      // Barrière IA avant le gel de la version (IA-01 §7).
      await this.deps.aiReview?.assertReadyForReview(ctx, r.id);
      if (v.status === 'draft') v = await this.p.documents.submitForReview(ctx, v.id);
    } else {
      if (r.status !== 'in_review') fail('INVALID_STATE', 'report_not_in_review', { reportId: id });
      await this.assertQhp(ctx);
    }
    return this.p.esign.createChallenge(ctx, {
      target: { kind: 'document_version', documentVersionId: v.id },
      meaning,
    });
  }

  private assertReadyForReview(r: ReportRecord): void {
    if (r.status !== 'drafting') fail('INVALID_STATE', 'report_not_drafting', { reportId: r.id });
    if (r.sigChangeConclusion === 'pending') {
      fail('VALIDATION', 'sig_change_conclusion_required', { reportId: r.id });
    }
  }

  /** `POST /reports/:id/transition`. */
  async transition(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2ReportTransitionBodySchema, body);
    const r = await this.require(id);
    const from = r.status;
    const to = input.to;
    if (from === 'drafting' && to === 'in_review') return this.toReview(ctx, r, input.esign);
    if (from === 'in_review' && to === 'drafting')
      return this.requestRevision(ctx, r, input.reason);
    if (from === 'in_review' && to === 'final') return this.sign(ctx, r, input.esign);
    if (CANCELLABLE.has(from) && to === 'cancelled') return this.cancel(ctx, r, input.reason);
    return fail('INVALID_STATE', 'transition_not_allowed', { from, to });
  }

  private esignOrFail(esign: EsignProof | undefined): EsignProof {
    if (!esign) fail('VALIDATION', 'esign_required');
    return esign;
  }

  private async setStatus(
    tctx: TxRequestContext,
    r: ReportRecord,
    patch: Partial<ReportRecord>,
    reason: string,
    metadata?: Record<string, JsonValue>,
  ): Promise<ReportRecord> {
    const next: ReportRecord = { ...r, ...patch, updatedAt: nowIso(this.p.clock) };
    await this.store.update(tctx, 'report', next);
    await audit(this.p, tctx, {
      action: 'status_change',
      entity: reportRef(r.id),
      before: { status: r.status },
      after: {
        status: next.status,
        ...(patch.finalVersionId ? { finalVersionId: patch.finalVersionId } : {}),
      },
      reason,
      ...(metadata ? { metadata } : {}),
    });
    return next;
  }

  private async toReview(ctx: RequestContext, r: ReportRecord, proof: EsignProof | undefined) {
    const esign = this.esignOrFail(proof);
    this.assertReadyForReview(r);
    await this.deps.aiReview?.assertReadyForReview(ctx, r.id);
    const signed = await this.signInput(r, esign);
    return write(this.p, ctx, 'm2.report.edit', { entity: reportRef(r.id) }, async (tctx) => {
      this.assertReadyForReview(r);
      const sig = await this.p.esign.sign(tctx, signed.input);
      if (sig.meaning !== 'authored')
        fail('VALIDATION', 'unexpected_signature', { meaning: sig.meaning });
      const next = await this.setStatus(tctx, r, { status: 'in_review' }, 'submitted_for_review', {
        signatureId: sig.id,
        ...(signed.disclosure ? { aiDisclosure: signed.disclosure } : {}),
      });
      return reportView(next);
    });
  }

  private async requestRevision(ctx: RequestContext, r: ReportRecord, reason: string | undefined) {
    if (!reason?.trim())
      throw new BiovigilError('REASON_REQUIRED', 'm2.errors.revision_comment_required');
    return write(
      this.p,
      ctx,
      'm2.report.review_sign',
      { entity: reportRef(r.id) },
      async (tctx) => {
        const v = await this.currentVersion(tctx, r);
        if (v.status === 'in_review') await this.p.documents.reject(tctx, v.id, reason);
        const next = await this.setStatus(tctx, r, { status: 'drafting' }, reason);
        return reportView(next);
      },
    );
  }

  /** Signature `reviewed` puis `approved` (PSQ, séparation des tâches) ; `final` à la seconde. */
  private async sign(ctx: RequestContext, r: ReportRecord, proof: EsignProof | undefined) {
    const esign = this.esignOrFail(proof);
    await this.assertQhp(ctx);
    const v0 = await this.currentVersion(ctx, r);
    const next = v0.steps.find((s) => s.status === 'pending')?.meaning;
    const perm = next === 'approved' ? 'm2.report.approve' : 'm2.report.review_sign';
    const signed = await this.signInput(r, esign);
    return write(this.p, ctx, perm, { entity: reportRef(r.id) }, async (tctx) => {
      if (next === 'approved') {
        const authored = (await this.p.esign.listForTarget({ documentVersionId: v0.id })).find(
          (s) => s.meaning === 'authored' && !s.invalidatedAt,
        );
        if (authored?.signerUserId === ctx.actor.id) {
          fail('FORBIDDEN', 'segregation_of_duties', { meaning: 'approved' });
        }
      }
      const sig = await this.p.esign.sign(tctx, signed.input);
      if (sig.meaning !== next)
        fail('VALIDATION', 'unexpected_signature', { meaning: sig.meaning });
      const v = await this.currentVersion(tctx, r);
      if (sig.meaning === 'reviewed' || v.status !== 'signed') {
        await audit(this.p, tctx, {
          action: 'sign',
          entity: reportRef(r.id),
          after: { meaning: sig.meaning, signatureId: sig.id, versionId: v.id },
          ...(signed.disclosure ? { metadata: { aiDisclosure: signed.disclosure } } : {}),
        });
        return reportView(r);
      }
      return reportView(
        await this.finalize(tctx, r, v, { id: sig.id, signedAt: sig.signedAt }, ctx.actor.id),
      );
    });
  }

  /** `final` : version signée, échéance de 70 jours satisfaite, événements de finalisation. */
  private async finalize(
    tctx: TxRequestContext,
    r: ReportRecord,
    v: { id: UUID; hashSha256?: string | null },
    sig: { id: UUID; signedAt: string },
    actorId: UUID,
  ): Promise<ReportRecord> {
    const final = await this.setStatus(
      tctx,
      r,
      { status: 'final', finalVersionId: v.id },
      'approved',
      { signatureId: sig.id, versionHash: v.hashSha256 ?? '' },
    );
    for (const d of await this.p.deadlines.listForEntity(reportRef(r.id))) {
      if (d.rule === 'M2_HC_ASR_FINALIZE_70D' && d.status !== 'met') {
        await this.p.deadlines.markMet(tctx, d.id, {
          kind: 'document_signed',
          ref: `document_version:${v.id}`,
          metAt: sig.signedAt as IsoInstant,
        });
      }
    }
    await publish(this.p, tctx, safetyReportFinalized, {
      reportId: r.id as UUID,
      documentVersionId: v.id,
      sigChangeConclusion: final.sigChangeConclusion,
    });
    await publish(this.p, tctx, safetyReportFinal, {
      reportId: r.id as UUID,
      occurredAt: final.updatedAt,
      actorId,
    });
    return final;
  }

  /**
   * Consommateur `m2.document_status` (`core.document_version.status_changed`) : sur la pile
   * réelle, la version approuvée est rendue en PDF/A puis passe à `signed` après la signature
   * `approved` (file de rendu de M0). Le rapport `in_review` dont la version courante devient
   * `signed` avec une signature `approved` passe alors à `final` (INT-FINAL, D5).
   */
  async onDocumentSigned(
    tctx: TxRequestContext,
    documentId: UUID,
    versionId: UUID,
    hashSha256: string | undefined,
  ) {
    const [r] = await this.store.find('report', { documentId, status: 'in_review' });
    if (!r) return;
    const approved = (await this.p.esign.listForTarget({ documentVersionId: versionId })).find(
      (s) => s.meaning === 'approved' && !s.invalidatedAt,
    );
    if (!approved) return;
    // Version et empreinte de l'événement (le contexte système ne lit pas le dépôt documentaire).
    await this.finalize(
      tctx,
      r,
      { id: versionId, hashSha256: hashSha256 ?? null },
      { id: approved.id, signedAt: approved.signedAt },
      approved.signerUserId as UUID,
    );
  }

  private async cancel(ctx: RequestContext, r: ReportRecord, reason: string | undefined) {
    if (!reason?.trim())
      throw new BiovigilError('REASON_REQUIRED', 'm2.errors.cancel_reason_required');
    return write(this.p, ctx, 'm2.report.approve', { entity: reportRef(r.id) }, async (tctx) =>
      reportView(await this.setStatus(tctx, r, { status: 'cancelled' }, reason)),
    );
  }

  /** `POST /reports/:id/significant-change` (avant la revue). */
  async concludeSignificantChange(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2SignificantChangeConclusionBodySchema, body);
    const entity = reportRef(id);
    return write(this.p, ctx, 'm2.report.edit', { entity }, async (tctx) => {
      const r = await this.require(id);
      if (!['compiled', 'drafting'].includes(r.status)) {
        fail('INVALID_STATE', 'sig_change_after_review', { reportId: id, status: r.status });
      }
      if (r.sigChangeConclusion === 'significant_change') {
        // Un avis existe déjà : la conclusion ne peut plus être retirée (avis déjà dû).
        fail('INVALID_STATE', 'sig_change_already_concluded', { reportId: id });
      }
      const now = nowIso(this.p.clock);
      const next: ReportRecord = {
        ...r,
        sigChangeConclusion: input.conclusion,
        sigChangeRationale: input.rationale,
        updatedAt: now,
      };
      await this.store.update(tctx, 'report', next);
      await audit(this.p, tctx, {
        action: 'update',
        entity,
        before: { sigChangeConclusion: r.sigChangeConclusion },
        after: { sigChangeConclusion: next.sigChangeConclusion },
        reason: input.rationale,
      });
      if (input.conclusion !== 'significant_change') return { report: reportView(next) };
      const notice = await this.notices.create(tctx, {
        substanceId: r.substanceId,
        presentationIds: r.presentationIds,
        origin: 'asr',
        reportId: r.id,
        conclusionAt: now,
        description: input.rationale,
        basis: `${r.number} (${r.periodStart} → ${r.periodEnd})`,
      });
      return { report: reportView(next), noticeId: notice.id as UUID };
    });
  }

  /**
   * `POST /reports/:id/submit` : jamais d'office (REQ-M2-005). Sans demande de Santé Canada liée,
   * refus `INVALID_STATE` (409) `m2.errors.asrRequiresRequest`.
   */
  async submit(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2ReportSubmitBodySchema, body);
    await this.p.authz.assert(ctx, 'm2.submission.transmit', { entity: reportRef(id) });
    const r = await this.require(id);
    if (r.status !== 'final' && r.status !== 'submission_pending') {
      fail('INVALID_STATE', 'report_not_final', { reportId: id, status: r.status });
    }
    const hcRequestId = input.hcRequestId ?? r.hcRequestId;
    if (!hcRequestId) {
      throw new BiovigilError('INVALID_STATE', 'm2.errors.asrRequiresRequest', { reportId: id });
    }
    const req = await this.store.get('hcRequest', hcRequestId);
    if (!req || req.deletedAt || req.status === 'closed') {
      throw new BiovigilError('INVALID_STATE', 'm2.errors.asrRequiresRequest', { reportId: id });
    }
    if (r.hcRequestId && r.hcRequestId !== hcRequestId) {
      fail('CONFLICT', 'report_linked_other_request', { reportId: id });
    }
    if (!this.deps.m6) fail('INVALID_STATE', 'm6_not_connected', { reportId: id });
    if (!this.deps.documents) fail('INVALID_STATE', 'm6_not_connected', { reportId: id });
    const ntr = await this.deps.documents.signedNoteToReviewer(ctx, r);
    if (!ntr) fail('INVALID_STATE', 'ntr_not_signed', { reportId: id });
    const finalVersionId =
      r.finalVersionId ?? fail('INVALID_STATE', 'report_not_final', { reportId: id });
    // Examens étrangers : fichiers joints au rapport (`foreignReviewAttachmentIds`), transmis par
    // M6 avec le paquet ; seules les versions de documents signées vont dans `documentVersionIds`.
    const versions = [finalVersionId as UUID, ntr];
    // Demande à M6 (INT-02 ; hors transaction de M2 : appel synchrone et idempotent).
    const out = await this.deps.m6.request({
      sourceModule: 'm2',
      sourceRef: `m2:report:${r.id}`,
      sourceEntity: reportRef(r.id),
      authority: 'HC_MHPD',
      channelHint: input.channel,
      documentVersionIds: versions,
      ...(req.deadlineId ? { deadlineId: req.deadlineId as UUID } : {}),
    });
    return write(this.p, ctx, 'm2.submission.transmit', { entity: reportRef(id) }, async (tctx) => {
      const current = await this.require(id);
      const now = nowIso(this.p.clock);
      await this.store.update(tctx, 'report', {
        ...current,
        hcRequestId,
        submissionId: out.submissionId,
        status: 'submission_pending',
        updatedAt: now,
      });
      await this.store.update(tctx, 'hcRequest', {
        ...req,
        submissionId: out.submissionId,
        status: 'ready_to_submit',
        updatedAt: now,
      });
      await audit(this.p, tctx, {
        action: 'submit',
        entity: reportRef(id),
        after: { submissionId: out.submissionId, hcRequestId, documentVersionIds: versions },
        metadata: { replayed: out.replayed, deliveryMode: out.deliveryMode },
      });
      await publish(this.p, tctx, safetyReportSubmissionRequested, {
        reportId: id,
        hcRequestId: hcRequestId as UUID,
        documentVersionIds: versions,
        submissionId: out.submissionId,
      });
      return { submissionId: out.submissionId };
    });
  }
}
