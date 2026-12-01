/**
 * Plans de gestion des risques (lot M2-18 ; M2 §3.6, §3.8 ; REQ-M2-027, 028, 029, 036) :
 *
 * - **registre et versions** : `BIO-RMP-AAAA-NNNN`, type (PGR, PGR de référence avec ACS,
 *   CSO-tRMP, plan conjoint) et fondement ; nouvelle version à partir d'un PGR accepté ou à mettre
 *   à jour (`previousVersionId`), l'ancienne passe à `superseded` à l'acceptation de la nouvelle ;
 *   pour une **présentation administrative**, les éléments du PGR antérieur continuent de
 *   s'appliquer (préoccupations reprises dans la nouvelle version) ;
 * - **documents** : ACS (`TPL-M2-RMP-CSA`), résumés FR et EN (`TPL-M2-RMP-SUMMARY`), note au
 *   réviseur (`TPL-M2-RMP-NTR`, module 1.3.8.2), corps du CSO-tRMP (`TPL-M2-CSO-TRMP`, 4 sections) ;
 * - **préoccupations** (ICH E2E) : risques identifiés importants, potentiels importants,
 *   renseignements manquants, liées aux signaux ;
 * - **cycle** : revue, approbation interne signée `approved` (pv_head, instantané serveur),
 *   soumission via M6 (CESG, `HC_MHPD`), examen, clarifications (`M2_HC_RMP_CLARIFICATION` : 15 j,
 *   borne prudente), acceptation, mise à jour requise (`M2_HC_RMP_UPDATE_ON_CHANGE`).
 *
 * Dispositions « agiles » (C.01.701, 1er avril 2027, REQ-M2-029) : un PGR accepté avant cette
 * date est marqué « PGR existant » dans sa vue ; le texte de C.01.701 reste à confirmer.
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
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  M2_RMP_CLARIFICATION_FALLBACK_DAYS,
  m2DeadlineRule,
  m2RmpCreateBodySchema,
  m2RmpDocumentBodySchema,
  m2RmpListQuerySchema,
  m2RmpTransitionBodySchema,
  m2SafetyConcernBodySchema,
  safetyRmpAccepted,
  safetyRmpSubmitted,
} from '@biovigil/contracts/m2';
import type { M6SubmissionPort } from '../adapters/m6/m6-client.js';
import {
  audit,
  easternDate,
  easternYear,
  endOfEasternDay,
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
import { fillTemplate, loadTemplate, type MergeValue } from '../reports/merge-fields.js';
import type { CommitmentRecord, ConcernRecord, RmpRecord } from '../store/model.js';
import type { M2Store } from '../store/store.js';

const rmpRef = (id: string) => m2Ref('m2_risk_management_plan', id);
const DAY_MS = 86_400_000;
const addDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** Entrée en vigueur des dispositions agiles sur les PGR (C.01.701, REQ-M2-029). */
export const M2_AGILE_RMP_EFFECTIVE_DATE = '2027-04-01';

/** Transitions permises du PGR (§3.8). */
export const RMP_TRANSITIONS: Readonly<Record<string, readonly string[]>> = {
  draft: ['in_review', 'withdrawn'],
  in_review: ['draft', 'approved_internal'],
  approved_internal: ['submitted', 'draft'],
  submitted: ['under_hc_review'],
  under_hc_review: ['clarification_requested', 'accepted'],
  clarification_requested: ['under_hc_review'],
  accepted: ['update_required'],
  update_required: [],
  superseded: [],
  withdrawn: [],
};

/** Plan de signature des documents du PGR (§10 : `approved` du pv_head). */
const RMP_DOC_SIGNATURE_PLAN = [
  { order: 1, meaning: 'approved' as const, assigneeRole: 'pv_head' },
];

const DOC_FIELD = {
  body: 'bodyDocumentId',
  csa: 'csaDocumentId',
  summary_fr: 'summaryFrDocumentId',
  summary_en: 'summaryEnDocumentId',
  note_to_reviewer: 'noteToReviewerDocumentId',
} as const;

/** Nature de preuve déclarée par la règle (le moteur refuse une autre nature). */
export function evidenceKind(rule: string) {
  return m2DeadlineRule(rule)?.evidenceKinds[0] ?? 'entity_state';
}

const isCso = (r: RmpRecord) => r.type === 'cso_trmp' || r.type === 'joint_cso_trmp';

/** Vue d'un PGR (contrat `m2RmpSchema`). */
export function rmpView(r: RmpRecord) {
  return {
    id: r.id,
    number: r.number,
    substanceId: r.substanceId,
    presentationIds: r.presentationIds,
    type: r.type,
    basis: r.basis,
    versionLabel: r.versionLabel,
    previousVersionId: r.previousVersionId,
    status: r.status,
    referenceRmpAttachmentId: r.referenceRmpAttachmentId,
    bodyDocumentId: r.bodyDocumentId,
    csaDocumentId: r.csaDocumentId,
    summaryFrDocumentId: r.summaryFrDocumentId,
    summaryEnDocumentId: r.summaryEnDocumentId,
    noteToReviewerDocumentId: r.noteToReviewerDocumentId,
    collaborators: (r.collaborators ?? []) as { partnerId: string; responsibilities: string }[],
    proposedTcNoticeAt: r.proposedTcNoticeAt,
    tcLetterDate: r.tcLetterDate,
    submissionId: r.submissionId,
    acceptedAt: r.acceptedAt,
    nextAnnualUpdateDue: r.nextAnnualUpdateDue,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/** Vue d'une préoccupation (contrat `m2SafetyConcernSchema`). */
export function concernView(c: ConcernRecord) {
  return {
    id: c.id,
    rmpId: c.rmpId,
    category: c.category,
    term: c.term,
    meddraPtCode: c.meddraPtCode,
    description: c.description,
    signalId: c.signalId,
  };
}

/** Réaction à la création d'un PGR (engagements du CSO-tRMP, lot M2-19). */
export type RmpCreatedHook = (tctx: TxRequestContext, rmp: RmpRecord) => Promise<void>;

/** Service des PGR. */
export class RmpService {
  private readonly createdHooks: RmpCreatedHook[] = [];

  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
    private readonly deps: { m6?: M6SubmissionPort } = {},
  ) {}

  /** Inscrit une réaction à la création (engagements CSO-tRMP). */
  onCreated(hook: RmpCreatedHook): void {
    this.createdHooks.push(hook);
  }

  async require(id: string): Promise<RmpRecord> {
    const r = await this.store.get('rmp', id);
    if (!r || r.deletedAt) fail('NOT_FOUND', 'rmp_not_found', { id });
    return r;
  }

  private snapshot(r: RmpRecord, concerns: ConcernRecord[]): JsonValue {
    return {
      number: r.number,
      versionLabel: r.versionLabel,
      type: r.type,
      basis: r.basis,
      substanceId: r.substanceId,
      presentationIds: r.presentationIds,
      documents: [
        r.bodyDocumentId,
        r.csaDocumentId,
        r.summaryFrDocumentId,
        r.summaryEnDocumentId,
        r.noteToReviewerDocumentId,
      ],
      concerns: concerns.map((c) => ({ category: c.category, term: c.term })),
    };
  }

  async list(ctx: RequestContext, query: unknown) {
    const q = parseInput(m2RmpListQuerySchema, query);
    await this.p.authz.assert(ctx, 'm2.rmp.read');
    const all = await this.store.find('rmp', {
      ...(q.status ? { status: q.status } : {}),
      ...(q.substanceId ? { substanceId: q.substanceId } : {}),
    });
    return paginate(all.sort((a, b) => (a.number < b.number ? -1 : 1)).map(rmpView), q);
  }

  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm2.rmp.read', { entity: rmpRef(id) });
    const r = await this.require(id);
    const commitments = await this.store.find('commitment', { rmpId: id });
    const deadlines = [
      ...(await this.p.deadlines.listForEntity(rmpRef(id))),
      ...(
        await Promise.all(
          commitments.map((c) => this.p.deadlines.listForEntity(m2Ref('m2_rmp_commitment', c.id))),
        )
      ).flat(),
    ];
    return {
      ...rmpView(r),
      existingAgileRmp: !!r.acceptedAt && r.acceptedAt < M2_AGILE_RMP_EFFECTIVE_DATE,
      concerns: (await this.store.find('concern', { rmpId: id })).map(concernView),
      deadlines,
    };
  }

  /** `POST /rmps` : nouveau PGR ou nouvelle version. */
  async create(ctx: RequestContext, body: unknown) {
    const input = parseInput(m2RmpCreateBodySchema, body);
    const cso = input.type === 'cso_trmp' || input.type === 'joint_cso_trmp';
    if (cso && !input.tcLetterDate && !input.proposedTcNoticeAt) {
      fail('VALIDATION', 'cso_trmp_letter_required', {});
    }
    if (input.type === 'joint_cso_trmp' && input.collaborators.length === 0) {
      fail('VALIDATION', 'joint_plan_collaborators_required', {});
    }
    return write(this.p, ctx, 'm2.rmp.edit', undefined, async (tctx) => {
      let previous: RmpRecord | undefined;
      if (input.previousVersionId) {
        previous = await this.require(input.previousVersionId);
        if (previous.status !== 'accepted' && previous.status !== 'update_required') {
          fail('INVALID_STATE', 'rmp_previous_not_accepted', { id: previous.id });
        }
        if (previous.substanceId !== input.substanceId) {
          fail('VALIDATION', 'rmp_version_substance_mismatch', {});
        }
        const sibling = (await this.store.find('rmp', { previousVersionId: previous.id })).find(
          (r) => r.status !== 'withdrawn',
        );
        if (sibling) fail('CONFLICT', 'rmp_version_exists', { id: sibling.id });
      }
      const now = nowIso(this.p.clock);
      const rec: RmpRecord = {
        id: newId(this.p.clock),
        // Chaque version a son numéro lisible ; la chaîne des versions suit `previousVersionId`.
        number: await this.store.nextNumber(tctx, 'RMP', easternYear(this.p.clock)),
        substanceId: input.substanceId,
        presentationIds: input.presentationIds,
        type: input.type,
        basis: input.basis,
        versionLabel: input.versionLabel,
        previousVersionId: previous?.id ?? null,
        status: 'draft',
        referenceRmpAttachmentId: input.referenceRmpAttachmentId ?? null,
        bodyDocumentId: null,
        csaDocumentId: null,
        summaryFrDocumentId: null,
        summaryEnDocumentId: null,
        noteToReviewerDocumentId: null,
        collaborators: input.collaborators as unknown as JsonValue,
        proposedTcNoticeAt: input.proposedTcNoticeAt ?? null,
        tcLetterDate: input.tcLetterDate ?? null,
        submissionId: null,
        acceptedAt: null,
        nextAnnualUpdateDue: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deletedReason: null,
      };
      await this.store.insert(tctx, 'rmp', rec);
      const saved = rec;
      await audit(this.p, tctx, {
        action: 'create',
        entity: rmpRef(rec.id),
        after: {
          number: saved.number,
          type: rec.type,
          basis: rec.basis,
          versionLabel: rec.versionLabel,
          previousVersionId: rec.previousVersionId,
        },
      });
      // Présentation administrative ou nouvelle version : les préoccupations du PGR antérieur
      // continuent de s'appliquer (REQ-M2-027).
      if (previous) {
        for (const c of await this.store.find('concern', { rmpId: previous.id })) {
          await this.store.insert(tctx, 'concern', {
            ...c,
            id: newId(this.p.clock),
            rmpId: rec.id,
          });
        }
      }
      if (input.proposedTcNoticeAt) {
        await this.p.deadlines.schedule(tctx, {
          rule: 'M2_HC_CSO_PROPOSED_TC_90D',
          entity: rmpRef(rec.id),
          day0: input.proposedTcNoticeAt,
          owner: { role: 'regulatory_affairs' },
        });
      }
      if (cso && input.tcLetterDate) {
        await this.p.deadlines.schedule(tctx, {
          rule: 'M2_HC_CSO_TRMP_90D',
          entity: rmpRef(rec.id),
          day0: input.tcLetterDate,
          owner: { role: 'pv_head' },
        });
      }
      for (const h of this.createdHooks) await h(tctx, saved);
      return rmpView(saved);
    });
  }

  /** `POST /rmps/:id/documents` : document généré depuis le gabarit, lié au PGR. */
  async createDocument(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2RmpDocumentBodySchema, body);
    const r = await this.require(id);
    if (r.status !== 'draft' && r.status !== 'in_review') {
      fail('INVALID_STATE', 'rmp_not_editable', { id, status: r.status });
    }
    const field = DOC_FIELD[input.kind];
    if (r[field]) fail('INVALID_STATE', 'rmp_document_exists', { id, kind: input.kind });
    const code =
      input.kind === 'body'
        ? isCso(r)
          ? 'TPL-M2-CSO-TRMP'
          : fail('VALIDATION', 'rmp_body_is_reference_attachment', { id })
        : input.kind === 'csa'
          ? 'TPL-M2-RMP-CSA'
          : input.kind === 'note_to_reviewer'
            ? 'TPL-M2-RMP-NTR'
            : 'TPL-M2-RMP-SUMMARY';
    if (input.kind === 'csa' && isCso(r)) {
      // Un addenda canadien à un PGR UE n'est pas accepté pour un CSO-tRMP (REQ-M2-030).
      fail('VALIDATION', 'cso_trmp_requires_canadian_data', { id });
    }
    const language: Locale =
      input.kind === 'summary_fr' ? 'fr' : input.kind === 'summary_en' ? 'en' : input.language;
    const concerns = await this.store.find('concern', { rmpId: id });
    const commitments = await this.store.find('commitment', { rmpId: id });
    const { content } = fillTemplate(
      loadTemplate(code, language),
      this.mergeValues(r, concerns, commitments, language),
    );
    return write(this.p, ctx, 'm2.rmp.edit', { entity: rmpRef(id) }, async (tctx) => {
      const doc = await this.p.documents.create(tctx, {
        type: 'report',
        title: `${r.number} ${r.versionLabel} — ${code}${input.kind.startsWith('summary') ? ` (${language})` : ''}`,
        module: 'm2',
        language,
        classificationCode: 'PV-M2-RMP',
        links: [{ entity: rmpRef(id), role: 'subject' }],
        source: { kind: 'generated', tiptapJson: content as unknown as JsonValue },
        signaturePlanOverride: RMP_DOC_SIGNATURE_PLAN,
      });
      const current = await this.require(id);
      await this.store.update(tctx, 'rmp', {
        ...current,
        [field]: doc.id,
        updatedAt: nowIso(this.p.clock),
      });
      await audit(this.p, tctx, {
        action: 'update',
        entity: rmpRef(id),
        before: { [field]: null },
        after: { [field]: doc.id },
        reason: `rmp_document_${input.kind}`,
      });
      return { documentId: doc.id };
    });
  }

  private mergeValues(
    r: RmpRecord,
    concerns: ConcernRecord[],
    commitments: CommitmentRecord[],
    lang: Locale,
  ): Record<string, MergeValue> {
    const fr = lang === 'fr';
    const collab = (r.collaborators ?? []) as { partnerId: string; responsibilities: string }[];
    return {
      'rmp.number': r.number,
      'rmp.version': r.versionLabel,
      'rmp.substance': r.substanceId,
      'rmp.basis': r.basis,
      'rmp.presentations': r.presentationIds.join(', '),
      'rmp.previous_version': r.previousVersionId,
      'rmp.tc_letter_date': r.tcLetterDate,
      'rmp.concerns': concerns.length
        ? {
            table: [
              fr ? ['Catégorie', 'Terme', 'PT MedDRA'] : ['Category', 'Term', 'MedDRA PT'],
              ...concerns.map((c) => [
                c.category,
                c.term,
                c.meddraPtCode ? String(c.meddraPtCode) : '',
              ]),
            ],
          }
        : null,
      'rmp.commitments': commitments.length
        ? {
            table: [
              fr
                ? ['Engagement', 'Description', 'Échéance', 'Statut']
                : ['Commitment', 'Description', 'Due', 'Status'],
              ...commitments.map((c) => [c.kind, c.description, c.dueAt ?? '', c.status]),
            ],
          }
        : null,
      'rmp.collaborators': collab.length
        ? {
            table: [
              fr ? ['Partenaire', 'Responsabilités'] : ['Partner', 'Responsibilities'],
              ...collab.map((c) => [c.partnerId, c.responsibilities]),
            ],
          }
        : null,
      'rmp.canadian_context': null,
      'rmp.differences': null,
      'rmp.changes': null,
      'rmp.mitigation': null,
      'rmp.effectiveness': null,
    };
  }

  /** Défi de signature `approved` (instantané du PGR et de ses préoccupations). */
  async signChallenge(ctx: RequestContext, id: UUID): Promise<SignatureChallenge> {
    await this.p.authz.assert(ctx, 'm2.rmp.approve', { entity: rmpRef(id) });
    const r = await this.require(id);
    const concerns = await this.store.find('concern', { rmpId: id });
    return this.p.esign.createChallenge(ctx, {
      target: { kind: 'entity_snapshot', entity: rmpRef(id), snapshot: this.snapshot(r, concerns) },
      meaning: 'approved',
    });
  }

  private async signed(tctx: TxRequestContext, r: RmpRecord, esign: EsignProof) {
    const sig = await this.p.esign.sign(tctx, esign);
    const concerns = await this.store.find('concern', { rmpId: r.id });
    if (
      sig.meaning !== 'approved' ||
      sig.signedHash !== signedTargetHash(rmpRef(r.id), this.snapshot(r, concerns))
    ) {
      throw new BiovigilError('HASH_MISMATCH', 'm2.errors.rmp_changed', { id: r.id });
    }
    return sig;
  }

  private async meet(tctx: TxRequestContext, id: string, rule: string, ref: string) {
    for (const d of await this.p.deadlines.listForEntity(rmpRef(id))) {
      if (d.rule === rule && (d.status === 'open' || d.status === 'missed') && !d.metAt) {
        await this.p.deadlines.markMet(tctx, d.id, { kind: evidenceKind(rule), ref });
      }
    }
  }

  /** Documents à transmettre : versions courantes des documents du PGR (signés). */
  private async submissionVersions(ctx: RequestContext, r: RmpRecord): Promise<UUID[]> {
    const ids = [
      r.bodyDocumentId,
      r.csaDocumentId,
      r.summaryFrDocumentId,
      r.summaryEnDocumentId,
      r.noteToReviewerDocumentId,
    ].filter((x): x is string => !!x);
    if (isCso(r) ? !r.bodyDocumentId : !r.csaDocumentId && !r.referenceRmpAttachmentId) {
      fail('INVALID_STATE', 'rmp_documents_missing', { id: r.id });
    }
    if (!r.summaryFrDocumentId || !r.summaryEnDocumentId || !r.noteToReviewerDocumentId) {
      fail('INVALID_STATE', 'rmp_documents_missing', { id: r.id });
    }
    const versions: UUID[] = [];
    for (const docId of ids) {
      const v = (await this.p.documents.get(ctx, docId as UUID)).currentVersion;
      if (v.status !== 'signed' && v.status !== 'approved') {
        fail('INVALID_STATE', 'rmp_document_not_signed', { id: r.id, documentId: docId });
      }
      versions.push(v.id);
    }
    return versions;
  }

  /** `POST /rmps/:id/transition` (§3.8). */
  async transition(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2RmpTransitionBodySchema, body);
    const r = await this.require(id);
    if (!(RMP_TRANSITIONS[r.status] ?? []).includes(input.to)) {
      fail('INVALID_STATE', 'rmp_transition_not_allowed', { from: r.status, to: input.to });
    }
    const needsReason = ['draft', 'clarification_requested', 'update_required', 'withdrawn'];
    if (needsReason.includes(input.to) && !input.reason) {
      throw new BiovigilError('REASON_REQUIRED', 'm2.errors.rmp_transition_reason_required');
    }
    const permission =
      input.to === 'approved_internal'
        ? 'm2.rmp.approve'
        : input.to === 'submitted'
          ? 'm2.submission.transmit'
          : 'm2.rmp.edit';
    let submissionId: UUID | undefined;
    if (input.to === 'submitted') {
      await this.p.authz.assert(ctx, permission, { entity: rmpRef(id) });
      const versions = await this.submissionVersions(ctx, r);
      if (!this.deps.m6) fail('INVALID_STATE', 'm6_not_connected', { id });
      const dl = (await this.p.deadlines.listForEntity(rmpRef(id))).find(
        (d) => d.rule === 'M2_HC_CSO_TRMP_90D' && d.status === 'open',
      );
      const out = await this.deps.m6.request({
        sourceModule: 'm2',
        sourceRef: `m2:rmp:${r.id}`,
        sourceEntity: rmpRef(id),
        authority: 'HC_MHPD',
        documentVersionIds: versions,
        ...(dl ? { deadlineId: dl.id } : {}),
      });
      submissionId = out.submissionId;
    }
    return write(this.p, ctx, permission, { entity: rmpRef(id) }, async (tctx) => {
      const current = await this.require(id);
      const now = nowIso(this.p.clock);
      let signatureId: string | undefined;
      if (input.to === 'approved_internal') {
        if (!input.esign) fail('VALIDATION', 'esign_required', { id });
        signatureId = (await this.signed(tctx, current, input.esign)).id;
      }
      const next: RmpRecord = {
        ...current,
        status: input.to,
        ...(submissionId ? { submissionId } : {}),
        updatedAt: now,
      };
      if (input.to === 'accepted') {
        next.acceptedAt = easternDate(now);
        if (isCso(current)) {
          // Révision annuelle du CSO-tRMP (12 mois depuis l'acceptation).
          const d = await this.p.deadlines.schedule(tctx, {
            rule: 'M2_HC_CSO_TRMP_ANNUAL',
            entity: rmpRef(id),
            day0: next.acceptedAt,
            owner: { role: 'pv_head' },
          });
          next.nextAnnualUpdateDue = easternDate(d.dueAt);
        }
      }
      await this.store.update(tctx, 'rmp', next);
      await audit(this.p, tctx, {
        action: signatureId ? 'sign' : input.to === 'submitted' ? 'submit' : 'status_change',
        entity: rmpRef(id),
        before: { status: current.status },
        after: {
          status: next.status,
          ...(signatureId ? { signatureId } : {}),
          ...(submissionId ? { submissionId } : {}),
        },
        reason: input.reason ?? `rmp_${input.to}`,
      });
      if (input.to === 'submitted') {
        await this.meet(tctx, id, 'M2_HC_CSO_TRMP_90D', `m2_risk_management_plan:${id}:submitted`);
        await this.meet(
          tctx,
          id,
          'M2_HC_RMP_UPDATE_ON_CHANGE',
          `m2_risk_management_plan:${id}:submitted`,
        );
        if (current.previousVersionId) {
          await this.meet(
            tctx,
            current.previousVersionId,
            'M2_HC_RMP_UPDATE_ON_CHANGE',
            `m2_risk_management_plan:${id}:submitted`,
          );
          await this.meet(
            tctx,
            current.previousVersionId,
            'M2_HC_CSO_TRMP_ANNUAL',
            `m2_risk_management_plan:${id}:submitted`,
          );
        }
        await publish(this.p, tctx, safetyRmpSubmitted, {
          rmpId: id,
          versionLabel: current.versionLabel,
          ...(submissionId ? { submissionId } : {}),
        });
      }
      if (input.to === 'clarification_requested') {
        // Échéance de la lettre inconnue ici : 15 j (borne prudente de 15 à 30 j, REQ-M2-027).
        const day0 = easternDate(now);
        await this.p.deadlines.schedule(tctx, {
          rule: 'M2_HC_RMP_CLARIFICATION',
          entity: rmpRef(id),
          day0,
          day0At: now,
          dueAt: endOfEasternDay(addDays(day0, M2_RMP_CLARIFICATION_FALLBACK_DAYS)),
          owner: { role: 'regulatory_affairs' },
        });
      }
      if (current.status === 'clarification_requested' && input.to === 'under_hc_review') {
        await this.meet(
          tctx,
          id,
          'M2_HC_RMP_CLARIFICATION',
          `m2_risk_management_plan:${id}:clarified`,
        );
      }
      if (input.to === 'update_required') {
        await this.p.deadlines.schedule(tctx, {
          rule: 'M2_HC_RMP_UPDATE_ON_CHANGE',
          entity: rmpRef(id),
          day0: easternDate(now),
          day0At: now,
          owner: { role: 'pv_head' },
        });
      }
      if (input.to === 'accepted') {
        if (current.previousVersionId) {
          const prev = await this.require(current.previousVersionId);
          await this.store.update(tctx, 'rmp', { ...prev, status: 'superseded', updatedAt: now });
          await audit(this.p, tctx, {
            action: 'status_change',
            entity: rmpRef(prev.id),
            before: { status: prev.status },
            after: { status: 'superseded', supersededBy: id },
            reason: 'rmp_new_version_accepted',
          });
        }
        await publish(this.p, tctx, safetyRmpAccepted, {
          rmpId: id,
          versionLabel: current.versionLabel,
          ...(next.submissionId ? { submissionId: next.submissionId as UUID } : {}),
        });
      }
      return rmpView(next);
    });
  }

  async listConcerns(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm2.rmp.read', { entity: rmpRef(id) });
    await this.require(id);
    return paginate((await this.store.find('concern', { rmpId: id })).map(concernView), {});
  }

  /** `POST /rmps/:id/concerns` (lien facultatif vers un signal existant). */
  async addConcern(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2SafetyConcernBodySchema, body);
    return write(this.p, ctx, 'm2.rmp.edit', { entity: rmpRef(id) }, async (tctx) => {
      const r = await this.require(id);
      if (r.status !== 'draft' && r.status !== 'in_review') {
        fail('INVALID_STATE', 'rmp_not_editable', { id, status: r.status });
      }
      if (input.signalId) {
        const s = await this.store.get('signal', input.signalId);
        if (!s || s.deletedAt) fail('NOT_FOUND', 'signal_not_found', { id: input.signalId });
      }
      const rec: ConcernRecord = {
        id: newId(this.p.clock),
        rmpId: id,
        category: input.category,
        term: input.term,
        meddraPtCode: input.meddraPtCode ?? null,
        description: input.description ?? null,
        signalId: input.signalId ?? null,
        deletedAt: null,
        deletedReason: null,
      };
      await this.store.insert(tctx, 'concern', rec);
      await audit(this.p, tctx, {
        action: 'create',
        entity: rmpRef(id),
        after: {
          concernId: rec.id,
          category: rec.category,
          term: rec.term,
          signalId: rec.signalId,
        },
      });
      return concernView(rec);
    });
  }
}
