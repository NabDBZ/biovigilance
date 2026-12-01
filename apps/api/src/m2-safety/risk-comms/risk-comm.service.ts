/**
 * Communications sur les risques (lot M2-20 ; M2 §3.7, §3.8, §6 ; REQ-M2-032, 033) :
 *
 * - **jour 0** = besoin convenu avec Santé Canada ; **chemin critique** selon la priorité (S26) :
 *   standard `M2_HC_HPRC_STANDARD` (25 j ouvrables, comptés en jours civils tant que
 *   `m2.hprc.use_business_days` est faux), accéléré `M2_HC_HPRC_EXPEDITED` (10 j), urgent
 *   `M2_HC_HPRC_URGENT_48H` (48 h réelles) ; satisfait à la diffusion ;
 * - **brouillon** `TPL-M2-HPRC` (mention « ÉBAUCHE », date et version) : le gabarit CRPS n'est
 *   **jamais** utilisé pour une communication non approuvée (`company_communication` refusée) ;
 * - cycle §3.8 : soumission à Santé Canada, révisions, approbation, traduction, vérification
 *   (versions finales FR **et** EN exigées), copies signées (`approved` du pv_head sur
 *   l'instantané), diffusion (liste ciblée exigée), **rapport de diffusion à 14 j**
 *   (`M2_HC_HPRC_DISTRIBUTION_14D` ; groupes, date, méthodes, nombre de destinataires ;
 *   `TPL-M2-HPRC-DIST`), évaluation de l'efficacité facultative, clôture.
 *
 * La correspondance avec Santé Canada passe par courriel (riskcommunications-
 * communicationdesrisques@hc-sc.gc.ca) : les transitions consignent les étapes, aucun envoi.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type JsonValue,
  type Locale,
  type RequestContext,
  type SignatureChallenge,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  m2DistributionReportBodySchema,
  m2RiskCommCreateBodySchema,
  m2RiskCommDraftBodySchema,
  m2RiskCommListQuerySchema,
  m2RiskCommPatchBodySchema,
  m2RiskCommTransitionBodySchema,
  safetyRiskCommunicationDisseminated,
  safetyRiskCommunicationDistributionReported,
} from '@biovigil/contracts/m2';
import {
  audit,
  easternDate,
  easternYear,
  fail,
  m2Ref,
  newId,
  nowIso,
  paginate,
  parseInput,
  publish,
  signedTargetHash,
  write,
  type M2Platform,
} from '../common/platform.js';
import { fillTemplate, loadTemplate } from '../reports/merge-fields.js';
import { evidenceKind } from '../rmp/rmp.service.js';
import type { RiskCommRecord } from '../store/model.js';
import type { M2Store } from '../store/store.js';

const rcRef = (id: string) => m2Ref('m2_risk_communication', id);

/** Règle du chemin critique selon la priorité (S26). */
export const HPRC_CRITICAL_PATH_RULE = {
  standard: 'M2_HC_HPRC_STANDARD',
  expedited: 'M2_HC_HPRC_EXPEDITED',
  urgent: 'M2_HC_HPRC_URGENT_48H',
} as const;

/** Transitions permises d'une CRPS (§3.8). */
export const RISK_COMM_TRANSITIONS: Readonly<Record<string, readonly string[]>> = {
  proposed: ['drafting'],
  drafting: ['submitted_to_hc'],
  submitted_to_hc: ['hc_revisions', 'hc_approved'],
  hc_revisions: ['submitted_to_hc'],
  hc_approved: ['translating'],
  translating: ['translation_verified'],
  translation_verified: ['signed'],
  signed: ['disseminated'],
  disseminated: [],
  distribution_reported: ['closed'],
  closed: [],
};

const DIST_SIGNATURE_PLAN = [{ order: 1, meaning: 'approved' as const, assigneeRole: 'pv_head' }];

/** Vue d'une CRPS (contrat `m2RiskCommunicationSchema`). */
export function riskCommView(r: RiskCommRecord) {
  return {
    id: r.id,
    number: r.number,
    type: r.type,
    priority: r.priority,
    substanceId: r.substanceId,
    presentationIds: r.presentationIds,
    signalId: r.signalId,
    foreignActionId: r.foreignActionId,
    rmpId: r.rmpId,
    agreedWithHcAt: r.agreedWithHcAt,
    status: r.status,
    draftDocumentId: r.draftDocumentId,
    finalFrVersionId: r.finalFrVersionId,
    finalEnVersionId: r.finalEnVersionId,
    hcApprovedAt: r.hcApprovedAt,
    translationVerifiedAt: r.translationVerifiedAt,
    disseminatedAt: r.disseminatedAt,
    recipientsReached: r.recipientsReached,
    distributionReportSentAt: r.distributionReportSentAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/** Service des communications sur les risques. */
export class RiskCommunicationService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
  ) {}

  private async require(id: string): Promise<RiskCommRecord> {
    const r = await this.store.get('riskComm', id);
    if (!r || r.deletedAt) fail('NOT_FOUND', 'risk_comm_not_found', { id });
    return r;
  }

  private snapshot(r: RiskCommRecord): JsonValue {
    return {
      number: r.number,
      type: r.type,
      priority: r.priority,
      substanceId: r.substanceId,
      finalFrVersionId: r.finalFrVersionId,
      finalEnVersionId: r.finalEnVersionId,
      hcApprovedAt: r.hcApprovedAt,
    };
  }

  private async meet(tctx: TxRequestContext, id: string, rules: readonly string[], ref: string) {
    for (const d of await this.p.deadlines.listForEntity(rcRef(id))) {
      if (rules.includes(d.rule) && (d.status === 'open' || d.status === 'missed') && !d.metAt) {
        await this.p.deadlines.markMet(tctx, d.id, { kind: evidenceKind(d.rule), ref });
      }
    }
  }

  async list(ctx: RequestContext, query: unknown) {
    const q = parseInput(m2RiskCommListQuerySchema, query);
    await this.p.authz.assert(ctx, 'm2.risk_comm.read');
    const all = await this.store.find('riskComm', {
      ...(q.status ? { status: q.status } : {}),
      ...(q.substanceId ? { substanceId: q.substanceId } : {}),
    });
    return paginate(all.sort((a, b) => (a.number < b.number ? -1 : 1)).map(riskCommView), q);
  }

  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm2.risk_comm.read', { entity: rcRef(id) });
    const r = await this.require(id);
    return {
      ...riskCommView(r),
      distributionPlan: r.distributionPlan,
      effectivenessPlan: r.effectivenessPlan,
      deadlines: await this.p.deadlines.listForEntity(rcRef(id)),
    };
  }

  /** `POST /risk-communications` : jour 0 = accord avec Santé Canada ; chemin critique. */
  async create(ctx: RequestContext, body: unknown) {
    const input = parseInput(m2RiskCommCreateBodySchema, body);
    if (input.agreedWithHcAt > nowIso(this.p.clock)) fail('VALIDATION', 'agreed_in_future', {});
    return write(this.p, ctx, 'm2.risk_comm.edit', undefined, async (tctx) => {
      const now = nowIso(this.p.clock);
      const day0At = new Date(input.agreedWithHcAt).toISOString();
      const rec: RiskCommRecord = {
        id: newId(this.p.clock),
        number: await this.store.nextNumber(tctx, 'HPRC', easternYear(this.p.clock)),
        type: input.type,
        priority: input.priority,
        substanceId: input.substanceId,
        presentationIds: input.presentationIds,
        signalId: input.signalId ?? null,
        foreignActionId: input.foreignActionId ?? null,
        rmpId: input.rmpId ?? null,
        agreedWithHcAt: day0At,
        status: 'proposed',
        draftDocumentId: null,
        finalFrVersionId: null,
        finalEnVersionId: null,
        hcApprovedAt: null,
        translationVerifiedAt: null,
        disseminatedAt: null,
        distributionPlan: null,
        recipientsReached: null,
        distributionReportSentAt: null,
        effectivenessPlan: null,
        effectivenessDocumentId: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deletedReason: null,
      };
      await this.store.insert(tctx, 'riskComm', rec);
      await audit(this.p, tctx, {
        action: 'create',
        entity: rcRef(rec.id),
        after: riskCommView(rec) as unknown as JsonValue,
      });
      if (rec.type !== 'company_communication') {
        await this.p.deadlines.schedule(tctx, {
          rule: HPRC_CRITICAL_PATH_RULE[rec.priority],
          entity: rcRef(rec.id),
          day0: easternDate(day0At),
          day0At,
          owner: { role: 'regulatory_affairs' },
        });
      }
      return riskCommView(rec);
    });
  }

  /** `PATCH /risk-communications/:id`. */
  async patch(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2RiskCommPatchBodySchema, body);
    return write(this.p, ctx, 'm2.risk_comm.edit', { entity: rcRef(id) }, async (tctx) => {
      const r = await this.require(id);
      if (
        ['signed', 'disseminated', 'distribution_reported', 'closed'].includes(r.status) &&
        (input.finalFrVersionId || input.finalEnVersionId)
      ) {
        fail('INVALID_STATE', 'risk_comm_signed', { id });
      }
      const next: RiskCommRecord = {
        ...r,
        ...(input.finalFrVersionId ? { finalFrVersionId: input.finalFrVersionId } : {}),
        ...(input.finalEnVersionId ? { finalEnVersionId: input.finalEnVersionId } : {}),
        ...(input.distributionPlan
          ? { distributionPlan: input.distributionPlan as JsonValue }
          : {}),
        ...(input.effectivenessPlan ? { effectivenessPlan: input.effectivenessPlan } : {}),
        updatedAt: nowIso(this.p.clock),
      };
      await this.store.update(tctx, 'riskComm', next);
      await audit(this.p, tctx, {
        action: 'update',
        entity: rcRef(id),
        before: { finalFrVersionId: r.finalFrVersionId, finalEnVersionId: r.finalEnVersionId },
        after: { finalFrVersionId: next.finalFrVersionId, finalEnVersionId: next.finalEnVersionId },
        reason: 'risk_comm_updated',
      });
      return riskCommView(next);
    });
  }

  /** `POST /risk-communications/:id/draft` : brouillon CRPS (ÉBAUCHE) ; jamais hors CRPS. */
  async createDraft(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2RiskCommDraftBodySchema, body);
    const r = await this.require(id);
    if (r.type === 'company_communication') {
      fail('VALIDATION', 'hprc_template_requires_hc_approval', { id });
    }
    if (r.status !== 'proposed' && r.status !== 'drafting' && r.status !== 'hc_revisions') {
      fail('INVALID_STATE', 'risk_comm_not_draftable', { id, status: r.status });
    }
    const lang: Locale = input.language;
    const { content } = fillTemplate(loadTemplate('TPL-M2-HPRC', lang), {
      'hprc.number': r.number,
      'hprc.draft_date': easternDate(nowIso(this.p.clock)),
      'hprc.type': r.type,
      'hprc.priority': r.priority,
      'hprc.presentations': r.presentationIds.join(', ') || null,
      'hprc.summary': null,
      'hprc.issue': null,
      'hprc.advice': null,
    });
    return write(this.p, ctx, 'm2.risk_comm.edit', { entity: rcRef(id) }, async (tctx) => {
      const doc = await this.p.documents.create(tctx, {
        type: 'correspondence',
        title: `${r.number} — TPL-M2-HPRC — ÉBAUCHE`,
        module: 'm2',
        language: lang,
        classificationCode: 'PV-M2-HPRC',
        links: [{ entity: rcRef(id), role: 'subject' }],
        source: { kind: 'generated', tiptapJson: content as unknown as JsonValue },
      });
      const current = await this.require(id);
      const next: RiskCommRecord = {
        ...current,
        draftDocumentId: doc.id,
        status: current.status === 'proposed' ? 'drafting' : current.status,
        updatedAt: nowIso(this.p.clock),
      };
      await this.store.update(tctx, 'riskComm', next);
      await audit(this.p, tctx, {
        action: 'update',
        entity: rcRef(id),
        before: { status: current.status, draftDocumentId: current.draftDocumentId },
        after: { status: next.status, draftDocumentId: doc.id },
        reason: 'hprc_draft_created',
      });
      return { documentId: doc.id };
    });
  }

  /** Défi de signature des copies signées (`approved`, pv_head). */
  async signChallenge(ctx: RequestContext, id: UUID): Promise<SignatureChallenge> {
    await this.p.authz.assert(ctx, 'm2.risk_comm.sign', { entity: rcRef(id) });
    const r = await this.require(id);
    return this.p.esign.createChallenge(ctx, {
      target: { kind: 'entity_snapshot', entity: rcRef(id), snapshot: this.snapshot(r) },
      meaning: 'approved',
    });
  }

  /** `POST /risk-communications/:id/transition` (§3.8). */
  async transition(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2RiskCommTransitionBodySchema, body);
    const permission =
      input.to === 'signed'
        ? 'm2.risk_comm.sign'
        : input.to === 'disseminated' || input.to === 'submitted_to_hc'
          ? 'm2.risk_comm.transmit'
          : 'm2.risk_comm.edit';
    return write(this.p, ctx, permission, { entity: rcRef(id) }, async (tctx) => {
      const r = await this.require(id);
      if (input.to === 'distribution_reported')
        fail('VALIDATION', 'use_distribution_report', { id });
      if (!(RISK_COMM_TRANSITIONS[r.status] ?? []).includes(input.to)) {
        fail('INVALID_STATE', 'risk_comm_transition_not_allowed', { from: r.status, to: input.to });
      }
      if (input.to === 'hc_revisions' && !input.reason) {
        throw new BiovigilError('REASON_REQUIRED', 'm2.errors.risk_comm_reason_required');
      }
      if (input.to === 'submitted_to_hc' && !r.draftDocumentId) {
        fail('INVALID_STATE', 'risk_comm_draft_missing', { id });
      }
      if (input.to === 'translation_verified' && (!r.finalFrVersionId || !r.finalEnVersionId)) {
        // Version bilingue obligatoire (REQ-M2-032).
        fail('INVALID_STATE', 'risk_comm_bilingual_required', { id });
      }
      if (input.to === 'disseminated' && !r.distributionPlan) {
        fail('INVALID_STATE', 'risk_comm_distribution_plan_required', { id });
      }
      const now = nowIso(this.p.clock);
      let signatureId: string | undefined;
      if (input.to === 'signed') {
        if (!r.hcApprovedAt) fail('INVALID_STATE', 'hprc_template_requires_hc_approval', { id });
        if (!input.esign) fail('VALIDATION', 'esign_required', { id });
        const sig = await this.p.esign.sign(tctx, input.esign);
        if (
          sig.meaning !== 'approved' ||
          sig.signedHash !== signedTargetHash(rcRef(id), this.snapshot(r))
        ) {
          throw new BiovigilError('HASH_MISMATCH', 'm2.errors.risk_comm_changed', { id });
        }
        signatureId = sig.id;
      }
      const next: RiskCommRecord = {
        ...r,
        status: input.to,
        ...(input.to === 'hc_approved' ? { hcApprovedAt: now } : {}),
        ...(input.to === 'translation_verified' ? { translationVerifiedAt: now } : {}),
        ...(input.to === 'disseminated' ? { disseminatedAt: now } : {}),
        updatedAt: now,
      };
      await this.store.update(tctx, 'riskComm', next);
      await audit(this.p, tctx, {
        action: signatureId ? 'sign' : 'status_change',
        entity: rcRef(id),
        before: { status: r.status },
        after: { status: next.status, ...(signatureId ? { signatureId } : {}) },
        reason: input.reason ?? `risk_comm_${input.to}`,
      });
      if (input.to === 'disseminated') {
        await this.meet(
          tctx,
          id,
          Object.values(HPRC_CRITICAL_PATH_RULE),
          `m2_risk_communication:${id}:disseminated`,
        );
        const d = await this.p.deadlines.schedule(tctx, {
          rule: 'M2_HC_HPRC_DISTRIBUTION_14D',
          entity: rcRef(id),
          day0: easternDate(now),
          day0At: now,
          owner: { role: 'regulatory_affairs' },
        });
        await publish(this.p, tctx, safetyRiskCommunicationDisseminated, {
          riskCommId: id,
          disseminatedAt: now as never,
          distributionDueAt: d.dueAt,
        });
      }
      return riskCommView(next);
    });
  }

  /** `POST /risk-communications/:id/distribution-report` : rapport à 14 j (`TPL-M2-HPRC-DIST`). */
  async reportDistribution(ctx: RequestContext, id: UUID, body: unknown, language: Locale = 'fr') {
    const input = parseInput(m2DistributionReportBodySchema, body);
    if (input.sentAt > nowIso(this.p.clock)) fail('VALIDATION', 'sent_in_future', {});
    const r = await this.require(id);
    if (r.status !== 'disseminated') fail('INVALID_STATE', 'risk_comm_not_disseminated', { id });
    const { content } = fillTemplate(loadTemplate('TPL-M2-HPRC-DIST', language), {
      'hprc.number': r.number,
      'hprc.disseminated_at': r.disseminatedAt ? easternDate(r.disseminatedAt) : null,
      'dist.groups': input.groups.join(', '),
      'dist.methods': input.methods.join(', '),
      'dist.recipients': String(input.recipientsReached),
    });
    return write(this.p, ctx, 'm2.risk_comm.transmit', { entity: rcRef(id) }, async (tctx) => {
      const doc = await this.p.documents.create(tctx, {
        type: 'report',
        title: `${r.number} — TPL-M2-HPRC-DIST`,
        module: 'm2',
        language,
        classificationCode: 'PV-M2-HPRC',
        links: [{ entity: rcRef(id), role: 'subject' }],
        source: { kind: 'generated', tiptapJson: content as unknown as JsonValue },
        signaturePlanOverride: DIST_SIGNATURE_PLAN,
      });
      const sentAt = new Date(input.sentAt).toISOString();
      const next: RiskCommRecord = {
        ...r,
        status: 'distribution_reported',
        recipientsReached: input.recipientsReached,
        distributionReportSentAt: sentAt,
        distributionPlan: {
          groups: input.groups,
          methods: input.methods,
          reportDocumentId: doc.id,
        },
        updatedAt: nowIso(this.p.clock),
      };
      await this.store.update(tctx, 'riskComm', next);
      await audit(this.p, tctx, {
        action: 'submit',
        entity: rcRef(id),
        before: { status: r.status },
        after: {
          status: next.status,
          recipientsReached: input.recipientsReached,
          documentId: doc.id,
        },
        reason: 'hprc_distribution_report',
      });
      for (const d of await this.p.deadlines.listForEntity(rcRef(id))) {
        if (
          d.rule === 'M2_HC_HPRC_DISTRIBUTION_14D' &&
          (d.status === 'open' || d.status === 'missed') &&
          !d.metAt
        ) {
          await this.p.deadlines.markMet(tctx, d.id, {
            kind: evidenceKind(d.rule),
            ref: `m2_risk_communication:${id}:distribution_reported`,
            metAt: sentAt as never,
          });
        }
      }
      await publish(this.p, tctx, safetyRiskCommunicationDistributionReported, {
        riskCommId: id,
        occurredAt: sentAt,
        actorId: ctx.actor.id,
      } as never);
      return riskCommView(next);
    });
  }
}
