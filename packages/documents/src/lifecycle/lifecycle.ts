/**
 * Cycle de vie des versions et plans de signatures (lot M0-24 ; M0 §3.1 P2-P3, §3.2).
 *
 * - `submitForReview` : aucune suggestion non résolue, champs fusionnés résolus et **figés**
 *   (`merge_snapshot`), contenu figé (`frozen_content`), hachage SHA-256 canonique, plan de
 *   signatures complet ; une échéance `CORE_SIGNATURE_STEP` par étape (interface `deadlines`).
 * - `assertCanSign` : contrôle appelé par `EsignService.createChallenge` (M0-25) : étape attendue,
 *   signataire assigné (utilisateur, rôle en base, désignation), ordre des significations,
 *   séparation des tâches (politiques `sod.*` de l'autorisation).
 * - `onSignatureApplied` : appelé par `EsignService.sign` **dans sa transaction** ; hachage
 *   inchangé (`HASH_MISMATCH` sinon) ; à la dernière étape, passage à `approved` puis rendu PDF/A
 *   et passage à `signed` après validation (M0-27, crochet `onApproved`).
 * - `reject` (réviseur, approbateur ou retrait par l'auteur) : retour à `draft`, signatures
 *   invalidées avec motif (REQ-M0-030).
 * - `completeSigning` (système, M0-27) : `approved → signed`, verrou (`locked_at`), version en
 *   vigueur, version précédente `superseded`.
 * - `markSubmitted` (M6, compte de service + signature `submitted`), `retire` (`obsolete`,
 *   signature `approved` de l'AQ, motif).
 *
 * Toute écriture est auditée dans sa transaction et publiée par l'outbox. Une version signée est
 * immuable en base (déclencheur de la migration `m0_24_signed_version_immutable`).
 *
 * @packageDocumentation
 */
import type { Prisma } from '@prisma/client';
import {
  BiovigilError,
  type DeadlineService,
  type EntityRef,
  type JsonValue,
  type RegulatoryRole,
  type RequestContext,
  type SignatureMeaning,
  type SignatureView,
  type TxRequestContext,
  type UUID,
  type VersionView,
} from '@biovigil/contracts';
import { collectMergeFieldKeys } from '../merge/keys.js';
import type { MergeFieldRegistry } from '../merge/registry.js';
import type { MergeSnapshot } from '../render/docx/merge-values.js';
import {
  countSuggestions,
  parseTiptapContent,
  prismaCitedPassageLookup,
  verifyCitationPassages,
} from '../repository/content.js';
import {
  DOCUMENT_VERSION_ENTITY_TYPE,
  SIGNATURE_STEP_ENTITY_TYPE,
} from '../repository/entity-types.js';
import { MEANING_RANK, decodeAssigneeRole, planProblems } from '../repository/policies.js';
import {
  documentAttributes,
  prismaTx,
  versionInclude,
  type DocumentRepository,
  type DocumentRow,
  type Tx,
  type VersionRow,
} from '../repository/repository.js';
import { signatureView } from '../repository/signature-records.js';
import { CORE_SIGNATURE_STEP, easternDate, versionHash } from './rules.js';
import { assertTransition } from './state-machine.js';

/** Permission exigée pour signer selon la signification (M0 §4.2). */
export const SIGNING_PERMISSION: Readonly<Record<SignatureMeaning, string>> = {
  authored: 'core.document.edit',
  reviewed: 'core.document.review',
  acknowledged: 'core.document.read',
  witnessed: 'core.document.review',
  approved: 'core.document.approve',
  submitted: 'core.document.export',
};

/** Rôle RBAC exigé du signataire de la signature `approved` d'un retrait. */
export const RETIRE_APPROVER_ROLE = 'qa';

/** Désignations réglementaires actives d'un utilisateur (`PrismaDesignationResolver`). */
export interface DesignationLookup {
  designationsOf(userId: string, at: Date): Promise<Set<RegulatoryRole>>;
}

/** Dépendances du cycle de vie. */
export interface DocumentLifecycleDeps {
  repository: DocumentRepository;
  /** Service d'échéances (M0-45) : `CORE_SIGNATURE_STEP` ; sans lui, aucune échéance planifiée. */
  deadlines?: DeadlineService;
  /** Champs fusionnés (M0-30) ; sans registre, un document avec des champs ne peut être soumis. */
  merge?: MergeFieldRegistry;
  /** Désignations réglementaires exigées par certaines étapes. */
  designations?: DesignationLookup;
  /**
   * Crochet appelé quand une version devient `approved` : rendu PDF/A et passage à `signed`
   * (M0-27). Il s'exécute hors de la transaction de signature et doit relire l'état validé.
   */
  onApproved?: (versionId: UUID) => void;
}

/** Espace de noms des champs fusionnés selon le type de l'entité rattachée. */
const NAMESPACE_OF_LINK: Readonly<Record<string, string[]>> = {
  product: ['product'],
  presentation: ['presentation'],
  authorization: ['authorization'],
  organization: ['org', 'person'],
};

/** Cycle de vie des versions. */
export class DocumentLifecycle {
  constructor(readonly deps: DocumentLifecycleDeps) {}

  private get repo(): DocumentRepository {
    return this.deps.repository;
  }

  private async lockVersion(
    tx: Tx,
    versionId: string,
  ): Promise<{ version: VersionRow; document: DocumentRow }> {
    await tx.$queryRawUnsafe(
      'SELECT id FROM document_versions WHERE id = $1::uuid FOR UPDATE',
      versionId,
    );
    return this.repo.requireVersion(versionId, tx);
  }

  /** Rôles RBAC actifs et approuvés de l'utilisateur, lus en base (seule la base fait foi). */
  async activeRoles(userId: string, db: Tx | undefined = undefined): Promise<Set<string>> {
    const at = this.repo.now();
    const rows = await (db ?? this.repo.prisma).userRoleAssignment.findMany({
      where: {
        userId,
        revokedAt: null,
        // Comme l'autorisation (`PrismaAuthzService`) : seule une attribution de rôle privilégié
        // attend une seconde approbation (04 §5.1) ; les autres sont actives dès leur création.
        AND: [
          { OR: [{ approvedBy: { not: null } }, { role: { privileged: false } }] },
          { OR: [{ validTo: null }, { validTo: { gt: at } }] },
        ],
        validFrom: { lte: at },
        user: { status: 'active' },
      },
      select: { roleCode: true },
    });
    return new Set(rows.map((r) => r.roleCode));
  }

  /** Vrai si l'utilisateur correspond à l'assignation de l'étape. */
  private async matchesAssignee(
    step: VersionRow['signatureSteps'][number],
    userId: string,
    roles: Set<string>,
  ): Promise<boolean> {
    if (step.assigneeUserId) return step.assigneeUserId === userId;
    const { role, designation } = decodeAssigneeRole(step.assigneeRole);
    if (!role && !designation) return false;
    if (role && !roles.has(role)) return false;
    if (designation) {
      if (!this.deps.designations) return false;
      const held = await this.deps.designations.designationsOf(userId, this.repo.now());
      if (!held.has(designation)) return false;
    }
    return true;
  }

  /**
   * Étape que l'acteur peut signer avec cette signification (contrôle de `createChallenge` et de
   * `onSignatureApplied`) ; `FORBIDDEN` ou `INVALID_STATE` sinon.
   */
  async assertCanSign(
    ctx: RequestContext,
    versionId: UUID,
    meaning: SignatureMeaning,
    stepId?: UUID,
    db?: Tx,
  ): Promise<{ stepId: UUID; order: number; targetHash: string }> {
    const { version, document } = await this.repo.requireVersion(versionId, db);
    const step = await this.signableStep(ctx, version, document, meaning, stepId, db);
    return {
      stepId: step.id as UUID,
      order: step.order,
      targetHash: version.hashSha256 as string,
    };
  }

  private async signableStep(
    ctx: RequestContext,
    version: VersionRow,
    document: DocumentRow,
    meaning: SignatureMeaning,
    stepId: string | undefined,
    db: Tx | undefined,
  ): Promise<VersionRow['signatureSteps'][number]> {
    if (version.status !== 'in_review' || !version.hashSha256) {
      throw new BiovigilError('INVALID_STATE', 'core.documents.errors.notInReview', {
        status: version.status,
      });
    }
    if (ctx.actor.kind !== 'user' || ctx.actor.onBehalfOf) {
      throw new BiovigilError('FORBIDDEN', 'core.documents.errors.humanSignerRequired');
    }
    await this.repo.deps.authz.assert(ctx, SIGNING_PERMISSION[meaning], {
      entity: { module: 'm0', type: DOCUMENT_VERSION_ENTITY_TYPE, id: version.id as UUID },
      attributes: documentAttributes(document, { authorId: version.createdBy, meaning }),
    });
    const steps = version.signatureSteps;
    const roles = await this.activeRoles(ctx.actor.id, db);
    const alreadySigned = steps.some(
      (s) =>
        s.status === 'signed' &&
        s.meaning === meaning &&
        s.signatureId !== null &&
        s.assigneeUserId === ctx.actor.id,
    );
    const signers = db
      ? await db.signature.findMany({
          where: { documentVersionId: version.id, invalidatedAt: null },
          select: { id: true, signerUserId: true },
        })
      : await this.repo.prisma.signature.findMany({
          where: { documentVersionId: version.id, invalidatedAt: null },
          select: { id: true, signerUserId: true },
        });
    const signerOf = new Map(signers.map((s) => [s.id, s.signerUserId]));
    // Signataires distincts pour une même signification (minSigners).
    const signedSameMeaningByActor =
      alreadySigned ||
      steps.some(
        (s) =>
          s.status === 'signed' &&
          s.meaning === meaning &&
          s.signatureId !== null &&
          signerOf.get(s.signatureId) === ctx.actor.id,
      );
    const candidates = steps.filter(
      (s) => s.status === 'pending' && s.meaning === meaning && (!stepId || s.id === stepId),
    );
    for (const s of candidates) {
      const blocked = steps.some(
        (o) => MEANING_RANK[o.meaning] < MEANING_RANK[s.meaning] && o.status !== 'signed',
      );
      if (blocked) {
        throw new BiovigilError('INVALID_STATE', 'core.documents.errors.previousStepsPending', {
          order: s.order,
        });
      }
      if (!signedSameMeaningByActor && (await this.matchesAssignee(s, ctx.actor.id, roles))) {
        return s;
      }
    }
    throw new BiovigilError('FORBIDDEN', 'core.documents.errors.notAssignedSigner', { meaning });
  }

  // ───────────────────────────── Soumission en revue ─────────────────────────────

  /** Entités de contexte des champs fusionnés (liens du document, version, soumetteur). */
  private mergeEntities(document: DocumentRow, versionId: string, actorId: string) {
    const entities: Record<string, EntityRef> = {
      doc: { module: 'm0', type: DOCUMENT_VERSION_ENTITY_TYPE, id: versionId as UUID },
      sys: { module: 'm0', type: 'user', id: actorId as UUID },
    };
    for (const l of document.links) {
      if (l.entityModule !== 'm0') continue;
      for (const ns of NAMESPACE_OF_LINK[l.entityType] ?? []) {
        entities[ns] ??= { module: 'm0', type: l.entityType, id: l.entityId as UUID };
      }
    }
    return entities;
  }

  /** `draft → in_review` : gel, instantané des champs, hachage, échéances des étapes. */
  async submitForReview(ctx: RequestContext, versionId: UUID): Promise<VersionView> {
    const { version, document } = await this.repo.requireVersion(versionId);
    await this.repo.assertEdit(ctx, document);
    assertTransition(version.status, 'submitForReview');
    // Commentaires non résolus (M0-31) : la revue attend que chaque fil soit clos.
    const openComments = await this.repo.prisma.documentComment.count({
      where: { documentVersionId: versionId, resolvedAt: null, deletedAt: null },
    });
    if (openComments > 0) {
      throw new BiovigilError('VALIDATION', 'core.documents.errors.unresolvedComments', {
        count: openComments,
      });
    }
    let content: JsonValue | null = null;
    let snapshot: MergeSnapshot = {};
    let sourceFileSha256: string | null = null;
    if (version.contentFormat === 'tiptap_json') {
      const doc = parseTiptapContent(version.contentRef);
      const suggestions = countSuggestions(doc);
      if (suggestions > 0) {
        throw new BiovigilError('VALIDATION', 'core.documents.errors.unresolvedSuggestions', {
          count: suggestions,
        });
      }
      // Citations (IA-01 L5) : contrôle repris au gel, y compris pour un brouillon collaboratif.
      await verifyCitationPassages(doc, prismaCitedPassageLookup(this.repo.prisma));
      const keys = collectMergeFieldKeys(doc);
      if (keys.length > 0) {
        if (!this.deps.merge) {
          throw new BiovigilError('VALIDATION', 'core.documents.errors.unresolvedMergeFields', {
            keys,
          });
        }
        const resolved = await this.deps.merge.resolve(ctx, {
          keys,
          entities: this.mergeEntities(document, version.id, ctx.actor.id),
          locale: document.language === 'en' ? 'en' : 'fr',
          confidentiality: document.confidentiality,
        });
        if (resolved.unresolved.length > 0) {
          throw new BiovigilError('VALIDATION', 'core.documents.errors.unresolvedMergeFields', {
            keys: resolved.unresolved,
          });
        }
        snapshot = resolved.snapshot;
      }
      content = doc as unknown as JsonValue;
    } else {
      const file = version.sourceFileId
        ? await this.repo.prisma.fileObject.findUnique({ where: { id: version.sourceFileId } })
        : null;
      if (!file || file.purgedAt) {
        throw new BiovigilError('INVALID_STATE', 'core.documents.errors.fileNotFound');
      }
      sourceFileSha256 = file.sha256;
    }
    const problems = planProblems(
      version.signatureSteps.map((s) => ({
        order: s.order,
        meaning: s.meaning,
        ...(s.assigneeUserId ? { assigneeUserId: s.assigneeUserId as UUID } : {}),
        ...(s.assigneeRole ? { assigneeRole: s.assigneeRole } : {}),
      })),
    );
    if (problems.length > 0) {
      throw new BiovigilError('VALIDATION', 'core.documents.errors.signaturePlanIncomplete', {
        problems,
      });
    }
    const hash = versionHash({
      documentId: document.id,
      number: document.number,
      title: document.title,
      type: document.type,
      language: document.language,
      version: version.version,
      contentFormat: version.contentFormat,
      content,
      mergeSnapshot: snapshot as unknown as JsonValue,
      sourceFileSha256,
    });
    return this.repo.inTx(ctx, async (tctx, tx) => {
      const locked = await this.lockVersion(tx, versionId);
      if (locked.version.status !== 'draft' || locked.version.revision !== version.revision) {
        throw new BiovigilError('CONFLICT', 'core.documents.errors.staleRevision', {
          revision: locked.version.revision,
        });
      }
      await tx.documentVersion.update({
        where: { id: versionId },
        data: {
          status: 'in_review',
          frozenContent: (content ?? undefined) as Prisma.InputJsonValue | undefined,
          mergeSnapshot: snapshot as unknown as Prisma.InputJsonValue,
          hashSha256: hash,
        },
      });
      await tx.signatureStep.updateMany({
        where: { documentVersionId: versionId, status: { not: 'signed' } },
        data: { status: 'pending', declineReason: null },
      });
      await this.repo.recordStatusChange(tctx, {
        document,
        versionId,
        from: 'draft',
        to: 'in_review',
        hashSha256: hash,
        metadata: {
          mergeFieldKeys: Object.keys(snapshot).sort(),
          steps: version.signatureSteps.length,
        },
      });
      await this.scheduleStepDeadlines(tctx, document, locked.version);
      await this.repo.reindex(tx, document.id);
      return this.viewInTx(tx, versionId);
    });
  }

  private async scheduleStepDeadlines(
    tctx: TxRequestContext,
    document: DocumentRow,
    version: VersionRow,
  ): Promise<void> {
    const deadlines = this.deps.deadlines;
    if (!deadlines) return;
    const day0 = easternDate(this.repo.now());
    for (const step of version.signatureSteps) {
      if (step.status === 'signed') continue;
      const { role } = decodeAssigneeRole(step.assigneeRole);
      await deadlines.schedule(tctx, {
        rule: CORE_SIGNATURE_STEP,
        entity: { module: 'm0', type: SIGNATURE_STEP_ENTITY_TYPE, id: step.id as UUID },
        day0,
        day0Evidence: { documentId: document.id as UUID, note: `version ${version.version}` },
        owner: step.assigneeUserId
          ? { userId: step.assigneeUserId as UUID }
          : role
            ? { role }
            : { userId: document.ownerUserId as UUID },
      });
    }
  }

  /** Échéance ouverte d'une étape, marquée respectée avec sa preuve. */
  private async closeStepDeadline(
    tctx: TxRequestContext,
    stepId: string,
    evidence: { kind: 'document_signed' | 'entity_state'; ref: string; documentId: string },
  ): Promise<void> {
    const deadlines = this.deps.deadlines;
    if (!deadlines) return;
    const list = await deadlines.listForEntity({
      module: 'm0',
      type: SIGNATURE_STEP_ENTITY_TYPE,
      id: stepId as UUID,
    });
    for (const d of list) {
      if (d.rule !== CORE_SIGNATURE_STEP || (d.status !== 'open' && d.status !== 'missed'))
        continue;
      if (d.metAt) continue;
      await deadlines.markMet(tctx, d.id, {
        kind: evidence.kind,
        ref: evidence.ref,
        documentId: evidence.documentId as UUID,
      });
    }
  }

  private async viewInTx(
    tx: Tx,
    versionId: string,
    signatures?: SignatureView[],
  ): Promise<VersionView> {
    const row = await tx.documentVersion.findUniqueOrThrow({
      where: { id: versionId },
      include: versionInclude,
    });
    return this.repo.versionView(
      row,
      signatures ?? (await this.repo.signaturesInTx(tx, versionId)),
    );
  }

  // ───────────────────────────── Signatures ─────────────────────────────

  /**
   * Appelé par `EsignService.sign` dans sa transaction après l'insertion de la signature :
   * l'étape attendue passe à `signed` ; à la dernière étape, la version passe à `approved`.
   */
  async onSignatureApplied(
    ctx: TxRequestContext,
    versionId: UUID,
    signatureId: UUID,
  ): Promise<VersionView> {
    const tx = prismaTx(ctx.tx);
    const { version, document } = await this.lockVersion(tx, versionId);
    const sig = await tx.signature.findUnique({ where: { id: signatureId } });
    if (!sig || sig.documentVersionId !== versionId || sig.targetKind !== 'document_version') {
      throw new BiovigilError('NOT_FOUND', 'core.documents.errors.signatureNotFound', {
        signatureId,
      });
    }
    if (sig.invalidatedAt) {
      throw new BiovigilError('INVALID_STATE', 'core.documents.errors.signatureInvalidated');
    }
    if (sig.signerUserId !== ctx.actor.id) {
      throw new BiovigilError('FORBIDDEN', 'core.documents.errors.signerMismatch');
    }
    if (!version.hashSha256 || sig.signedHash !== version.hashSha256) {
      // REQ-M0-027 : la signature ne porte que sur le contenu figé qu'elle a vu.
      throw new BiovigilError('HASH_MISMATCH', 'core.documents.errors.hashMismatch', {
        versionId,
      });
    }
    const step = await this.signableStep(ctx, version, document, sig.meaning, undefined, tx);
    await tx.signatureStep.update({
      where: { id: step.id },
      data: { status: 'signed', signatureId, declineReason: null },
    });
    await this.repo.deps.audit.record(ctx, {
      action: 'status_change',
      entity: { module: 'm0', type: SIGNATURE_STEP_ENTITY_TYPE, id: step.id as UUID },
      before: { status: 'pending' },
      after: { status: 'signed', signatureId, meaning: sig.meaning, order: step.order },
      metadata: { documentVersionId: versionId },
    });
    await this.closeStepDeadline(ctx, step.id, {
      kind: 'document_signed',
      ref: signatureId,
      documentId: document.id,
    });
    const remaining = version.signatureSteps.filter(
      (s) => s.id !== step.id && s.status !== 'signed',
    );
    if (remaining.length === 0) {
      const to = assertTransition(version.status, 'signApproved');
      await tx.documentVersion.update({ where: { id: versionId }, data: { status: to } });
      await this.repo.recordStatusChange(ctx, {
        document,
        versionId,
        from: 'in_review',
        to,
        hashSha256: version.hashSha256,
        approvedBy: ctx.actor.id,
        metadata: { lastSignatureId: signatureId },
      });
      await this.repo.reindex(tx, document.id);
      this.deps.onApproved?.(versionId);
    }
    return this.viewInTx(tx, versionId);
  }

  // ───────────────────────────── Rejet et retour au brouillon ─────────────────────────────

  private async backToDraft(
    tctx: TxRequestContext,
    tx: Tx,
    input: {
      version: VersionRow;
      document: DocumentRow;
      reason: string;
      kind: 'rejected' | 'withdrawn' | 'render_failed';
      declinedStepIds?: string[];
    },
  ): Promise<void> {
    const { version, document, reason } = input;
    const invalidated = await this.repo.deps.signatures.invalidateForVersion(
      tctx,
      version.id as UUID,
      reason,
    );
    await tx.documentVersion.update({
      where: { id: version.id },
      data: {
        status: 'draft',
        frozenContent: null as unknown as Prisma.InputJsonValue,
        mergeSnapshot: null as unknown as Prisma.InputJsonValue,
        hashSha256: null,
        lockedAt: null,
      },
    });
    for (const step of version.signatureSteps) {
      const declined = input.declinedStepIds?.includes(step.id) ?? false;
      await tx.signatureStep.update({
        where: { id: step.id },
        data: {
          status: declined ? 'declined' : 'pending',
          signatureId: null,
          declineReason: declined ? reason : null,
        },
      });
      await this.closeStepDeadline(tctx, step.id, {
        kind: 'entity_state',
        ref: `version_${input.kind}`,
        documentId: document.id,
      });
    }
    await this.repo.recordStatusChange(tctx, {
      document,
      versionId: version.id,
      from: version.status,
      to: 'draft',
      reason,
      metadata: { kind: input.kind, invalidatedSignatures: invalidated },
    });
    await this.repo.reindex(tx, document.id);
  }

  /**
   * `in_review → draft` : rejet motivé par un signataire assigné, ou retrait par l'auteur pour
   * modifier le contenu ; les signatures déjà apposées sont invalidées (REQ-M0-030).
   */
  async reject(ctx: RequestContext, versionId: UUID, reason: string): Promise<VersionView> {
    const motive = reason?.trim();
    if (!motive) throw new BiovigilError('REASON_REQUIRED', 'core.documents.errors.rejectReason');
    const { version, document } = await this.repo.requireVersion(versionId);
    assertTransition(version.status, 'reject');
    const isAuthor = version.createdBy === ctx.actor.id;
    const roles = await this.activeRoles(ctx.actor.id);
    const assigned: string[] = [];
    for (const s of version.signatureSteps) {
      if (s.status === 'pending' && (await this.matchesAssignee(s, ctx.actor.id, roles))) {
        assigned.push(s.id);
      }
    }
    if (assigned.length > 0 && !isAuthor) {
      await this.repo.deps.authz.assert(ctx, 'core.document.review', {
        entity: { module: 'm0', type: DOCUMENT_VERSION_ENTITY_TYPE, id: versionId },
        attributes: documentAttributes(document),
      });
    } else if (isAuthor) {
      await this.repo.assertEdit(ctx, document);
    } else {
      throw new BiovigilError('FORBIDDEN', 'core.documents.errors.notAssignedSigner', {
        meaning: 'reviewed',
      });
    }
    return this.repo.inTx(ctx, async (tctx, tx) => {
      const locked = await this.lockVersion(tx, versionId);
      assertTransition(locked.version.status, 'reject');
      await this.backToDraft(tctx, tx, {
        version: locked.version,
        document: locked.document,
        reason: motive,
        kind: isAuthor && assigned.length === 0 ? 'withdrawn' : 'rejected',
        declinedStepIds: isAuthor && assigned.length === 0 ? [] : [assigned[0] as string],
      });
      return this.viewInTx(tx, versionId);
    });
  }

  /** `approved → draft` : échec de rendu non récupérable (motif), signatures invalidées. */
  async renderFailed(ctx: RequestContext, versionId: UUID, reason: string): Promise<VersionView> {
    const motive = reason?.trim();
    if (!motive) throw new BiovigilError('REASON_REQUIRED', 'core.documents.errors.renderReason');
    return this.repo.inTx(ctx, async (tctx, tx) => {
      const { version, document } = await this.lockVersion(tx, versionId);
      assertTransition(version.status, 'renderFailed');
      await this.backToDraft(tctx, tx, {
        version,
        document,
        reason: motive,
        kind: 'render_failed',
      });
      return this.viewInTx(tx, versionId);
    });
  }

  // ───────────────────────────── Signée, soumise, remplacée, retirée ─────────────────────────────

  /**
   * `approved → signed` (système, après le rendu PDF/A et l'écriture WORM, M0-27) : verrou,
   * version en vigueur, version précédente `superseded`. À appeler dans la transaction qui
   * enregistre les rendus.
   */
  async completeSigning(
    tctx: TxRequestContext,
    versionId: UUID,
    metadata: Record<string, JsonValue> = {},
  ): Promise<void> {
    const tx = prismaTx(tctx.tx);
    const { version, document } = await this.lockVersion(tx, versionId);
    const to = assertTransition(version.status, 'renderCompleted');
    const at = this.repo.now();
    await tx.documentVersion.update({
      where: { id: versionId },
      data: { status: to, lockedAt: at, effectiveAt: version.effectiveAt ?? at },
    });
    const previousId = document.effectiveVersionId;
    if (previousId && previousId !== versionId) {
      await tx.$queryRawUnsafe(
        'SELECT id FROM document_versions WHERE id = $1::uuid FOR UPDATE',
        previousId,
      );
      const previous = await tx.documentVersion.findUniqueOrThrow({ where: { id: previousId } });
      if (previous.status === 'signed' || previous.status === 'submitted') {
        const next = assertTransition(previous.status, 'supersede');
        await tx.documentVersion.update({
          where: { id: previousId },
          data: { status: next, supersededById: versionId },
        });
        await this.repo.recordStatusChange(tctx, {
          document,
          versionId: previousId,
          from: previous.status,
          to: next,
          ...(previous.hashSha256 ? { hashSha256: previous.hashSha256 } : {}),
          metadata: { supersededById: versionId },
        });
      }
    }
    await tx.document.update({
      where: { id: document.id },
      data: { effectiveVersionId: versionId },
    });
    await this.repo.recordStatusChange(tctx, {
      document,
      versionId,
      from: version.status,
      to,
      hashSha256: version.hashSha256,
      metadata: { lockedAt: at.toISOString(), ...metadata },
    });
    await this.repo.reindex(tx, document.id);
  }

  private async requireSignature(
    tx: Tx,
    version: VersionRow,
    signatureId: UUID,
    meaning: SignatureMeaning,
  ) {
    const sig = await tx.signature.findUnique({ where: { id: signatureId } });
    if (!sig || sig.documentVersionId !== version.id || sig.meaning !== meaning) {
      throw new BiovigilError('NOT_FOUND', 'core.documents.errors.signatureNotFound', {
        signatureId,
      });
    }
    if (sig.invalidatedAt) {
      throw new BiovigilError('INVALID_STATE', 'core.documents.errors.signatureInvalidated');
    }
    if (sig.signedHash !== version.hashSha256) {
      throw new BiovigilError('HASH_MISMATCH', 'core.documents.errors.hashMismatch', {
        versionId: version.id,
      });
    }
    return sig;
  }

  /** `signed → submitted` (M6, compte de service, signature `submitted` du soumetteur). */
  async markSubmitted(
    ctx: RequestContext,
    versionId: UUID,
    submissionId: UUID,
    signatureId: UUID,
  ): Promise<VersionView> {
    if (ctx.actor.kind !== 'service') {
      throw new BiovigilError('FORBIDDEN', 'core.documents.errors.serviceAccountRequired');
    }
    return this.repo.inTx(ctx, async (tctx, tx) => {
      const { version, document } = await this.lockVersion(tx, versionId);
      const to = assertTransition(version.status, 'markSubmitted');
      const sig = await this.requireSignature(tx, version, signatureId, 'submitted');
      await tx.documentVersion.update({ where: { id: versionId }, data: { status: to } });
      await this.repo.deps.audit.record(tctx, {
        action: 'submit',
        entity: { module: 'm0', type: DOCUMENT_VERSION_ENTITY_TYPE, id: versionId },
        after: { submissionId, signatureId, signerUserId: sig.signerUserId },
      });
      await this.repo.recordStatusChange(tctx, {
        document,
        versionId,
        from: version.status,
        to,
        hashSha256: version.hashSha256,
        metadata: { submissionId, signatureId },
      });
      await this.repo.reindex(tx, document.id);
      return this.viewInTx(tx, versionId);
    });
  }

  /** `signed`/`submitted → obsolete` : retrait sans remplacement, signature `approved` de l'AQ. */
  async retire(
    ctx: RequestContext,
    versionId: UUID,
    reason: string,
    signatureId: UUID,
  ): Promise<VersionView> {
    const motive = reason?.trim();
    if (!motive) throw new BiovigilError('REASON_REQUIRED', 'core.documents.errors.retireReason');
    return this.repo.inTx(ctx, async (tctx, tx) => {
      const { version, document } = await this.lockVersion(tx, versionId);
      const to = assertTransition(version.status, 'retire');
      const sig = await this.requireSignature(tx, version, signatureId, 'approved');
      if (version.lockedAt && sig.signedAt <= version.lockedAt) {
        // Une signature du plan d'origine ne vaut pas approbation du retrait.
        throw new BiovigilError('VALIDATION', 'core.documents.errors.retireSignatureStale');
      }
      const signerRoles = await this.activeRoles(sig.signerUserId, tx);
      if (!signerRoles.has(RETIRE_APPROVER_ROLE)) {
        throw new BiovigilError('FORBIDDEN', 'core.documents.errors.retireNeedsQa');
      }
      await this.repo.deps.authz.assert(ctx, 'core.document.retire', {
        entity: { module: 'm0', type: DOCUMENT_VERSION_ENTITY_TYPE, id: versionId },
        attributes: documentAttributes(document, { qaApprovedBy: sig.signerUserId }),
      });
      await tx.documentVersion.update({ where: { id: versionId }, data: { status: to } });
      if (document.effectiveVersionId === versionId) {
        await tx.document.update({
          where: { id: document.id },
          data: { effectiveVersionId: null },
        });
      }
      await this.repo.recordStatusChange(tctx, {
        document,
        versionId,
        from: version.status,
        to,
        hashSha256: version.hashSha256,
        reason: motive,
        approvedBy: sig.signerUserId as UUID,
        metadata: { signatureId },
      });
      await this.repo.reindex(tx, document.id);
      return this.viewInTx(
        tx,
        versionId,
        (
          await tx.signature.findMany({
            where: { documentVersionId: versionId },
            orderBy: [{ signedAt: 'asc' }, { id: 'asc' }],
          })
        ).map(signatureView),
      );
    });
  }
}
