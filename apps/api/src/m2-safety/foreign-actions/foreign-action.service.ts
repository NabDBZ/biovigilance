/**
 * Mesures prises à l'étranger (lot M2-16 ; M2 §3.5, §3.8 ; RAD C.01.050 ; REQ-M2-020 à 026) :
 *
 * - fiche `BIO-FA-AAAA-NNNN`, **heure 0** = `awarenessAt` (modifiable seulement avec motif,
 *   audité), échéance `M2_HC_FOREIGN_ACTION_72H` en **heures réelles** calculée côté serveur
 *   (passage à l'heure d'été inclus), rappels H+4 (triage), H+24, H+48, H+60, H+68 ;
 * - triage par liste fermée : « hors portée » exige motif, justification et **contre-signature
 *   d'un PSQ** (le statut reste `triaged` jusque-là) ; BPF ou qualité : tâche « aviser M4 » ;
 * - évaluation PSQ (risque grave lié à l'innocuité, pertinent pour le Canada) ;
 * - avis `TPL-M2-FOREIGN` (« décision à venir » si le suivi n'est pas décidé, REQ-M2-025), **avis
 *   combiné** avec le changement important (un seul document, une seule soumission, REQ-M2-026) ;
 * - dépôt via M6 ; retard au-delà de 72 h : justification obligatoire ; courriel de secours :
 *   preuve horodatée, dépôt ESG dû sous 1 j ouvrable (`M2_HC_FOREIGN_EMAIL_FALLBACK_ESG`) ;
 * - suivi `M2_HC_FOREIGN_FOLLOWUP` (30 j, interne) et formulaire de suivi.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type EsignProof,
  type JsonValue,
  type Locale,
  type RequestContext,
  type SignatureChallenge,
  type UUID,
} from '@biovigil/contracts';
import {
  M2_FOREIGN_ACTION_HOURS,
  addHoursUtc,
  m2ForeignActionCreateBodySchema,
  m2ForeignActionFollowUpBodySchema,
  m2ForeignActionNoticeBodySchema,
  m2ForeignActionQhpAssessmentBodySchema,
  m2ForeignActionSubmitBodySchema,
  m2ForeignActionTriageBodySchema,
  safetyForeignActionDetected,
  safetyForeignActionFollowUpSent,
  safetyForeignActionNotified,
  safetyForeignActionTriaged,
} from '@biovigil/contracts/m2';
import type { M6SubmissionPort } from '../adapters/m6/m6-client.js';
import {
  audit,
  easternDate,
  easternYear,
  fail,
  m2Ref,
  newId,
  nowIso,
  parseInput,
  publish,
  signedTargetHash,
  write,
  type M2Platform,
} from '../common/platform.js';
import { fillTemplate, loadTemplate, type MergeValue } from '../reports/merge-fields.js';
import { DEFAULT_QHP_ROLES } from '../reports/workflow/report-workflow.service.js';
import type { SignificantChangeService } from '../significant-change/notice.service.js';
import type { ForeignActionRecord } from '../store/model.js';
import type { M2Store } from '../store/store.js';

const faRef = (id: string) => m2Ref('m2_foreign_action', id);
const HOUR_MS = 3_600_000;

/** Mention « décision à venir » (REQ-M2-025). */
export const DECISION_PENDING = { fr: 'Décision à venir.', en: 'Decision pending.' } as const;

/** Vue d'une mesure (contrat `m2ForeignActionSchema`). */
export function foreignActionView(a: ForeignActionRecord) {
  const { deletedAt: _d, deletedReason: _r, ...rest } = a;
  // Minuterie calculée côté serveur : heure 0 + 72 h réelles (§12, contrôle 6).
  return { ...rest, dueAt: addHoursUtc(a.awarenessAt, M2_FOREIGN_ACTION_HOURS) };
}

/** Service des mesures étrangères. */
export class ForeignActionService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
    private readonly notices: SignificantChangeService,
    private readonly deps: { m6?: M6SubmissionPort } = {},
  ) {}

  private async require(id: string): Promise<ForeignActionRecord> {
    const a = await this.store.get('foreignAction', id);
    if (!a || a.deletedAt) fail('NOT_FOUND', 'foreign_action_not_found', { id });
    return a;
  }

  private isQhp(ctx: RequestContext): boolean {
    return ctx.actor.roles.some((r) => DEFAULT_QHP_ROLES.includes(r));
  }

  private snapshot(a: ForeignActionRecord): JsonValue {
    return {
      number: a.number,
      authorityId: a.authorityId,
      part: a.part,
      actionType: a.actionType,
      title: a.title,
      substanceId: a.substanceId,
      awarenessAt: a.awarenessAt,
      applicability: a.applicability,
      outOfScopeReason: a.outOfScopeReason,
      outOfScopeRationale: a.outOfScopeRationale,
      status: a.status,
    };
  }

  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm2.foreign_action.read', { entity: faRef(id) });
    const a = await this.require(id);
    return { ...foreignActionView(a), deadlines: await this.p.deadlines.listForEntity(faRef(id)) };
  }

  /** Enregistre une mesure : heure 0 et échéance de 72 h (heures réelles). */
  async create(ctx: RequestContext, body: unknown) {
    const input = parseInput(m2ForeignActionCreateBodySchema, body);
    return write(this.p, ctx, 'm2.foreign_action.triage', undefined, async (tctx) => {
      const authority = await this.store.get('foreignAuthority', input.authorityId);
      if (!authority || authority.deletedAt) {
        fail('VALIDATION', 'foreign_authority_unknown', { authorityId: input.authorityId });
      }
      const id = newId(this.p.clock);
      const now = nowIso(this.p.clock);
      const deadline = await this.p.deadlines.schedule(tctx, {
        rule: 'M2_HC_FOREIGN_ACTION_72H',
        entity: faRef(id),
        day0: easternDate(input.awarenessAt),
        day0At: input.awarenessAt,
        owner: { role: 'pv_head' },
      });
      const rec: ForeignActionRecord = {
        id,
        number: await this.store.nextNumber(tctx, 'FA', easternYear(this.p.clock)),
        authorityId: input.authorityId,
        part: input.part,
        actionType: input.actionType,
        actionDate: input.actionDate ?? null,
        title: input.title,
        sourceUrl: input.sourceUrl ?? null,
        foreignProductName: input.foreignProductName ?? null,
        foreignHolder: input.foreignHolder ?? null,
        country: input.country,
        substanceId: input.substanceId,
        affectedPresentationIds: [],
        awarenessAt: input.awarenessAt,
        awarenessSource: input.awarenessSource,
        watchRunId: input.watchRunId ?? null,
        applicability: 'pending',
        outOfScopeReason: null,
        outOfScopeRationale: null,
        qhpUserId: null,
        qhpAssessment: null,
        seriousRisk: null,
        safetyRelated: null,
        gmpOrQuality: false,
        canadianActions: null,
        followUpDecisionPending: false,
        combinedWithSigChange: false,
        combinedWithC01A013: false,
        noticeDocumentId: null,
        channel: null,
        submissionId: null,
        submittedAt: null,
        lateJustification: null,
        deadlineId: deadline.id,
        relatedSignalId: null,
        status: 'detected',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deletedReason: null,
      };
      await this.store.insert(tctx, 'foreignAction', rec);
      await audit(this.p, tctx, { action: 'create', entity: faRef(id), after: this.snapshot(rec) });
      await publish(this.p, tctx, safetyForeignActionDetected, {
        foreignActionId: id,
        authorityCode: authority.code,
        substanceId: rec.substanceId as UUID,
        awarenessAt: rec.awarenessAt,
        dueAt: deadline.dueAt,
      });
      return foreignActionView(rec);
    });
  }

  /** Défi de signature (contre-signature « hors portée » : `reviewed`). */
  async signChallenge(ctx: RequestContext, id: UUID): Promise<SignatureChallenge> {
    await this.p.authz.assert(ctx, 'm2.foreign_action.triage', { entity: faRef(id) });
    const a = await this.require(id);
    return this.p.esign.createChallenge(ctx, {
      target: { kind: 'entity_snapshot', entity: faRef(id), snapshot: this.snapshot(a) },
      meaning: 'reviewed',
    });
  }

  private async verify(ctx: RequestContext, a: ForeignActionRecord, esign: EsignProof) {
    const sig = await this.p.esign.sign(ctx, esign);
    if (sig.signedHash !== signedTargetHash(faRef(a.id), this.snapshot(a))) {
      throw new BiovigilError('HASH_MISMATCH', 'm2.errors.foreign_action_changed', { id: a.id });
    }
    return sig;
  }

  /**
   * Triage. « Hors portée » : motif de la liste fermée, justification et signature ; si le
   * signataire n'est pas un PSQ, le statut reste `triaged` jusqu'à la contre-signature d'un PSQ.
   */
  async triage(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2ForeignActionTriageBodySchema, body);
    return write(this.p, ctx, 'm2.foreign_action.triage', { entity: faRef(id) }, async (tctx) => {
      const a = await this.require(id);
      if (a.status !== 'detected' && a.status !== 'triaged') {
        fail('INVALID_STATE', 'foreign_action_not_triageable', { id, status: a.status });
      }
      const now = nowIso(this.p.clock);
      let next: ForeignActionRecord;
      if (input.applicability === 'out_of_scope') {
        const pendingCountersign = a.status === 'triaged' && a.applicability === 'out_of_scope';
        const base: ForeignActionRecord = {
          ...a,
          applicability: 'out_of_scope',
          outOfScopeReason: input.outOfScopeReason ?? null,
          outOfScopeRationale: input.rationale ?? null,
          affectedPresentationIds: input.affectedPresentationIds,
          updatedAt: now,
        };
        const qhp = this.isQhp(ctx);
        if (qhp && pendingCountersign) {
          // Contre-signature PSQ sur l'état « hors portée » déjà proposé.
          const sig = await this.verify(tctx, a, input.esign as EsignProof);
          next = { ...base, status: 'not_applicable', qhpUserId: ctx.actor.id };
          await audit(this.p, tctx, {
            action: 'sign',
            entity: faRef(id),
            after: { status: 'not_applicable', signatureId: sig.id },
            reason: input.rationale ?? 'countersigned',
          });
        } else {
          const sig = await this.verify(tctx, a, input.esign as EsignProof);
          next = qhp
            ? { ...base, status: 'not_applicable', qhpUserId: ctx.actor.id }
            : { ...base, status: 'triaged' };
          await audit(this.p, tctx, {
            action: 'sign',
            entity: faRef(id),
            after: {
              status: next.status,
              outOfScopeReason: next.outOfScopeReason,
              signatureId: sig.id,
            },
            reason: input.rationale ?? 'out_of_scope',
            metadata: { countersignatureRequired: !qhp },
          });
        }
      } else {
        next = {
          ...a,
          applicability: 'in_scope',
          affectedPresentationIds: input.affectedPresentationIds,
          status: 'assessing',
          updatedAt: now,
        };
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: faRef(id),
          before: { status: a.status },
          after: { status: 'assessing', applicability: 'in_scope' },
          reason: 'triaged_in_scope',
        });
      }
      await this.store.update(tctx, 'foreignAction', next);
      await publish(this.p, tctx, safetyForeignActionTriaged, {
        foreignActionId: id,
        applicability: next.applicability,
        gmpOrQuality: next.gmpOrQuality,
      });
      return foreignActionView(next);
    });
  }

  /** Évaluation PSQ : risque grave lié à l'innocuité → rédaction de l'avis ; sinon hors portée. */
  async qhpAssessment(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2ForeignActionQhpAssessmentBodySchema, body);
    return write(this.p, ctx, 'm2.foreign_action.assess', { entity: faRef(id) }, async (tctx) => {
      const a = await this.require(id);
      if (a.status !== 'assessing') fail('INVALID_STATE', 'foreign_action_not_assessing', { id });
      if (!this.isQhp(ctx)) fail('FORBIDDEN', 'signer_not_qhp');
      const serious = input.seriousRisk && input.safetyRelated;
      if (serious && a.affectedPresentationIds.length === 0) {
        fail('VALIDATION', 'foreign_action_dins_required', { id });
      }
      const next: ForeignActionRecord = {
        ...a,
        seriousRisk: input.seriousRisk,
        safetyRelated: input.safetyRelated,
        gmpOrQuality: input.gmpOrQuality,
        combinedWithSigChange: input.isSignificantChange,
        qhpAssessment: input.assessment,
        qhpUserId: ctx.actor.id,
        status: serious || input.gmpOrQuality ? 'notice_drafting' : 'not_applicable',
        updatedAt: nowIso(this.p.clock),
      };
      await this.store.update(tctx, 'foreignAction', next);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: faRef(id),
        before: { status: a.status },
        after: {
          status: next.status,
          seriousRisk: input.seriousRisk,
          gmpOrQuality: input.gmpOrQuality,
        },
        reason: input.assessment,
      });
      if (input.gmpOrQuality) {
        await this.p.tasks.create(tctx, {
          type: 'm2.foreign_action.notify_m4',
          entity: faRef(id),
          assigneeRole: 'qa',
          priority: 'high',
        });
      }
      return foreignActionView(next);
    });
  }

  private mergeValues(
    a: ForeignActionRecord,
    lang: Locale,
    authorityLabel: string,
  ): Record<string, MergeValue> {
    return {
      'foreign_action.number': a.number,
      'company.mah': null,
      'presentations.dins': a.affectedPresentationIds.join(', ') || null,
      'substance.inn': a.substanceId,
      'foreign_action.authority': `${authorityLabel} (${a.country})`,
      'foreign_action.holder': a.foreignHolder,
      'foreign_action.foreign_product': a.foreignProductName,
      'foreign_action.measure': `${a.actionType}${a.actionDate ? ` — ${a.actionDate}` : ''} : ${a.title}`,
      'foreign_action.awareness_at': a.awarenessAt,
      'foreign_action.canadian_actions': a.followUpDecisionPending
        ? `${a.canadianActions ? `${a.canadianActions} ` : ''}${DECISION_PENDING[lang]}`
        : a.canadianActions,
      'foreign_action.source_url': a.sourceUrl,
      'foreign_action.follow_up_schedule': null,
    };
  }

  /** Génère l'avis (un seul document, combiné au changement important au besoin). */
  async notice(ctx: RequestContext, id: UUID, body: unknown, language: Locale = 'fr') {
    const input = parseInput(m2ForeignActionNoticeBodySchema, body);
    return write(this.p, ctx, 'm2.notice.edit', { entity: faRef(id) }, async (tctx) => {
      const a = await this.require(id);
      if (a.status !== 'notice_drafting')
        fail('INVALID_STATE', 'foreign_action_not_drafting', { id });
      if (a.noticeDocumentId) fail('INVALID_STATE', 'notice_document_exists', { id });
      const authority = await this.store.get('foreignAuthority', a.authorityId);
      const drafted: ForeignActionRecord = {
        ...a,
        canadianActions: input.canadianActions ?? null,
        followUpDecisionPending: input.followUpDecisionPending,
        combinedWithSigChange: input.combineWithSigChange,
        channel: a.gmpOrQuality ? 'online_form_gmp_quality' : 'esg_form',
      };
      const { content } = fillTemplate(
        loadTemplate('TPL-M2-FOREIGN', language),
        this.mergeValues(drafted, language, authority?.code ?? a.authorityId),
      );
      const doc = await this.p.documents.create(tctx, {
        type: 'correspondence',
        title: `${a.number} — TPL-M2-FOREIGN`,
        module: 'm2',
        language,
        classificationCode: 'PV-M2-NOTICES',
        links: [{ entity: faRef(id), role: 'subject' }],
        source: { kind: 'generated', tiptapJson: content as unknown as JsonValue },
        signaturePlanOverride: [{ order: 1, meaning: 'approved', assigneeRole: 'pv_head' }],
      });
      const next: ForeignActionRecord = {
        ...drafted,
        noticeDocumentId: doc.id,
        updatedAt: nowIso(this.p.clock),
      };
      await this.store.update(tctx, 'foreignAction', next);
      if (input.combineWithSigChange) {
        // Avis combiné (REQ-M2-026) : l'avis de changement important partage le même document.
        const n = await this.notices.create(tctx, {
          substanceId: a.substanceId,
          presentationIds: a.affectedPresentationIds,
          origin: 'foreign_action',
          foreignActionId: a.id,
          conclusionAt: nowIso(this.p.clock),
          description: a.title,
          basis: a.qhpAssessment ?? a.title,
        });
        await this.store.update(tctx, 'notice', { ...n, documentId: doc.id, status: 'in_review' });
      }
      await audit(this.p, tctx, {
        action: 'update',
        entity: faRef(id),
        after: {
          noticeDocumentId: doc.id,
          followUpDecisionPending: input.followUpDecisionPending,
          combined: input.combineWithSigChange,
        },
        reason: 'notice_drafted',
      });
      return { documentId: doc.id };
    });
  }

  /** Dépôt via M6 (ou courriel de secours horodaté) ; retard justifié au-delà de 72 h. */
  async submit(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2ForeignActionSubmitBodySchema, body);
    await this.p.authz.assert(ctx, 'm2.submission.transmit', { entity: faRef(id) });
    const a = await this.require(id);
    if (a.status !== 'notice_drafting' && a.status !== 'notice_approved') {
      fail('INVALID_STATE', 'foreign_action_not_ready', { id, status: a.status });
    }
    if (!a.noticeDocumentId) fail('INVALID_STATE', 'notice_not_signed', { id });
    const v = (await this.p.documents.get(ctx, a.noticeDocumentId as UUID)).currentVersion;
    if (v.status !== 'signed') fail('INVALID_STATE', 'notice_not_signed', { id });
    const now = nowIso(this.p.clock);
    const within = Date.parse(now) <= Date.parse(a.awarenessAt) + M2_FOREIGN_ACTION_HOURS * HOUR_MS;
    if (!within && !input.lateJustification) {
      fail('VALIDATION', 'late_justification_required', { id });
    }
    if (!this.deps.m6) fail('INVALID_STATE', 'm6_not_connected', { id });
    const combined = a.combinedWithSigChange
      ? (await this.store.find('notice', { foreignActionId: a.id }))[0]
      : undefined;
    const out = await this.deps.m6.request({
      sourceModule: 'm2',
      sourceRef: `m2:foreign:${a.id}`,
      sourceEntity: faRef(a.id),
      authority: 'HC_MHPD',
      documentVersionIds: [v.id],
      ...(a.deadlineId ? { deadlineId: a.deadlineId as UUID } : {}),
    });
    return write(this.p, ctx, 'm2.submission.transmit', { entity: faRef(id) }, async (tctx) => {
      const current = await this.require(id);
      const next: ForeignActionRecord = {
        ...current,
        channel: input.channel,
        submissionId: out.submissionId,
        submittedAt: now,
        lateJustification: input.lateJustification ?? null,
        status: current.followUpDecisionPending ? 'follow_up_pending' : 'submitted',
        updatedAt: now,
      };
      await this.store.update(tctx, 'foreignAction', next);
      await audit(this.p, tctx, {
        action: 'submit',
        entity: faRef(id),
        after: { submissionId: out.submissionId, channel: input.channel, withinDeadline: within },
        ...(input.lateJustification ? { reason: input.lateJustification } : {}),
      });
      if (input.channel === 'email_fallback_then_esg') {
        // Courriel de secours : preuve horodatée (72 h), versée au dépôt documentaire ; dépôt ESG
        // « sans délai ».
        const evidence = await this.p.documents.create(tctx, {
          type: 'evidence',
          title: `${current.number} — courriel de secours`,
          module: 'm2',
          language: 'fr',
          classificationCode: 'PV-M2-NOTICES',
          links: [{ entity: faRef(id), role: 'evidence' }],
          source: { kind: 'upload', fileId: input.emailEvidenceAttachmentId as UUID },
        });
        for (const d of await this.p.deadlines.listForEntity(faRef(id))) {
          if (d.rule === 'M2_HC_FOREIGN_ACTION_72H' && d.status === 'open') {
            await this.p.deadlines.markMet(tctx, d.id, {
              kind: 'manual_with_document',
              ref: `email:${input.emailEvidenceAttachmentId as string}`,
              documentId: evidence.id,
              metAt: now,
            });
          }
        }
        await this.p.deadlines.schedule(tctx, {
          rule: 'M2_HC_FOREIGN_EMAIL_FALLBACK_ESG',
          entity: faRef(id),
          day0: easternDate(now),
          day0At: now,
          owner: { role: 'regulatory_affairs' },
        });
      }
      if (next.followUpDecisionPending) {
        const fu = await this.p.deadlines.schedule(tctx, {
          rule: 'M2_HC_FOREIGN_FOLLOWUP',
          entity: faRef(id),
          day0: easternDate(now),
          owner: { role: 'pv_head' },
        });
        await this.p.tasks.create(tctx, {
          type: 'm2.foreign_action.follow_up',
          entity: faRef(id),
          assigneeRole: 'pv_head',
          deadlineId: fu.id,
          dueAt: fu.dueAt,
          priority: 'high',
        });
      }
      if (combined) {
        await this.store.update(tctx, 'notice', {
          ...combined,
          submissionId: out.submissionId,
          status: 'submitted',
          updatedAt: now,
        });
      }
      await publish(this.p, tctx, safetyForeignActionNotified, {
        foreignActionId: id,
        submissionId: out.submissionId,
        submittedAt: now,
        withinDeadline: within,
      });
      return { submissionId: out.submissionId };
    });
  }

  /** Formulaire de suivi (décision prise) : soumission M6, clôture. */
  async followUp(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2ForeignActionFollowUpBodySchema, body);
    await this.p.authz.assert(ctx, 'm2.notice.sign', { entity: faRef(id) });
    const a = await this.require(id);
    if (a.status !== 'follow_up_pending')
      fail('INVALID_STATE', 'foreign_action_no_follow_up', { id });
    if (!this.deps.m6) fail('INVALID_STATE', 'm6_not_connected', { id });
    const out = await this.deps.m6.request({
      sourceModule: 'm2',
      sourceRef: `m2:foreign-fu:${a.id}`,
      sourceEntity: faRef(a.id),
      authority: 'HC_MHPD',
      documentVersionIds: [input.documentVersionId],
    });
    return write(this.p, ctx, 'm2.notice.sign', { entity: faRef(id) }, async (tctx) => {
      const now = nowIso(this.p.clock);
      await this.store.update(tctx, 'foreignAction', {
        ...a,
        status: 'closed',
        followUpDecisionPending: false,
        updatedAt: now,
      });
      for (const d of await this.p.deadlines.listForEntity(faRef(id))) {
        if (d.rule === 'M2_HC_FOREIGN_FOLLOWUP' && d.status === 'open') {
          await this.p.deadlines.markMet(tctx, d.id, {
            kind: 'submission_ack',
            ref: `submission:${out.submissionId}`,
          });
        }
      }
      await audit(this.p, tctx, {
        action: 'submit',
        entity: faRef(id),
        after: { followUpSubmissionId: out.submissionId, status: 'closed' },
      });
      await publish(this.p, tctx, safetyForeignActionFollowUpSent, {
        foreignActionId: id,
        submissionId: out.submissionId,
        occurredAt: now,
        actorId: ctx.actor.id,
      });
      return { submissionId: out.submissionId };
    });
  }
}
