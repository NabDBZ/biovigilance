/**
 * `PrismaEsignService` — implémentation réelle d'`EsignService` (M0 §2.4, §3.1 P3, §7.1.5 ;
 * DC-M0-ESIGN ; INT-04 ; REQ-M0-026 à REQ-M0-032).
 *
 * - **Défi** (`createChallenge`) : signataire humain en son nom propre (ni compte de service, ni
 *   « pour le compte de », ni administrateur système si `sod.admin_cannot_sign`), déclaration de
 *   signature acceptée, permission selon la signification (`esign.by_meaning`) avec conditions ABAC
 *   et désignations exigées par la règle, étape de signature assignée ; hachage de la cible figé :
 *   hachage de la version gelée, ou instantané d'entité canonicalisé **côté serveur** (JCS), PII
 *   chiffrées en enveloppe, stocké dans `signed_snapshots` ; défi à usage unique (5 min) et URL de
 *   réauthentification `prompt=login&max_age=0`.
 * - **Signature** (`sign`) : défi non consommé, non expiré, du même utilisateur ; jeton OIDC frais
 *   vérifié (nonce du défi, JWKS, `assertFreshMfa` : MFA, même utilisateur, `auth_time` ≤ 120 s) ;
 *   cible inchangée (`HASH_MISMATCH` sinon) ; une seule signature `submitted` par cible (INT-04,
 *   sous verrou consultatif) ; puis, **dans une transaction** (celle de l'appelant si `ctx.tx`) :
 *   consommation du défi, audit `sign`, `Signature` (`signed_hash`, énoncé figé, `auth_time`),
 *   étape signée, `auth_events.reauth_success`, `core.signature.applied` par l'outbox.
 * - **Échecs** : chaque réauthentification refusée est journalisée (`auth_events`, audit `reauth`
 *   du défi) ; deux échecs en 15 minutes bloquent la signature 15 minutes (`LOCKED`, M0 P3.5).
 * - **Invalidation** (`invalidateForVersion`) : une seule fois par signature, seulement sur une
 *   version `draft`, `in_review` ou `approved`, jamais sur un instantané (règles de M0-04,
 *   revérifiées par le déclencheur `biovigil_signatures_guard`) ; audit et
 *   `core.signature.invalidated`.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  ESIGN_MAX_AUTH_AGE_SECONDS,
  coreSignatureApplied,
  coreSignatureInvalidated,
  createChallengeInputSchema,
  signInputSchema,
  type AuditService,
  type AuthzService,
  type CreateChallengeInput,
  type DocumentVersionStatus,
  type EntityRef,
  type EsignService,
  type EventBus,
  type JsonValue,
  type RegulatoryRole,
  type RequestContext,
  type SettingsService,
  type SignatureChallenge,
  type SignatureMeaning,
  type SignatureVerification,
  type SignatureView,
  type SignInput,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { canonicalize } from '@biovigil/audit';
import type { DesignationResolver } from '@biovigil/identity/authz';
import { recordAuthEvent } from '@biovigil/identity/oidc';
import { uuidv7, type PiiJsonSealer } from '@biovigil/security';
import type { Prisma, PrismaClient, Signature, User } from '@prisma/client';
import { verifyFreshIdentity, type FreshnessFailure } from './freshness.js';
import { sha256Hex, type ReauthCoordinator } from './reauth.js';
import { SigningRuleRegistry } from './rules.js';
import { ESIGN_AUTH_METHOD, ESIGN_DECLARATION, SIGNATURE_STATEMENTS } from './statements.js';

/** Durée de validité par défaut d'un défi (M0 P3.2 : 5 minutes). */
export const DEFAULT_CHALLENGE_TTL_SECONDS = 300;
/** Échecs de réauthentification qui bloquent la signature (M0 P3.5). */
export const ESIGN_REAUTH_MAX_FAILURES = 2;
/** Durée du blocage et fenêtre de comptage des échecs, en minutes (M0 P3.5). */
export const ESIGN_REAUTH_LOCK_MINUTES = 15;

type Tx = Prisma.TransactionClient;

/** Version de document vue par le service. */
export interface DocumentTargetInfo {
  versionId: string;
  documentId: string;
  status: DocumentVersionStatus;
  hashSha256: string | null;
  createdBy: string;
  ownerUserId: string;
  module: string;
  documentType: string;
  confidentiality: string;
}

/**
 * Cycle de vie documentaire (M0-24, `DocumentLifecycle`). Avec `assertCanSign`, le cycle de vie
 * gère le plan de signatures d'une version `in_review` : il désigne l'étape au défi et à la
 * signature (assignation, ordre des significations, séparation des tâches), puis
 * `onSignatureApplied` (dans la transaction de `sign`) passe l'étape à `signed` et, à la dernière
 * étape, la version à `approved`. Sans `assertCanSign` (crochet historique), le service gère
 * lui-même les étapes et appelle seulement `onSignatureApplied`.
 */
export interface SignatureLifecycleHook {
  assertCanSign?(
    ctx: RequestContext,
    versionId: UUID,
    meaning: SignatureMeaning,
    stepId?: UUID,
    db?: Prisma.TransactionClient,
  ): Promise<{ stepId: UUID }>;
  onSignatureApplied(ctx: TxRequestContext, versionId: UUID, signatureId: UUID): Promise<unknown>;
}

/** Autorisation d'une signature de version : étape retenue et gestion par le cycle de vie. */
interface DocumentAuthorization {
  stepId?: UUID;
  /** Vrai si le plan de signatures est géré par le cycle de vie documentaire. */
  managedByLifecycle: boolean;
}

/** Dépendances. */
export interface PrismaEsignServiceDeps {
  db: PrismaClient;
  audit: AuditService;
  events: EventBus;
  authz: AuthzService;
  reauth: ReauthCoordinator;
  /** Paramètres `esign.*` et flags `sod.*` (valeurs prudentes si absents). */
  settings?: Pick<SettingsService, 'get' | 'flag'>;
  rules?: SigningRuleRegistry;
  /** Désignations réglementaires (`PrismaDesignationResolver`), exigées si une règle en déclare. */
  designations?: DesignationResolver;
  /** Chiffrement des PII des instantanés (`EnvelopePiiJsonSealer`). */
  sealer?: PiiJsonSealer;
  /** Attributs ABAC supplémentaires d'une version (ex. `domain` : `regulatory`, `medical_assessment`). */
  documentAttributes?: (doc: DocumentTargetInfo) => Record<string, JsonValue>;
  lifecycle?: SignatureLifecycleHook;
  /** Avis à la sécurité lors d'un blocage (notifications, M0-47) ; sans PII. */
  onReauthLockout?: (event: { userId: UUID; lockedUntil: Date }) => Promise<void>;
  now?: () => Date;
}

/** Cible résolue d'un défi. */
type ResolvedTarget =
  | {
      kind: 'document_version';
      targetId: UUID;
      hash: string;
      doc: DocumentTargetInfo;
      stepId?: UUID;
    }
  | {
      kind: 'entity_snapshot';
      targetId: UUID;
      hash: string;
      entity: EntityRef;
    };

function fail(
  code: ConstructorParameters<typeof BiovigilError>[0],
  key: string,
  details?: Record<string, JsonValue>,
): never {
  throw new BiovigilError(code, key, details);
}

/** Matière hachée d'un instantané : référence de l'entité + instantané (PII sous enveloppe). */
export function snapshotHash(entity: EntityRef, sealed: JsonValue): string {
  return sha256Hex(
    canonicalize({
      entity: { module: entity.module, type: entity.type, id: entity.id },
      snapshot: sealed,
    }),
  );
}

/** Service de signature électronique sur PostgreSQL. */
export class PrismaEsignService implements EsignService {
  readonly rules: SigningRuleRegistry;
  private readonly now: () => Date;

  constructor(private readonly deps: PrismaEsignServiceDeps) {
    this.rules = deps.rules ?? new SigningRuleRegistry();
    this.now = deps.now ?? (() => new Date());
  }

  // ───────────────────────────── paramètres ─────────────────────────────

  private async ttlSeconds(): Promise<number> {
    const v = await this.deps.settings?.get('esign.challenge_ttl_seconds').catch(() => undefined);
    return typeof v === 'number' && v > 0 ? Math.min(v, 3_600) : DEFAULT_CHALLENGE_TTL_SECONDS;
  }

  /** Âge maximal de l'authentification : jamais plus de 120 s (valeur prudente, QO-51). */
  private async maxAuthAge(): Promise<number> {
    const v = await this.deps.settings?.get('esign.max_auth_age_seconds').catch(() => undefined);
    return typeof v === 'number' && v > 0
      ? Math.min(v, ESIGN_MAX_AUTH_AGE_SECONDS)
      : ESIGN_MAX_AUTH_AGE_SECONDS;
  }

  private async flag(key: string): Promise<boolean> {
    if (!this.deps.settings) return key.startsWith('sod.');
    return this.deps.settings.flag(key).catch(() => key.startsWith('sod.'));
  }

  // ───────────────────────────── contrôles communs ─────────────────────────────

  /**
   * Seul un utilisateur humain actif signe, en son nom propre (M0 §4.2 : un compte de service ne
   * signe jamais ; REQ-M0-016 : l'administrateur système ne signe pas).
   */
  private async signer(ctx: RequestContext): Promise<User> {
    const actor = ctx?.actor;
    if (!actor || actor.kind !== 'user' || actor.onBehalfOf !== undefined) {
      fail('FORBIDDEN', 'esign.errors.service_account_cannot_sign', {
        actorKind: actor?.kind ?? 'none',
      });
    }
    const user = await this.deps.db.user.findUnique({ where: { id: actor.id } });
    if (!user || user.isServiceAccount) {
      fail('FORBIDDEN', 'esign.errors.service_account_cannot_sign', { actorKind: 'service' });
    }
    if (user.status !== 'active' || (user.deactivatedAt && user.deactivatedAt <= this.now())) {
      fail('FORBIDDEN', 'esign.errors.account_inactive');
    }
    if (actor.roles.includes('admin_system') && (await this.flag('sod.admin_cannot_sign'))) {
      fail('FORBIDDEN', 'esign.errors.admin_cannot_sign');
    }
    return user;
  }

  /** Déclaration de signature acceptée dans sa version en vigueur (REQ-M0-026). */
  private assertDeclaration(user: User): void {
    if (
      user.esignDeclarationVersion !== ESIGN_DECLARATION.version ||
      !user.esignDeclarationAcceptedAt
    ) {
      fail('FORBIDDEN', 'esign.errors.declaration_required', {
        declarationVersion: ESIGN_DECLARATION.version,
      });
    }
  }

  /** Fin du blocage en cours après des échecs de réauthentification (M0 P3.5), ou `undefined`. */
  async reauthLockedUntil(userId: string): Promise<Date | undefined> {
    const now = this.now();
    const windowMs = ESIGN_REAUTH_LOCK_MINUTES * 60_000;
    const rows = await this.deps.db.authEvent.findMany({
      where: {
        userId,
        type: { in: ['reauth_failure', 'mfa_missing'] },
        at: { gte: new Date(now.getTime() - 2 * windowMs), lte: now },
        detail: { path: ['purpose'], equals: 'esign' },
      },
      orderBy: { at: 'asc' },
      select: { at: true },
    });
    let until: Date | undefined;
    for (let i = ESIGN_REAUTH_MAX_FAILURES - 1; i < rows.length; i += 1) {
      const first = rows[i - (ESIGN_REAUTH_MAX_FAILURES - 1)];
      const last = rows[i];
      if (!first || !last) continue;
      if (last.at.getTime() - first.at.getTime() <= windowMs) {
        const candidate = new Date(last.at.getTime() + windowMs);
        if (!until || candidate > until) until = candidate;
      }
    }
    return until && until > now ? until : undefined;
  }

  private async assertNotLocked(userId: string): Promise<void> {
    const until = await this.reauthLockedUntil(userId);
    if (until) fail('LOCKED', 'esign.errors.reauth_locked', { lockedUntil: until.toISOString() });
  }

  /** Exécute dans la transaction de l'appelant (`ctx.tx`) ou dans une nouvelle. */
  private inTx<T>(ctx: RequestContext, fn: (tx: Tx, tctx: TxRequestContext) => Promise<T>) {
    if (ctx.tx) return fn(ctx.tx as unknown as Tx, ctx as TxRequestContext);
    return this.deps.db.$transaction((tx) => fn(tx, { ...ctx, tx: tx as unknown as TxClient }), {
      timeout: 30_000,
    });
  }

  private async lockTarget(tx: Tx, key: string): Promise<void> {
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 2026112925))',
      `esign:${key}`,
    );
  }

  // ───────────────────────────── cibles ─────────────────────────────

  private async loadDocument(db: Tx | PrismaClient, versionId: string) {
    const v = await db.documentVersion.findUnique({
      where: { id: versionId },
      include: { document: true },
    });
    if (!v) fail('NOT_FOUND', 'esign.errors.target_not_found', { versionId });
    const info: DocumentTargetInfo = {
      versionId: v.id,
      documentId: v.documentId,
      status: v.status,
      hashSha256: v.hashSha256,
      createdBy: v.createdBy,
      ownerUserId: v.document.ownerUserId,
      module: v.document.module,
      documentType: v.document.type,
      confidentiality: v.document.confidentiality,
    };
    return info;
  }

  private async assertDesignations(
    ctx: RequestContext,
    designations: readonly RegulatoryRole[] | undefined,
  ): Promise<void> {
    if (!designations || designations.length === 0) return;
    if (!this.deps.designations) fail('FORBIDDEN', 'esign.errors.designation_required');
    const held = await this.deps.designations.designationsOf(ctx.actor.id, this.now());
    if (!designations.some((d) => held.has(d))) {
      fail('FORBIDDEN', 'esign.errors.designation_required', { designations: [...designations] });
    }
  }

  /**
   * Autorisation d'une signature de version : règle de la signification, état de la version,
   * permission (conditions ◐, séparation des tâches avec `authorId`), désignations, étape assignée.
   */
  private async authorizeDocument(
    db: Tx | PrismaClient,
    ctx: RequestContext,
    doc: DocumentTargetInfo,
    meaning: SignatureMeaning,
    stepId?: string,
  ): Promise<DocumentAuthorization> {
    const rule = this.rules.documentRule(meaning);
    if (!rule) fail('FORBIDDEN', 'esign.errors.no_signing_rule', { meaning });
    if (!doc.hashSha256) {
      fail('INVALID_STATE', 'esign.errors.target_not_frozen', { versionId: doc.versionId });
    }
    if (!rule.statuses.includes(doc.status)) {
      fail('INVALID_STATE', 'esign.errors.version_status', { status: doc.status, meaning });
    }
    await this.deps.authz.assert(ctx, rule.permission, {
      entity: { module: 'm0', type: 'document_version', id: doc.versionId as UUID },
      attributes: {
        authorId: doc.createdBy,
        ownerUserIds: [doc.ownerUserId],
        module: doc.module,
        documentType: doc.documentType,
        confidentiality: doc.confidentiality,
        ...(this.deps.documentAttributes?.(doc) ?? {}),
      },
    });
    await this.assertDesignations(ctx, rule.designations);
    // Plan de signatures géré par le cycle de vie documentaire (M0-24) pour une version en revue.
    const lifecycle = this.deps.lifecycle;
    if (lifecycle?.assertCanSign && doc.status === 'in_review') {
      const checked = await lifecycle.assertCanSign(
        ctx,
        doc.versionId as UUID,
        meaning,
        stepId as UUID | undefined,
        db === this.deps.db ? undefined : (db as Tx),
      );
      return { stepId: checked.stepId, managedByLifecycle: true };
    }
    // Étapes du plan de signature (M0-24) : si la version en a, une étape de cette signification,
    // en attente et assignée à l'utilisateur (ou à l'un de ses rôles), est exigée.
    const steps = await db.signatureStep.findMany({
      where: { documentVersionId: doc.versionId },
      orderBy: { order: 'asc' },
    });
    if (steps.length === 0) {
      if (stepId) fail('NOT_FOUND', 'esign.errors.step_not_found');
      return { managedByLifecycle: false };
    }
    const mine = steps.filter(
      (s) =>
        s.meaning === meaning &&
        s.status === 'pending' &&
        (s.assigneeUserId
          ? s.assigneeUserId === ctx.actor.id
          : !!s.assigneeRole && ctx.actor.roles.includes(s.assigneeRole)),
    );
    const step = stepId ? mine.find((s) => s.id === stepId) : mine[0];
    if (!step) fail('FORBIDDEN', 'esign.errors.no_assigned_step', { meaning });
    if (meaning === 'approved') {
      const open = steps.some((s) => s.meaning === 'reviewed' && s.status === 'pending');
      if (open) fail('INVALID_STATE', 'esign.errors.reviews_pending');
    }
    return { stepId: step.id as UUID, managedByLifecycle: false };
  }

  /** Autorisation d'un instantané d'entité : règle déclarée par le module propriétaire. */
  private async authorizeSnapshot(
    ctx: RequestContext,
    entity: EntityRef,
    snapshot: JsonValue,
    meaning: SignatureMeaning,
  ) {
    const rule = this.rules.snapshotRule(entity.module, entity.type, meaning);
    if (!rule) {
      fail('FORBIDDEN', 'esign.errors.no_signing_rule', {
        meaning,
        entityModule: entity.module,
        entityType: entity.type,
      });
    }
    await this.deps.authz.assert(ctx, rule.permission, {
      entity,
      attributes: rule.attributes?.(entity, snapshot) ?? {},
    });
    await this.assertDesignations(ctx, rule.designations);
    return rule;
  }

  /** Une seule signature `submitted` valide par cible (INT-04). */
  private async assertSingleSubmitted(
    db: Tx | PrismaClient,
    meaning: SignatureMeaning,
    target: { kind: 'document_version'; versionId: string } | { kind: 'entity'; entity: EntityRef },
  ): Promise<void> {
    if (meaning !== 'submitted') return;
    let count: number;
    if (target.kind === 'document_version') {
      count = await db.signature.count({
        where: {
          documentVersionId: target.versionId,
          meaning: 'submitted',
          invalidatedAt: null,
        },
      });
    } else {
      const rows = await db.$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS n
           FROM signatures s JOIN signed_snapshots p ON p.id = s.snapshot_id
          WHERE s.meaning = 'submitted' AND s.invalidated_at IS NULL
            AND p.entity_module = $1::"ModuleCode" AND p.entity_type = $2 AND p.entity_id = $3::uuid`,
        target.entity.module,
        target.entity.type,
        target.entity.id,
      );
      count = rows[0]?.n ?? 0;
    }
    if (count > 0) fail('CONFLICT', 'esign.errors.submitted_signature_exists');
  }

  // ───────────────────────────── défi ─────────────────────────────

  async createChallenge(
    ctx: RequestContext,
    input: CreateChallengeInput,
  ): Promise<SignatureChallenge> {
    const parsed = createChallengeInputSchema.safeParse(input);
    if (!parsed.success) fail('VALIDATION', 'esign.errors.invalid_input');
    const { target, meaning, stepId } = parsed.data;
    const user = await this.signer(ctx);
    this.assertDeclaration(user);
    await this.assertNotLocked(user.id);
    const now = this.now();
    const expiresAt = new Date(now.getTime() + (await this.ttlSeconds()) * 1000);
    const challengeId = uuidv7(now.getTime());

    let resolved: ResolvedTarget;
    if (target.kind === 'document_version') {
      const doc = await this.loadDocument(this.deps.db, target.documentVersionId);
      const { stepId: step } = await this.authorizeDocument(
        this.deps.db,
        ctx,
        doc,
        meaning,
        stepId,
      );
      await this.assertSingleSubmitted(this.deps.db, meaning, {
        kind: 'document_version',
        versionId: doc.versionId,
      });
      resolved = {
        kind: 'document_version',
        targetId: doc.versionId as UUID,
        hash: doc.hashSha256 as string,
        doc,
        ...(step ? { stepId: step } : {}),
      };
    } else {
      if (stepId) fail('VALIDATION', 'esign.errors.step_not_applicable');
      const entity = target.entity as EntityRef;
      const snapshot = target.snapshot as JsonValue;
      const rule = await this.authorizeSnapshot(ctx, entity, snapshot, meaning);
      await this.assertSingleSubmitted(this.deps.db, meaning, { kind: 'entity', entity });
      const piiPaths = rule.piiPaths ?? [];
      if (piiPaths.length > 0 && !this.deps.sealer) {
        fail('INVALID_STATE', 'esign.errors.pii_sealer_missing');
      }
      resolved = await this.inTx(ctx, async (tx, tctx) => {
        const snapshotId = uuidv7(now.getTime());
        const sealed =
          piiPaths.length > 0 && this.deps.sealer
            ? ((await this.deps.sealer.seal(entity, snapshot, piiPaths, tx)) ?? null)
            : snapshot;
        const hash = snapshotHash(entity, sealed);
        await tx.signedSnapshot.create({
          data: {
            id: snapshotId,
            entityModule: entity.module,
            entityType: entity.type,
            entityId: entity.id,
            canonicalJson: (sealed ?? null) as Prisma.InputJsonValue,
            hashSha256: hash,
            createdAt: now,
          },
        });
        await this.deps.audit.record(tctx, {
          action: 'create',
          entity: { module: 'm0', type: 'signed_snapshot', id: snapshotId },
          after: { hashSha256: hash, meaning },
          metadata: {
            entityModule: entity.module,
            entityType: entity.type,
            entityId: entity.id,
            challengeId,
          },
        });
        return { kind: 'entity_snapshot' as const, targetId: snapshotId, hash, entity };
      });
    }

    const start = await this.deps.reauth.begin({
      userId: user.id as UUID,
      purpose: 'signature',
      challengeId,
      expiresAt,
    });
    await this.deps.db.signatureChallenge.create({
      data: {
        id: challengeId,
        userId: user.id,
        targetKind: resolved.kind,
        targetId: resolved.targetId,
        meaning,
        targetHash: resolved.hash,
        nonceHash: start.nonceHash,
        expiresAt,
        createdAt: now,
      },
    });
    if (resolved.kind === 'document_version' && resolved.stepId) {
      this.stepOfChallenge.set(challengeId, resolved.stepId);
    }
    return {
      challengeId,
      targetHash: resolved.hash,
      meaning,
      statement: { ...SIGNATURE_STATEMENTS[meaning] },
      expiresAt: expiresAt.toISOString(),
      reauthUrl: start.url,
    };
  }

  /**
   * Étape choisie au défi (indicative) : l'étape est de nouveau résolue et contrôlée à la
   * signature, sous verrou, à partir de la base.
   */
  private readonly stepOfChallenge = new Map<string, UUID>();

  // ───────────────────────────── signature ─────────────────────────────

  /** Journalise un échec de réauthentification (transaction propre : il survit au refus). */
  private async recordReauthFailure(
    ctx: RequestContext,
    challengeId: string,
    reason: FreshnessFailure,
  ): Promise<void> {
    const at = this.now();
    await this.deps.db.$transaction(async (tx) => {
      await tx.signatureChallenge.update({
        where: { id: challengeId },
        data: { failures: { increment: 1 } },
      });
      await recordAuthEvent(tx, {
        type: reason === 'mfa_missing' ? 'mfa_missing' : 'reauth_failure',
        at,
        userId: ctx.actor.id,
        ...(ctx.actor.sessionId ? { sessionId: ctx.actor.sessionId } : {}),
        detail: { purpose: 'esign', reason, challengeId },
      });
      await this.deps.audit.record(
        { ...ctx, tx: tx as unknown as TxClient },
        {
          action: 'reauth',
          entity: { module: 'm0', type: 'signature_challenge', id: challengeId as UUID },
          after: { outcome: 'failure', reason },
        },
      );
    });
    const until = await this.reauthLockedUntil(ctx.actor.id);
    if (until && this.deps.onReauthLockout) {
      await this.deps.onReauthLockout({ userId: ctx.actor.id, lockedUntil: until });
    }
  }

  async sign(ctx: RequestContext, input: SignInput): Promise<SignatureView> {
    const parsed = signInputSchema.safeParse(input);
    if (!parsed.success) fail('VALIDATION', 'esign.errors.invalid_input');
    const { challengeId, idToken } = parsed.data;
    const reason = parsed.data.reason?.trim() || undefined;
    // Raison inscrite à l'enregistrement mais non reproduite dans les rendus (QO-IA-07).
    const reasonRecordOnly = Boolean(reason && parsed.data.reasonRecordOnly);
    const user = await this.signer(ctx);
    const challenge = await this.deps.db.signatureChallenge.findUnique({
      where: { id: challengeId },
    });
    if (!challenge) fail('NOT_FOUND', 'esign.errors.challenge_not_found');
    if (challenge.userId !== user.id) fail('FORBIDDEN', 'esign.errors.challenge_owner');
    if (challenge.consumedAt) fail('INVALID_STATE', 'esign.errors.challenge_used');
    const now = this.now();
    if (challenge.expiresAt.getTime() < now.getTime()) {
      fail('REAUTH_REQUIRED', 'esign.errors.challenge_expired');
    }
    this.assertDeclaration(user);
    await this.assertNotLocked(user.id);

    const fresh = await verifyFreshIdentity(this.deps.reauth, {
      idToken,
      nonceHash: challenge.nonceHash,
      user,
      maxAgeSeconds: await this.maxAuthAge(),
      now,
    });
    if (!fresh.ok) {
      await this.recordReauthFailure(ctx, challenge.id, fresh.reason);
      fail('REAUTH_FAILED', 'esign.errors.reauth_failed', { reason: fresh.reason });
    }
    const identity = fresh.identity;
    const meaning = challenge.meaning;
    const person = await this.deps.db.person.findUnique({ where: { userId: user.id } });

    return this.inTx(ctx, async (tx, tctx) => {
      let stepId: UUID | undefined;
      let managedByLifecycle = false;
      let target:
        | { kind: 'document_version'; versionId: string }
        | { kind: 'entity'; entity: EntityRef; snapshotId: string };
      if (challenge.targetKind === 'document_version') {
        await this.lockTarget(tx, `document_version:${challenge.targetId}`);
        const doc = await this.loadDocument(tx, challenge.targetId);
        if (doc.hashSha256 !== challenge.targetHash) {
          fail('HASH_MISMATCH', 'esign.errors.target_changed');
        }
        ({ stepId, managedByLifecycle } = await this.authorizeDocument(
          tx,
          ctx,
          doc,
          meaning,
          this.stepOfChallenge.get(challenge.id),
        ));
        target = { kind: 'document_version', versionId: doc.versionId };
      } else {
        const snap = await tx.signedSnapshot.findUnique({ where: { id: challenge.targetId } });
        if (!snap) fail('NOT_FOUND', 'esign.errors.target_not_found');
        const entity: EntityRef = {
          module: snap.entityModule,
          type: snap.entityType,
          id: snap.entityId as UUID,
        };
        await this.lockTarget(tx, `entity:${entity.module}:${entity.type}:${entity.id}`);
        const recomputed = snapshotHash(entity, snap.canonicalJson as JsonValue);
        if (snap.hashSha256 !== challenge.targetHash || recomputed !== challenge.targetHash) {
          fail('HASH_MISMATCH', 'esign.errors.target_changed');
        }
        // Permission revérifiée à la signature (révocation entre le défi et la signature).
        await this.authorizeSnapshot(ctx, entity, snap.canonicalJson as JsonValue, meaning);
        target = { kind: 'entity', entity, snapshotId: snap.id };
      }
      await this.assertSingleSubmitted(tx, meaning, target);

      // Usage unique, même en concurrence : seule la première consommation réussit.
      const consumed = await tx.signatureChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) fail('INVALID_STATE', 'esign.errors.challenge_used');

      const signatureId = uuidv7(now.getTime());
      const statement = SIGNATURE_STATEMENTS[meaning];
      const targetId = target.kind === 'document_version' ? target.versionId : target.snapshotId;
      const ref = await this.deps.audit.record(tctx, {
        action: 'sign',
        entity: { module: 'm0', type: 'signature', id: signatureId },
        after: {
          meaning,
          signedHash: challenge.targetHash,
          targetKind: challenge.targetKind,
          targetId,
          ...(target.kind === 'entity'
            ? {
                entity: {
                  module: target.entity.module,
                  type: target.entity.type,
                  id: target.entity.id,
                },
              }
            : {}),
          signedAt: now.toISOString(),
          authTime: identity.authTime.toISOString(),
          authMethod: ESIGN_AUTH_METHOD,
          ...(stepId ? { stepId } : {}),
          ...(reason ? { reason } : {}),
          ...(reasonRecordOnly ? { reasonRecordOnly } : {}),
        },
        metadata: { challengeId: challenge.id, declarationVersion: ESIGN_DECLARATION.version },
      });
      const row = await tx.signature.create({
        data: {
          id: signatureId,
          targetKind: challenge.targetKind,
          ...(target.kind === 'document_version'
            ? { documentVersionId: target.versionId }
            : { snapshotId: target.snapshotId }),
          signerUserId: user.id,
          signerPrintedName: person?.fullName ?? user.displayName,
          signerTitle: person?.title ?? null,
          meaning,
          meaningStatementFr: statement.fr,
          meaningStatementEn: statement.en,
          reason: reason ?? null,
          reasonRecordOnly,
          signedAt: now,
          authMethod: ESIGN_AUTH_METHOD,
          authTime: identity.authTime,
          signedHash: challenge.targetHash,
          auditEventId: ref.id,
        },
      });
      if (stepId && !managedByLifecycle) {
        const updated = await tx.signatureStep.updateMany({
          where: { id: stepId, status: 'pending' },
          data: { status: 'signed', signatureId },
        });
        if (updated.count !== 1) fail('CONFLICT', 'esign.errors.step_already_signed');
      }
      await recordAuthEvent(tx, {
        type: 'reauth_success',
        at: now,
        userId: user.id,
        ...(ctx.actor.sessionId ? { sessionId: ctx.actor.sessionId } : {}),
        detail: { purpose: 'esign', mfa: identity.mfa, amr: identity.amr.slice(0, 10) },
      });
      await this.deps.events.publish(tctx, coreSignatureApplied, {
        signatureId,
        target: { kind: challenge.targetKind, id: targetId as UUID },
        meaning,
        signerUserId: user.id as UUID,
        signedAt: now.toISOString(),
        signedHash: challenge.targetHash,
      });
      // Le cycle de vie passe l'étape à `signed` (et la version à `approved` à la dernière étape),
      // dans la même transaction que la signature.
      const lifecycle = this.deps.lifecycle;
      if (
        target.kind === 'document_version' &&
        lifecycle &&
        (managedByLifecycle || !lifecycle.assertCanSign)
      ) {
        await lifecycle.onSignatureApplied(tctx, target.versionId as UUID, signatureId);
      }
      this.stepOfChallenge.delete(challenge.id);
      return toView(row);
    });
  }

  // ───────────────────────────── vérification et lecture ─────────────────────────────

  async verify(signatureId: UUID): Promise<SignatureVerification> {
    const sig = await this.deps.db.signature.findUnique({ where: { id: signatureId } });
    if (!sig) fail('NOT_FOUND', 'esign.errors.signature_not_found');
    let hashMatches = false;
    if (sig.targetKind === 'document_version' && sig.documentVersionId) {
      const v = await this.deps.db.documentVersion.findUnique({
        where: { id: sig.documentVersionId },
        select: { hashSha256: true },
      });
      hashMatches = !!v?.hashSha256 && v.hashSha256 === sig.signedHash;
    } else if (sig.snapshotId) {
      const snap = await this.deps.db.signedSnapshot.findUnique({ where: { id: sig.snapshotId } });
      if (snap) {
        const entity: EntityRef = {
          module: snap.entityModule,
          type: snap.entityType,
          id: snap.entityId as UUID,
        };
        const recomputed = snapshotHash(entity, snap.canonicalJson as JsonValue);
        hashMatches = recomputed === sig.signedHash && snap.hashSha256 === sig.signedHash;
      }
    }
    const auditChainOk = await this.auditEventOk(sig);
    return {
      valid: hashMatches && auditChainOk && !sig.invalidatedAt,
      hashMatches,
      auditChainOk,
      signer: sig.signerPrintedName,
      signedAt: sig.signedAt.toISOString(),
    };
  }

  /** L'événement d'audit de la signature existe, la désigne et la chaîne jusqu'à lui est intègre. */
  private async auditEventOk(sig: Signature): Promise<boolean> {
    const rows = await this.deps.db.$queryRawUnsafe<
      { seq: string; entity_type: string; entity_id: string; action: string }[]
    >(
      `SELECT seq::text AS seq, entity_type, entity_id::text AS entity_id, action::text AS action
         FROM audit_events WHERE id = $1::uuid`,
      sig.auditEventId,
    );
    const ev = rows[0];
    if (!ev || ev.entity_type !== 'signature' || ev.entity_id !== sig.id || ev.action !== 'sign') {
      return false;
    }
    const seq = BigInt(ev.seq);
    const result = await this.deps.audit
      .verifyChain({ fromSeq: seq > 1n ? seq - 1n : seq, toSeq: seq })
      .catch(() => undefined);
    return result?.ok === true;
  }

  async listForTarget(target: {
    documentVersionId?: UUID;
    snapshotId?: UUID;
  }): Promise<SignatureView[]> {
    if (!target.documentVersionId === !target.snapshotId) {
      fail('VALIDATION', 'esign.errors.target_required');
    }
    const rows = await this.deps.db.signature.findMany({
      where: target.documentVersionId
        ? { documentVersionId: target.documentVersionId }
        : { snapshotId: target.snapshotId ?? null },
      orderBy: { signedAt: 'asc' },
    });
    return rows.map(toView);
  }

  // ───────────────────────────── invalidation ─────────────────────────────

  async invalidateForVersion(
    ctx: RequestContext & { tx: TxClient },
    documentVersionId: UUID,
    reason: string,
  ): Promise<number> {
    const why = reason?.trim();
    if (!why) fail('REASON_REQUIRED', 'esign.errors.invalidation_reason_required');
    if (why.length > 2000) fail('VALIDATION', 'esign.errors.reason_too_long');
    if (!ctx?.tx) fail('INVALID_STATE', 'errors.audit.transaction_required');
    const tx = ctx.tx as unknown as Tx;
    const version = await tx.documentVersion.findUnique({
      where: { id: documentVersionId },
      select: { status: true },
    });
    if (!version) fail('NOT_FOUND', 'esign.errors.target_not_found');
    if (!['draft', 'in_review', 'approved'].includes(version.status)) {
      fail('INVALID_STATE', 'esign.errors.cannot_invalidate', { status: version.status });
    }
    await this.lockTarget(tx, `document_version:${documentVersionId}`);
    const active = await tx.signature.findMany({
      where: { documentVersionId, invalidatedAt: null, targetKind: 'document_version' },
      orderBy: { signedAt: 'asc' },
    });
    if (active.length === 0) return 0;
    const at = this.now();
    for (const s of active) {
      await tx.signature.update({
        where: { id: s.id },
        data: { invalidatedAt: at, invalidationReason: why },
      });
      await this.deps.audit.record(ctx, {
        action: 'signature_invalidated',
        entity: { module: 'm0', type: 'signature', id: s.id as UUID },
        before: { invalidatedAt: null },
        after: { invalidatedAt: at.toISOString(), documentVersionId },
        reason: why,
      });
    }
    // Les étapes signées redeviennent en attente : la version apparaît non signée (REQ-M0-030).
    await tx.signatureStep.updateMany({
      where: { signatureId: { in: active.map((s) => s.id) } },
      data: { status: 'pending', signatureId: null },
    });
    await this.deps.events.publish(ctx, coreSignatureInvalidated, {
      documentVersionId,
      count: active.length,
      reason: why.slice(0, 500),
    });
    return active.length;
  }
}

/** Vue d'une signature. */
export function toView(row: Signature): SignatureView {
  return {
    id: row.id as UUID,
    signerUserId: row.signerUserId as UUID,
    signerPrintedName: row.signerPrintedName,
    ...(row.signerTitle ? { signerTitle: row.signerTitle } : {}),
    meaning: row.meaning,
    statement: { fr: row.meaningStatementFr, en: row.meaningStatementEn },
    signedAt: row.signedAt.toISOString(),
    signedHash: row.signedHash,
    ...(row.reason ? { reason: row.reason } : {}),
    ...(row.reason && row.reasonRecordOnly ? { reasonRecordOnly: true } : {}),
    ...(row.invalidatedAt ? { invalidatedAt: row.invalidatedAt.toISOString() } : {}),
  };
}
