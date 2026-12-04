/**
 * Simulacre en mémoire d'`EsignService` (M0 §2.4, §7.1.5 ; DC-M0-ESIGN) :
 *
 * - défi à usage unique qui fige le hachage de la cible (version gelée, ou instantané
 *   canonicalisé JCS côté serveur) et renvoie l'URL de réauthentification (`prompt=login`, MFA) ;
 * - signature sur présentation d'un faux jeton OIDC ({@link FakeOidcProvider}) : émetteur,
 *   audience, `nonce`, identité (`sub`/`oid`), MFA (`amr`) et `auth_time` ≤ 120 s (paramètre
 *   `esign.max_auth_age_seconds`) ;
 * - refus des comptes de service, des actions « pour le compte de », et (flag
 *   `sod.admin_cannot_sign`) des administrateurs ;
 * - une seule signature `submitted` valide par cible (INT-04) ;
 * - chaque signature est auditée (`sign`) et publiée (`core.signature.applied`) dans la
 *   transaction de l'appelant.
 *
 * @packageDocumentation
 */
import {
  coreSignatureApplied,
  coreSignatureInvalidated,
  createChallengeInputSchema,
  signInputSchema,
  type CreateChallengeInput,
  type DocumentVersionStatus,
  type EntityRef,
  type EsignService,
  type JsonValue,
  type RequestContext,
  type SignatureChallenge,
  type SignatureMeaning,
  type SignatureVerification,
  type SignatureView,
  type SignInput,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { canonicalize, sha256Hex } from '../core/jcs.js';
import {
  fail,
  m0Ref,
  parseOrFail,
  requireReason,
  resolveKit,
  sameEntity,
  type BusinessKit,
  type BusinessMockOptions,
} from '../business-support.js';
import { decodeFakeIdToken, FAKE_OIDC_AUDIENCE, FAKE_OIDC_ISSUER } from './fake-oidc.js';

/** Énoncés synthétiques des significations (FR/EN). */
export const SIGNATURE_STATEMENTS: Readonly<Record<SignatureMeaning, { fr: string; en: string }>> =
  {
    authored: { fr: 'Je suis l’auteur de ce document.', en: 'I am the author of this document.' },
    reviewed: { fr: 'J’ai revu ce document.', en: 'I have reviewed this document.' },
    approved: { fr: 'J’approuve ce contenu.', en: 'I approve this content.' },
    submitted: {
      fr: 'Je soumets ce contenu à l’autorité.',
      en: 'I submit this content to the authority.',
    },
    acknowledged: {
      fr: 'J’ai lu et compris ce document.',
      en: 'I have read and understood this document.',
    },
    witnessed: { fr: 'J’ai été témoin de cette opération.', en: 'I witnessed this operation.' },
  };

/** Cibles « version de document », fournies par le simulacre de documents. */
export interface DocumentSignatureTargets {
  /** Hachage figé d'une version (défini dès `in_review`). */
  versionHash(versionId: UUID): string | undefined;
  versionStatus(versionId: UUID): DocumentVersionStatus | undefined;
  /** Contrôles avant signature (étape attendue, séparation des tâches) ; lève si refusé. */
  assertCanSign?(ctx: RequestContext, versionId: UUID, meaning: SignatureMeaning): Promise<void>;
  onSignatureApplied?(ctx: TxRequestContext, versionId: UUID, signatureId: UUID): Promise<unknown>;
}

/** Options du simulacre. */
export interface InMemoryEsignOptions extends BusinessMockOptions {
  /** Remplace le paramètre `esign.challenge_ttl_seconds`. */
  challengeTtlSeconds?: number;
  /** Remplace le paramètre `esign.max_auth_age_seconds` (120 s). */
  maxAuthAgeSeconds?: number;
}

type TargetRecord =
  | { kind: 'document_version'; versionId: UUID }
  | { kind: 'entity_snapshot'; snapshotId: UUID; entity: EntityRef };

interface ChallengeRecord {
  challenge: SignatureChallenge;
  userId: UUID;
  nonce: string;
  target: TargetRecord;
  stepId?: UUID;
  used: boolean;
}

interface SignatureRecord {
  view: SignatureView;
  target: TargetRecord;
}

function targetId(t: TargetRecord): UUID {
  return t.kind === 'document_version' ? t.versionId : t.snapshotId;
}

function sameTarget(a: TargetRecord, b: TargetRecord): boolean {
  if (a.kind === 'document_version' && b.kind === 'document_version') {
    return a.versionId === b.versionId;
  }
  if (a.kind === 'entity_snapshot' && b.kind === 'entity_snapshot') {
    return sameEntity(a.entity, b.entity);
  }
  return false;
}

/** Simulacre d'`EsignService`. */
export class InMemoryEsignService implements EsignService {
  readonly kit: BusinessKit;
  private readonly challenges = new Map<UUID, ChallengeRecord>();
  private readonly signatures = new Map<UUID, SignatureRecord>();
  private readonly snapshots = new Map<UUID, { entity: EntityRef; hash: string }>();
  private documents: DocumentSignatureTargets | undefined;

  constructor(private readonly options: InMemoryEsignOptions = {}) {
    this.kit = resolveKit(options);
  }

  /** Branche le simulacre de documents (cibles `document_version`). */
  attachDocuments(documents: DocumentSignatureTargets): void {
    this.documents = documents;
  }

  // ───── outils de test et de contrôle croisé ─────

  /** Signature par identifiant (copie). */
  getSignature(id: UUID): SignatureView | undefined {
    const s = this.signatures.get(id)?.view;
    return s ? { ...s } : undefined;
  }

  /** Cible d'une signature (`document_version` ou entité de l'instantané). */
  targetOf(
    signatureId: UUID,
  ):
    | { kind: 'document_version'; versionId: UUID }
    | { kind: 'entity_snapshot'; entity: EntityRef }
    | undefined {
    const t = this.signatures.get(signatureId)?.target;
    if (!t) return undefined;
    return t.kind === 'document_version'
      ? { kind: 'document_version', versionId: t.versionId }
      : { kind: 'entity_snapshot', entity: { ...t.entity } };
  }

  /** Identifiant d'instantané d'un défi `entity_snapshot`. */
  snapshotIdOfChallenge(challengeId: UUID): UUID | undefined {
    const t = this.challenges.get(challengeId)?.target;
    return t?.kind === 'entity_snapshot' ? t.snapshotId : undefined;
  }

  /** Nonce attendu pour un défi (l'IdP de test le renvoie dans le jeton). */
  nonceOf(challengeId: UUID): string | undefined {
    return this.challenges.get(challengeId)?.nonce;
  }

  /** Signatures d'une cible (synchrone, utilisée par le simulacre de documents). */
  listSync(target: { documentVersionId?: UUID; snapshotId?: UUID }): SignatureView[] {
    return [...this.signatures.values()]
      .filter((s) =>
        s.target.kind === 'document_version'
          ? s.target.versionId === target.documentVersionId
          : s.target.snapshotId === target.snapshotId,
      )
      .map((s) => ({ ...s.view }));
  }

  // ───── contrôles ─────

  private async ttlSeconds(): Promise<number> {
    return (
      this.options.challengeTtlSeconds ?? this.kit.core.settings.get('esign.challenge_ttl_seconds')
    );
  }

  private async maxAuthAge(): Promise<number> {
    return (
      this.options.maxAuthAgeSeconds ?? this.kit.core.settings.get('esign.max_auth_age_seconds')
    );
  }

  /** Seul un utilisateur humain signe, en son nom propre (aucun compte de service). */
  private async assertHumanSigner(ctx: RequestContext): Promise<void> {
    if (ctx.actor.kind !== 'user' || ctx.actor.onBehalfOf !== undefined) {
      fail('FORBIDDEN', 'esign.errors.service_account_cannot_sign', { actorKind: ctx.actor.kind });
    }
    if (
      ctx.actor.roles.includes('admin_system') &&
      (await this.kit.core.settings.flag('sod.admin_cannot_sign'))
    ) {
      fail('FORBIDDEN', 'esign.errors.admin_cannot_sign');
    }
  }

  /** Une seule signature `submitted` valide par cible (INT-04). */
  private assertSingleSubmitted(meaning: SignatureMeaning, target: TargetRecord): void {
    if (meaning !== 'submitted') return;
    const exists = [...this.signatures.values()].some(
      (s) =>
        s.view.meaning === 'submitted' && !s.view.invalidatedAt && sameTarget(s.target, target),
    );
    if (exists) fail('CONFLICT', 'esign.errors.submitted_signature_exists');
  }

  private currentHash(t: TargetRecord): string | undefined {
    return t.kind === 'document_version'
      ? this.documents?.versionHash(t.versionId)
      : this.snapshots.get(t.snapshotId)?.hash;
  }

  // ───── service ─────

  async createChallenge(
    ctx: RequestContext,
    input: CreateChallengeInput,
  ): Promise<SignatureChallenge> {
    const parsed = parseOrFail(createChallengeInputSchema, input);
    await this.assertHumanSigner(ctx);
    let targetHash: string;
    let target: TargetRecord;
    if (parsed.target.kind === 'document_version') {
      const versionId = parsed.target.documentVersionId;
      if (!this.documents?.versionStatus(versionId)) {
        fail('NOT_FOUND', 'esign.errors.target_not_found', { versionId });
      }
      const hash = this.documents.versionHash(versionId);
      if (!hash) fail('INVALID_STATE', 'esign.errors.target_not_frozen', { versionId });
      await this.documents.assertCanSign?.(ctx, versionId, parsed.meaning);
      targetHash = hash;
      target = { kind: 'document_version', versionId };
    } else {
      // Instantané canonicalisé côté serveur (JCS) puis haché ; seul le hachage est conservé.
      const entity = parsed.target.entity;
      targetHash = sha256Hex(
        canonicalize({ entity: { ...entity }, snapshot: parsed.target.snapshot as JsonValue }),
      );
      const snapshotId = this.kit.id();
      this.snapshots.set(snapshotId, { entity: { ...entity }, hash: targetHash });
      target = { kind: 'entity_snapshot', snapshotId, entity: { ...entity } };
    }
    this.assertSingleSubmitted(parsed.meaning, target);
    const challengeId = this.kit.id();
    const nonce = sha256Hex(`${challengeId}:${ctx.actor.id}`).slice(0, 32);
    const ttl = await this.ttlSeconds();
    const challenge: SignatureChallenge = {
      challengeId,
      targetHash,
      meaning: parsed.meaning,
      statement: { ...SIGNATURE_STATEMENTS[parsed.meaning] },
      expiresAt: new Date(this.kit.clock.now().getTime() + ttl * 1000).toISOString(),
      reauthUrl:
        `${FAKE_OIDC_ISSUER}/authorize?client_id=${FAKE_OIDC_AUDIENCE}` +
        `&prompt=login&max_age=0&acr_values=mfa&nonce=${nonce}&state=${challengeId}`,
    };
    this.challenges.set(challengeId, {
      challenge,
      userId: ctx.actor.id,
      nonce,
      target,
      ...(parsed.stepId ? { stepId: parsed.stepId } : {}),
      used: false,
    });
    return { ...challenge, statement: { ...challenge.statement } };
  }

  async sign(ctx: RequestContext, input: SignInput): Promise<SignatureView> {
    const parsed = parseOrFail(signInputSchema, input);
    await this.assertHumanSigner(ctx);
    const record = this.challenges.get(parsed.challengeId);
    if (!record) fail('NOT_FOUND', 'esign.errors.challenge_not_found');
    const nowMs = this.kit.clock.now().getTime();
    if (record.used) fail('INVALID_STATE', 'esign.errors.challenge_used');
    if (Date.parse(record.challenge.expiresAt) < nowMs) {
      fail('REAUTH_REQUIRED', 'esign.errors.challenge_expired');
    }
    if (record.userId !== ctx.actor.id) fail('FORBIDDEN', 'esign.errors.challenge_owner');
    const claims = decodeFakeIdToken(parsed.idToken);
    if (!claims) fail('REAUTH_FAILED', 'esign.errors.token_invalid');
    if (claims.iss !== FAKE_OIDC_ISSUER || claims.aud !== FAKE_OIDC_AUDIENCE) {
      fail('REAUTH_FAILED', 'esign.errors.token_issuer');
    }
    if (typeof claims.exp !== 'number' || claims.exp * 1000 < nowMs) {
      fail('REAUTH_FAILED', 'esign.errors.token_expired');
    }
    if (claims.nonce !== record.nonce) fail('REAUTH_FAILED', 'esign.errors.nonce_mismatch');
    if (claims.sub !== ctx.actor.id || (claims.oid !== undefined && claims.oid !== ctx.actor.id)) {
      fail('REAUTH_FAILED', 'esign.errors.identity_mismatch');
    }
    if (!Array.isArray(claims.amr) || !claims.amr.includes('mfa')) {
      fail('REAUTH_FAILED', 'esign.errors.mfa_required');
    }
    const maxAge = await this.maxAuthAge();
    const age = Math.floor(nowMs / 1000) - claims.auth_time;
    if (!(typeof claims.auth_time === 'number' && age >= 0 && age <= maxAge)) {
      fail('REAUTH_FAILED', 'esign.errors.auth_too_old', { max: maxAge });
    }
    if (this.currentHash(record.target) !== record.challenge.targetHash) {
      fail('HASH_MISMATCH', 'esign.errors.target_changed');
    }
    if (record.target.kind === 'document_version') {
      await this.documents?.assertCanSign?.(ctx, record.target.versionId, record.challenge.meaning);
    }
    this.assertSingleSubmitted(record.challenge.meaning, record.target);

    return this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, record);
      record.used = true;
      const id = this.kit.id();
      const reason = parsed.reason?.trim();
      const reasonRecordOnly = Boolean(reason && parsed.reasonRecordOnly);
      const printed = this.kit.core.authz.user(ctx.actor.id)?.displayName ?? claims.name;
      const view: SignatureView = {
        id,
        signerUserId: ctx.actor.id,
        signerPrintedName: printed,
        meaning: record.challenge.meaning,
        statement: { ...record.challenge.statement },
        signedAt: new Date(nowMs).toISOString(),
        signedHash: record.challenge.targetHash,
        ...(reason ? { reason } : {}),
        ...(reasonRecordOnly ? { reasonRecordOnly } : {}),
      };
      this.signatures.set(id, { view, target: record.target });
      this.kit.onRollback(tctx, () => this.signatures.delete(id));
      await this.kit.audit(tctx, {
        action: 'sign',
        entity: m0Ref('signature', id),
        after: {
          meaning: view.meaning,
          signedHash: view.signedHash,
          targetKind: record.target.kind,
          targetId: targetId(record.target),
          authTime: new Date(claims.auth_time * 1000).toISOString(),
          ...(reason ? { reason } : {}),
          ...(reasonRecordOnly ? { reasonRecordOnly } : {}),
        },
      });
      await this.kit.publish(tctx, coreSignatureApplied, {
        signatureId: id,
        target: { kind: record.target.kind, id: targetId(record.target) },
        meaning: view.meaning,
        signerUserId: view.signerUserId,
        signedAt: view.signedAt,
        signedHash: view.signedHash,
      });
      if (record.target.kind === 'document_version') {
        await this.documents?.onSignatureApplied?.(tctx, record.target.versionId, id);
      }
      return { ...view, statement: { ...view.statement } };
    });
  }

  async verify(signatureId: UUID): Promise<SignatureVerification> {
    const record = this.signatures.get(signatureId);
    if (!record) fail('NOT_FOUND', 'esign.errors.signature_not_found');
    const hashMatches = this.currentHash(record.target) === record.view.signedHash;
    const chain = await this.kit.core.audit.verifyChain();
    return {
      valid: hashMatches && chain.ok && record.view.invalidatedAt === undefined,
      hashMatches,
      auditChainOk: chain.ok,
      signer: record.view.signerPrintedName,
      signedAt: record.view.signedAt,
    };
  }

  async listForTarget(target: {
    documentVersionId?: UUID;
    snapshotId?: UUID;
  }): Promise<SignatureView[]> {
    return this.listSync(target);
  }

  async invalidateForVersion(
    ctx: RequestContext & { tx: TxClient },
    documentVersionId: UUID,
    reason: string,
  ): Promise<number> {
    const why = requireReason(reason);
    const status = this.documents?.versionStatus(documentVersionId);
    if (status !== 'in_review' && status !== 'draft') {
      fail('INVALID_STATE', 'esign.errors.cannot_invalidate', { status: status ?? 'unknown' });
    }
    return this.kit.run(ctx, async (tctx) => {
      const at = this.kit.now();
      let n = 0;
      for (const s of this.signatures.values()) {
        if (s.target.kind !== 'document_version' || s.target.versionId !== documentVersionId) {
          continue;
        }
        if (s.view.invalidatedAt) continue;
        this.kit.stage(tctx, s.view);
        s.view.invalidatedAt = at;
        n += 1;
        await this.kit.audit(tctx, {
          action: 'signature_invalidated',
          entity: m0Ref('signature', s.view.id),
          before: { invalidatedAt: null },
          after: { invalidatedAt: at },
          reason: why,
        });
      }
      if (n > 0) {
        await this.kit.publish(tctx, coreSignatureInvalidated, {
          documentVersionId,
          count: n,
          reason: why.slice(0, 500),
        });
      }
      return n;
    });
  }
}
