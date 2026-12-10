/**
 * Registre et cycle des signaux (lot M2-11 ; M2 §3.3, §3.8 ; REQ-M2-014 à 019) :
 *
 * - création (`BIO-SIG-AAAA-NNNN`, terme MedDRA, références de source) et échéance
 *   `M2_SIGNAL_VALIDATION` : 30 j, **7 j si enjeu émergent** (variante appliquée par le plafond
 *   `notAfter` : la valeur la plus prudente de la catégorie) ;
 * - validation par un PSQ : justification obligatoire, **datée et signée** (`reviewed`, instantané
 *   du signal calculé côté serveur), priorité (grille GVP IX → score ; modifiable avec
 *   justification) ; validé : échéance `M2_SIGNAL_ASSESSMENT` (30 j, valeur prudente pour toutes
 *   les priorités : 60 et 90 j non représentables, demande `2026-11-28-m2-variantes-echeance`) ;
 * - évaluation (rapport `TPL-M2-SIG-ASSESS` signé, conclusion) ; décision du pv_head signée
 *   (`approved`) avec actions, dont **l'information du concédant obligatoire** pour un produit sous
 *   licence croisée (REQ-M2-019) ; clôture quand aucune action n'est ouverte ; réouverture sur
 *   information nouvelle importante.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type EsignProof,
  type JsonValue,
  type RequestContext,
  type SignatureChallenge,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  M2_SIGNAL_VALIDATION_DAYS,
  m2SignalActionBodySchema,
  m2SignalActionPatchBodySchema,
  m2SignalAssessBodySchema,
  m2SignalCloseBodySchema,
  m2SignalCreateBodySchema,
  m2SignalDecideBodySchema,
  m2SignalListQuerySchema,
  m2SignalReopenBodySchema,
  m2SignalValidateBodySchema,
  safetySignalAssessed,
  safetySignalClosed,
  safetySignalDecided,
  safetySignalDetected,
  safetySignalNotValidated,
  safetySignalReopened,
  safetySignalValidated,
} from '@biovigil/contracts/m2';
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
import type { SignalActionRecord, SignalRecord } from '../store/model.js';
import type { M2Store } from '../store/store.js';

const sigRef = (id: string) => m2Ref('m2_signal', id);
const DAY_MS = 86_400_000;

/** Seuils du score de priorisation (grille GVP IX ; interne, à confirmer par SOP Biomed). */
export const M2_PRIORITY_THRESHOLDS = { high: 10, medium: 5 } as const;

/** Priorité déduite du score de la grille. */
export function priorityFromScore(score: number): 'high' | 'medium' | 'low' {
  if (score >= M2_PRIORITY_THRESHOLDS.high) return 'high';
  if (score >= M2_PRIORITY_THRESHOLDS.medium) return 'medium';
  return 'low';
}

/** Licence croisée d'un produit (REQ-M2-019) ; inconnue : vrai (valeur prudente). */
export interface LicensingPort {
  isCrossLicensed(input: { substanceId: string; presentationIds: string[] }): Promise<boolean>;
}

/** Valeur prudente : toute décision exige l'information du concédant. */
export const PRUDENT_LICENSING: LicensingPort = { isCrossLicensed: async () => true };

/**
 * Document M0 d'une version (lecture contrôlée par le dépôt documentaire de M0). L'évaluation
 * reçoit la **version** du rapport `TPL-M2-SIG-ASSESS` (`assessmentDocumentVersionId`, M2 §7) ;
 * le signal range le **document** (`assessmentDocumentId` → `documents(id)`, M2 §5).
 */
export interface DocumentVersionPort {
  /** Document de la version ; `undefined` si la version est inconnue ou illisible. */
  documentOf(ctx: RequestContext, versionId: UUID): Promise<UUID | undefined>;
}

/** Port absent : aucune version n'est résolue (évaluation refusée, jamais d'identifiant deviné). */
const NO_DOCUMENT_VERSIONS: DocumentVersionPort = { documentOf: async () => undefined };

/** Vue d'une action (contrat `m2SignalActionSchema`). */
export function actionView(a: SignalActionRecord) {
  return {
    id: a.id,
    signalId: a.signalId,
    type: a.type,
    description: a.description,
    ownerId: a.ownerId,
    dueAt: a.dueAt,
    status: a.status,
    completedAt: a.completedAt,
    linkedEntityRef: (a.linkedEntityRef ?? null) as never,
  };
}

/** Vue d'un signal (contrat `m2SignalSchema`). */
export function signalView(s: SignalRecord, actions: SignalActionRecord[]) {
  return {
    id: s.id,
    number: s.number,
    substanceId: s.substanceId,
    presentationIds: s.presentationIds,
    title: s.title,
    meddraPtCode: s.meddraPtCode,
    meddraVersion: s.meddraVersion,
    sourceType: s.sourceType,
    sourceRefs: s.sourceRefs as never,
    detectedAt: s.detectedAt,
    status: s.status,
    validationRationale: s.validationRationale,
    validatedAt: s.validatedAt,
    validationSignatureId: s.validationSignatureId,
    priority: s.priority,
    priorityScore: s.priorityScore,
    emergingIssue: s.emergingIssue,
    assessmentDocumentId: s.assessmentDocumentId,
    conclusion: s.conclusion,
    decisionRationale: s.decisionRationale,
    decidedAt: s.decidedAt,
    decisionSignatureId: s.decisionSignatureId,
    closedAt: s.closedAt,
    reopenCount: s.reopenCount,
    licensorInformedAt: s.licensorInformedAt,
    nextReviewAt: s.nextReviewAt,
    actions: actions.map(actionView),
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

/** Service des signaux. */
export class SignalService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
    private readonly licensing: LicensingPort = PRUDENT_LICENSING,
    private readonly documentVersions: DocumentVersionPort = NO_DOCUMENT_VERSIONS,
  ) {}

  private async require(id: string): Promise<SignalRecord> {
    const s = await this.store.get('signal', id);
    if (!s || s.deletedAt) fail('NOT_FOUND', 'signal_not_found', { id });
    return s;
  }

  private actions(id: string) {
    return this.store.find('signalAction', { signalId: id });
  }

  private async view(s: SignalRecord) {
    return signalView(s, await this.actions(s.id));
  }

  /** Instantané signé d'un signal (calculé côté serveur). */
  private snapshot(s: SignalRecord): JsonValue {
    return {
      number: s.number,
      substanceId: s.substanceId,
      title: s.title,
      meddraPtCode: s.meddraPtCode,
      meddraVersion: s.meddraVersion,
      sourceType: s.sourceType,
      sourceRefs: s.sourceRefs as JsonValue[],
      status: s.status,
      conclusion: s.conclusion,
      reopenCount: s.reopenCount,
    };
  }

  async list(ctx: RequestContext, query: unknown) {
    const q = parseInput(m2SignalListQuerySchema, query);
    await this.p.authz.assert(ctx, 'm2.signal.read');
    const all = await this.store.find('signal', {
      ...(q.status ? { status: q.status } : {}),
      ...(q.substanceId ? { substanceId: q.substanceId } : {}),
      ...(q.priority ? { priority: q.priority } : {}),
    });
    const sorted = all.sort((a, b) => (a.number < b.number ? -1 : 1));
    return paginate(await Promise.all(sorted.map((s) => this.view(s))), q);
  }

  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm2.signal.read', { entity: sigRef(id) });
    const s = await this.require(id);
    return { ...(await this.view(s)), deadlines: await this.p.deadlines.listForEntity(sigRef(id)) };
  }

  /** Crée un signal (dans une transaction existante : consommateurs d'événements, détection). */
  async createInTx(
    tctx: TxRequestContext,
    input: Omit<ReturnType<typeof m2SignalCreateBodySchema.parse>, 'meddraPtCode'> & {
      /** Absent pour un candidat sans terme codé (littérature, plainte qualité). */
      meddraPtCode: number | null;
    },
  ): Promise<SignalRecord> {
    const id = newId(this.p.clock);
    const now = nowIso(this.p.clock);
    const rec: SignalRecord = {
      id,
      number: await this.store.nextNumber(tctx, 'SIG', easternYear(this.p.clock)),
      substanceId: input.substanceId,
      presentationIds: input.presentationIds,
      title: input.title,
      meddraPtCode: input.meddraPtCode,
      meddraPtName: null,
      meddraVersion: input.meddraVersion ?? null,
      sourceType: input.sourceType,
      sourceRefs: input.sourceRefs as unknown as JsonValue,
      detectedAt: now,
      detectedById: tctx.actor.kind === 'user' ? tctx.actor.id : null,
      status: 'detected',
      validationRationale: null,
      validatedAt: null,
      validationSignatureId: null,
      priority: null,
      priorityScore: null,
      priorityCriteria: null,
      emergingIssue: input.emergingIssue,
      assessmentDocumentId: null,
      conclusion: null,
      decisionRationale: null,
      decidedAt: null,
      decisionSignatureId: null,
      closedAt: null,
      reopenCount: 0,
      licensorInformedAt: null,
      nextReviewAt: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedReason: null,
    };
    await this.store.insert(tctx, 'signal', rec);
    const day0 = easternDate(now);
    await this.p.deadlines.schedule(tctx, {
      rule: 'M2_SIGNAL_VALIDATION',
      entity: sigRef(id),
      day0,
      day0At: now,
      owner: { role: 'medical_reviewer' },
      // Enjeu émergent : 7 j (valeur la plus prudente de la catégorie, par le plafond).
      ...(input.emergingIssue
        ? {
            notAfter: endOfEasternDay(
              new Date(
                Date.parse(`${day0}T12:00:00Z`) + M2_SIGNAL_VALIDATION_DAYS.emergingIssue * DAY_MS,
              )
                .toISOString()
                .slice(0, 10),
            ),
          }
        : {}),
    });
    await audit(this.p, tctx, { action: 'create', entity: sigRef(id), after: this.snapshot(rec) });
    await publish(this.p, tctx, safetySignalDetected, {
      signalId: id as UUID,
      substanceId: rec.substanceId as UUID,
      sourceType: rec.sourceType,
      sourceRefs: input.sourceRefs,
    });
    return rec;
  }

  /** `POST /signals`. */
  async create(ctx: RequestContext, body: unknown) {
    const input = parseInput(m2SignalCreateBodySchema, body);
    return write(this.p, ctx, 'm2.signal.create', undefined, async (tctx) =>
      this.view(await this.createInTx(tctx, input)),
    );
  }

  /** Défi de signature : `reviewed` (validation, PSQ) ou `approved` (décision, pv_head). */
  async signChallenge(
    ctx: RequestContext,
    id: UUID,
    meaning: 'reviewed' | 'approved',
  ): Promise<SignatureChallenge> {
    await this.p.authz.assert(
      ctx,
      meaning === 'reviewed' ? 'm2.signal.validate' : 'm2.signal.decide',
      { entity: sigRef(id) },
    );
    const s = await this.require(id);
    return this.p.esign.createChallenge(ctx, {
      target: { kind: 'entity_snapshot', entity: sigRef(id), snapshot: this.snapshot(s) },
      meaning,
    });
  }

  private async signed(
    tctx: TxRequestContext,
    s: SignalRecord,
    esign: EsignProof,
    meaning: string,
  ) {
    const sig = await this.p.esign.sign(tctx, esign);
    if (
      sig.meaning !== meaning ||
      sig.signedHash !== signedTargetHash(sigRef(s.id), this.snapshot(s))
    ) {
      throw new BiovigilError('HASH_MISMATCH', 'm2.errors.signal_changed', { id: s.id });
    }
    return sig;
  }

  private async meet(tctx: TxRequestContext, id: string, rule: string, ref: string) {
    for (const d of await this.p.deadlines.listForEntity(sigRef(id))) {
      if (d.rule === rule && (d.status === 'open' || d.status === 'missed')) {
        await this.p.deadlines.markMet(tctx, d.id, {
          kind: rule === 'M2_SIGNAL_ASSESSMENT' ? 'document_signed' : 'entity_state',
          ref,
        });
      }
    }
  }

  /** Validation par un PSQ (justification obligatoire, signature `reviewed`). */
  async validate(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2SignalValidateBodySchema, body);
    return write(this.p, ctx, 'm2.signal.validate', { entity: sigRef(id) }, async (tctx) => {
      const s = await this.require(id);
      if (s.status !== 'detected' && s.status !== 'in_validation') {
        fail('INVALID_STATE', 'signal_not_in_validation', { id, status: s.status });
      }
      const sig = await this.signed(tctx, s, input.esign, 'reviewed');
      const now = nowIso(this.p.clock);
      const score = input.priorityCriteria
        ? Object.values(input.priorityCriteria).reduce((a, b) => a + b, 0)
        : null;
      const next: SignalRecord = {
        ...s,
        status: input.validated ? 'validated' : 'not_validated',
        validationRationale: input.rationale,
        validatedAt: now,
        validationSignatureId: sig.id,
        priority: input.validated ? (input.priority ?? null) : null,
        priorityScore: score,
        priorityCriteria: (input.priorityCriteria ?? null) as JsonValue,
        updatedAt: now,
      };
      await this.store.update(tctx, 'signal', next);
      await audit(this.p, tctx, {
        action: 'sign',
        entity: sigRef(id),
        before: { status: s.status },
        after: {
          status: next.status,
          priority: next.priority,
          priorityScore: score,
          signatureId: sig.id,
        },
        reason: input.rationale,
        metadata: {
          meaning: 'reviewed',
          // Priorité modifiée par rapport au score de la grille : justification = motif.
          ...(score !== null && next.priority && next.priority !== priorityFromScore(score)
            ? { priorityOverride: true }
            : {}),
        },
      });
      await this.meet(tctx, id, 'M2_SIGNAL_VALIDATION', `m2_signal:${id}:${next.status}`);
      if (input.validated) {
        await this.p.deadlines.schedule(tctx, {
          rule: 'M2_SIGNAL_ASSESSMENT',
          entity: sigRef(id),
          day0: easternDate(now),
          day0At: now,
          owner: { role: 'medical_reviewer' },
        });
        await publish(this.p, tctx, safetySignalValidated, {
          signalId: id,
          ...(next.priority ? { priority: next.priority } : {}),
          rationale: { code: 'psq_validation' },
        });
      } else {
        await publish(this.p, tctx, safetySignalNotValidated, {
          signalId: id,
          rationale: { code: 'psq_validation' },
        });
      }
      return this.view(next);
    });
  }

  /** Évaluation (rapport signé, conclusion) par un PSQ. */
  async assess(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2SignalAssessBodySchema, body);
    return write(this.p, ctx, 'm2.signal.validate', { entity: sigRef(id) }, async (tctx) => {
      const s = await this.require(id);
      if (s.status !== 'validated' && s.status !== 'in_assessment') {
        fail('INVALID_STATE', 'signal_not_in_assessment', { id, status: s.status });
      }
      // La colonne référence le document (`documents(id)`) : la version reçue est résolue en
      // son document ; la version elle-même est gardée dans l'audit et la preuve d'échéance.
      const documentId = await this.documentVersions.documentOf(
        ctx,
        input.assessmentDocumentVersionId as UUID,
      );
      if (!documentId) {
        fail('VALIDATION', 'assessment_document_version_not_found', {
          versionId: input.assessmentDocumentVersionId,
        });
      }
      const now = nowIso(this.p.clock);
      const next: SignalRecord = {
        ...s,
        status: 'assessed',
        conclusion: input.conclusion,
        assessmentDocumentId: documentId,
        updatedAt: now,
      };
      await this.store.update(tctx, 'signal', next);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: sigRef(id),
        before: { status: s.status },
        after: { status: 'assessed', conclusion: input.conclusion },
        reason: 'assessment_signed',
        metadata: {
          assessmentDocumentId: documentId,
          assessmentDocumentVersionId: input.assessmentDocumentVersionId,
        },
      });
      await this.meet(
        tctx,
        id,
        'M2_SIGNAL_ASSESSMENT',
        `document_version:${input.assessmentDocumentVersionId}`,
      );
      await publish(this.p, tctx, safetySignalAssessed, {
        signalId: id,
        occurredAt: now,
        actorId: ctx.actor.id,
      } as never);
      return this.view(next);
    });
  }

  /** Décision signée du pv_head (actions ; information du concédant si licence croisée). */
  async decide(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2SignalDecideBodySchema, body);
    return write(this.p, ctx, 'm2.signal.decide', { entity: sigRef(id) }, async (tctx) => {
      const s = await this.require(id);
      if (s.status !== 'assessed')
        fail('INVALID_STATE', 'signal_not_assessed', { id, status: s.status });
      const cross = await this.licensing.isCrossLicensed({
        substanceId: s.substanceId,
        presentationIds: s.presentationIds,
      });
      if (cross && !input.actions.some((a) => a.type === 'licensor_communication')) {
        fail('VALIDATION', 'licensor_communication_required', { id });
      }
      const sig = await this.signed(tctx, s, input.esign, 'approved');
      const now = nowIso(this.p.clock);
      for (const a of input.actions) await this.insertAction(tctx, id, a);
      const next: SignalRecord = {
        ...s,
        status: input.actions.length ? 'action_in_progress' : 'closed',
        conclusion: input.conclusion,
        decisionRationale: input.decisionRationale,
        decidedAt: now,
        decisionSignatureId: sig.id,
        ...(input.actions.length ? {} : { closedAt: now }),
        updatedAt: now,
      };
      await this.store.update(tctx, 'signal', next);
      await audit(this.p, tctx, {
        action: 'sign',
        entity: sigRef(id),
        before: { status: s.status },
        after: { status: next.status, conclusion: next.conclusion, signatureId: sig.id },
        reason: input.decisionRationale,
        metadata: { meaning: 'approved', actions: input.actions.length },
      });
      await publish(this.p, tctx, safetySignalDecided, {
        signalId: id,
        conclusion: input.conclusion,
        actions: input.actions.map((a) => ({
          type: a.type,
          ...(a.dueAt ? { dueAt: a.dueAt } : {}),
        })),
      } as never);
      return this.view(next);
    });
  }

  private async insertAction(
    tctx: TxRequestContext,
    signalId: string,
    a: ReturnType<typeof m2SignalActionBodySchema.parse>,
  ): Promise<SignalActionRecord> {
    const now = nowIso(this.p.clock);
    const rec: SignalActionRecord = {
      id: newId(this.p.clock),
      signalId,
      type: a.type,
      description: a.description,
      ownerId: a.ownerId,
      dueAt: a.dueAt ?? null,
      status: 'planned',
      completedAt: null,
      linkedEntityRef: (a.linkedEntityRef ?? null) as JsonValue,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedReason: null,
    };
    await this.store.insert(tctx, 'signalAction', rec);
    await audit(this.p, tctx, {
      action: 'create',
      entity: m2Ref('m2_signal', signalId),
      after: { actionId: rec.id, type: rec.type },
    });
    return rec;
  }

  /** `POST /signals/:id/actions`. */
  async addAction(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2SignalActionBodySchema, body);
    return write(this.p, ctx, 'm2.signal.action_manage', { entity: sigRef(id) }, async (tctx) => {
      const s = await this.require(id);
      if (s.status === 'closed' || s.status === 'not_validated') {
        fail('INVALID_STATE', 'signal_closed', { id });
      }
      return actionView(await this.insertAction(tctx, id, input));
    });
  }

  /** `PATCH /signals/:id/actions/:actionId` (motif pour une annulation). */
  async patchAction(ctx: RequestContext, id: UUID, actionId: UUID, body: unknown) {
    const input = parseInput(m2SignalActionPatchBodySchema, body);
    return write(this.p, ctx, 'm2.signal.action_manage', { entity: sigRef(id) }, async (tctx) => {
      const a = await this.store.get('signalAction', actionId);
      if (!a || a.signalId !== id) fail('NOT_FOUND', 'signal_action_not_found', { actionId });
      if (input.status === 'cancelled' && !input.reason) {
        throw new BiovigilError('REASON_REQUIRED', 'm2.errors.action_cancel_reason_required');
      }
      const now = nowIso(this.p.clock);
      const next: SignalActionRecord = {
        ...a,
        ...(input.description ? { description: input.description } : {}),
        ...(input.ownerId ? { ownerId: input.ownerId } : {}),
        ...(input.dueAt ? { dueAt: input.dueAt } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.status === 'completed' ? { completedAt: now } : {}),
        updatedAt: now,
      };
      await this.store.update(tctx, 'signalAction', next);
      await audit(this.p, tctx, {
        action: 'update',
        entity: sigRef(id),
        before: { actionId, status: a.status },
        after: { actionId, status: next.status },
        reason: input.reason ?? 'action_updated',
      });
      if (next.type === 'licensor_communication' && next.status === 'completed') {
        const s = await this.require(id);
        await this.store.update(tctx, 'signal', { ...s, licensorInformedAt: now, updatedAt: now });
      }
      return actionView(next);
    });
  }

  /** Clôture (pv_head) quand aucune action n'est planifiée ou en cours. */
  async close(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2SignalCloseBodySchema, body);
    return write(this.p, ctx, 'm2.signal.decide', { entity: sigRef(id) }, async (tctx) => {
      const s = await this.require(id);
      if (s.status !== 'action_in_progress') fail('INVALID_STATE', 'signal_not_closable', { id });
      const open = (await this.actions(id)).filter(
        (a) => a.status === 'planned' || a.status === 'in_progress',
      );
      if (open.length) fail('INVALID_STATE', 'signal_actions_open', { id, open: open.length });
      const now = nowIso(this.p.clock);
      const next: SignalRecord = { ...s, status: 'closed', closedAt: now, updatedAt: now };
      await this.store.update(tctx, 'signal', next);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: sigRef(id),
        before: { status: s.status },
        after: { status: 'closed' },
        reason: input.rationale,
      });
      await publish(this.p, tctx, safetySignalClosed, {
        signalId: id,
        ...(s.conclusion ? { conclusion: s.conclusion } : {}),
      } as never);
      return this.view(next);
    });
  }

  /** Réouverture (information nouvelle importante) : retour en évaluation. */
  async reopen(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2SignalReopenBodySchema, body);
    return write(this.p, ctx, 'm2.signal.validate', { entity: sigRef(id) }, async (tctx) => {
      const s = await this.require(id);
      if (s.status !== 'closed') fail('INVALID_STATE', 'signal_not_closed', { id });
      const now = nowIso(this.p.clock);
      const next: SignalRecord = {
        ...s,
        status: 'in_assessment',
        closedAt: null,
        reopenCount: s.reopenCount + 1,
        updatedAt: now,
      };
      await this.store.update(tctx, 'signal', next);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: sigRef(id),
        before: { status: 'closed' },
        after: { status: 'in_assessment', reopenCount: next.reopenCount },
        reason: input.reason,
        metadata: {
          newInformation: `${input.newInformationRef.module}:${input.newInformationRef.entityType}:${input.newInformationRef.entityId}`,
        },
      });
      await this.p.deadlines.schedule(tctx, {
        rule: 'M2_SIGNAL_ASSESSMENT',
        entity: sigRef(id),
        day0: easternDate(now),
        day0At: now,
        owner: { role: 'medical_reviewer' },
      });
      await publish(this.p, tctx, safetySignalReopened, {
        signalId: id,
        reason: { code: 'new_information' },
      } as never);
      return this.view(next);
    });
  }
}
