/**
 * Déclaration d'équivalence de la signature électronique (REQ-M0-026, REQ-M0-029 ; M0 P1.2 ;
 * `POST /me/esign-declaration`) : acceptée **après réauthentification** (OIDC `prompt=login`,
 * MFA, `auth_time` ≤ 120 s), une fois par utilisateur puis à chaque nouvelle version. Elle est
 * exigée avant la première signature (`PrismaEsignService`).
 *
 * Parcours : `beginReauth` → IdP → `confirmReauth` (jeton vérifié, preuve fraîche gardée au plus
 * 120 s à compter de `auth_time`) → `accept({declarationVersion})` consomme la preuve, met à jour
 * `users.esign_declaration_*` (audit `update`) et publie `core.user.esign_declaration_accepted`.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  ESIGN_MAX_AUTH_AGE_SECONDS,
  coreUserEsignDeclarationAccepted,
  type AuditService,
  type EventBus,
  type IsoInstant,
  type RequestContext,
  type SettingsService,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import { recordAuthEvent } from '@biovigil/identity/oidc';
import type { PrismaClient, User } from '@prisma/client';
import { verifyFreshIdentity } from './freshness.js';
import { sha256Hex, type ReauthCompletion, type ReauthCoordinator } from './reauth.js';
import type { RedisLikeClient } from './reauth.js';
import { DEFAULT_CHALLENGE_TTL_SECONDS } from './service.js';
import { ESIGN_DECLARATION, type EsignDeclaration } from './statements.js';

/** Preuve de réauthentification fraîche en vue de la déclaration. */
export interface ReauthStamp {
  userId: string;
  /** `auth_time` du jeton (ms epoch). */
  authTime: number;
}

/** Stockage des preuves (usage unique). */
export interface ReauthStampStore {
  put(stamp: ReauthStamp, ttlMs: number): Promise<void>;
  take(userId: string): Promise<ReauthStamp | undefined>;
}

/** Preuves en mémoire. */
export class InMemoryReauthStampStore implements ReauthStampStore {
  private readonly items = new Map<string, { stamp: ReauthStamp; until: number }>();

  constructor(private readonly now: () => Date = () => new Date()) {}

  async put(stamp: ReauthStamp, ttlMs: number) {
    this.items.set(stamp.userId, { stamp: { ...stamp }, until: this.now().getTime() + ttlMs });
  }

  async take(userId: string) {
    const item = this.items.get(userId);
    this.items.delete(userId);
    return item && item.until >= this.now().getTime() ? item.stamp : undefined;
  }
}

/** Preuves dans Redis (`GETDEL`, expiration). */
export class RedisReauthStampStore implements ReauthStampStore {
  constructor(
    private readonly redis: RedisLikeClient,
    private readonly prefix = 'biovigil:esign:declaration:',
  ) {}

  private key(userId: string) {
    return `${this.prefix}${sha256Hex(userId)}`;
  }

  async put(stamp: ReauthStamp, ttlMs: number) {
    await this.redis.set(this.key(stamp.userId), JSON.stringify(stamp), 'PX', Math.max(1, ttlMs));
  }

  async take(userId: string) {
    const raw = await this.redis.getdel(this.key(userId));
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as ReauthStamp;
    } catch {
      return undefined;
    }
  }
}

/** Dépendances. */
export interface EsignDeclarationServiceDeps {
  db: PrismaClient;
  audit: AuditService;
  events: EventBus;
  reauth: ReauthCoordinator;
  stamps?: ReauthStampStore;
  settings?: Pick<SettingsService, 'get'>;
  declaration?: EsignDeclaration;
  now?: () => Date;
}

/** Service de la déclaration de signature. */
export class EsignDeclarationService {
  private readonly now: () => Date;
  private readonly stamps: ReauthStampStore;

  constructor(private readonly deps: EsignDeclarationServiceDeps) {
    this.now = deps.now ?? (() => new Date());
    this.stamps = deps.stamps ?? new InMemoryReauthStampStore(this.now);
  }

  /** Déclaration en vigueur (texte FR/EN et version). */
  current(): EsignDeclaration {
    return this.deps.declaration ?? ESIGN_DECLARATION;
  }

  private async user(ctx: RequestContext): Promise<User> {
    if (ctx?.actor?.kind !== 'user' || ctx.actor.onBehalfOf !== undefined) {
      throw new BiovigilError('FORBIDDEN', 'esign.errors.service_account_cannot_sign');
    }
    const user = await this.deps.db.user.findUnique({ where: { id: ctx.actor.id } });
    if (!user || user.isServiceAccount) {
      throw new BiovigilError('FORBIDDEN', 'esign.errors.service_account_cannot_sign');
    }
    if (user.status !== 'active' && user.status !== 'pending_activation') {
      throw new BiovigilError('FORBIDDEN', 'esign.errors.account_inactive');
    }
    return user;
  }

  private async maxAuthAge(): Promise<number> {
    const v = await this.deps.settings?.get('esign.max_auth_age_seconds').catch(() => undefined);
    return typeof v === 'number' && v > 0
      ? Math.min(v, ESIGN_MAX_AUTH_AGE_SECONDS)
      : ESIGN_MAX_AUTH_AGE_SECONDS;
  }

  /** Démarre la réauthentification préalable à l'acceptation. */
  async beginReauth(ctx: RequestContext): Promise<{ reauthUrl: string; expiresAt: IsoInstant }> {
    const user = await this.user(ctx);
    const expiresAt = new Date(this.now().getTime() + DEFAULT_CHALLENGE_TTL_SECONDS * 1000);
    const start = await this.deps.reauth.begin({
      userId: user.id as UUID,
      purpose: 'declaration',
      expiresAt,
    });
    return { reauthUrl: start.url, expiresAt: expiresAt.toISOString() };
  }

  /** Vérifie le jeton de la réauthentification et garde une preuve fraîche (usage unique). */
  async confirmReauth(
    ctx: RequestContext,
    completion: ReauthCompletion,
  ): Promise<{ reauthenticatedUntil: IsoInstant }> {
    if (completion.purpose !== 'declaration') {
      throw new BiovigilError('VALIDATION', 'esign.errors.reauth_purpose');
    }
    const user = await this.user(ctx);
    const now = this.now();
    const maxAge = await this.maxAuthAge();
    const fresh = await verifyFreshIdentity(this.deps.reauth, {
      idToken: completion.idToken,
      nonce: completion.nonce,
      user,
      maxAgeSeconds: maxAge,
      now,
    });
    await recordAuthEvent(this.deps.db, {
      type: fresh.ok
        ? 'reauth_success'
        : fresh.reason === 'mfa_missing'
          ? 'mfa_missing'
          : 'reauth_failure',
      at: now,
      userId: user.id,
      ...(ctx.actor.sessionId ? { sessionId: ctx.actor.sessionId } : {}),
      detail: { purpose: 'esign_declaration', ...(fresh.ok ? {} : { reason: fresh.reason }) },
    });
    if (!fresh.ok) {
      throw new BiovigilError('REAUTH_FAILED', 'esign.errors.reauth_failed', {
        reason: fresh.reason,
      });
    }
    const until = fresh.identity.authTime.getTime() + maxAge * 1000;
    await this.stamps.put(
      { userId: user.id, authTime: fresh.identity.authTime.getTime() },
      Math.max(1, until - now.getTime()),
    );
    return { reauthenticatedUntil: new Date(until).toISOString() };
  }

  /** Accepte la déclaration en vigueur (après réauthentification fraîche). */
  async accept(
    ctx: RequestContext,
    input: { declarationVersion: string },
  ): Promise<{ acceptedAt: IsoInstant }> {
    const user = await this.user(ctx);
    const declaration = this.current();
    if (input.declarationVersion !== declaration.version) {
      throw new BiovigilError('VALIDATION', 'esign.errors.declaration_version', {
        expected: declaration.version,
      });
    }
    const now = this.now();
    const stamp = await this.stamps.take(user.id);
    const maxAge = await this.maxAuthAge();
    if (!stamp || now.getTime() - stamp.authTime > maxAge * 1000) {
      throw new BiovigilError('REAUTH_REQUIRED', 'esign.errors.declaration_reauth_required');
    }
    await this.deps.db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { esignDeclarationVersion: declaration.version, esignDeclarationAcceptedAt: now },
      });
      const tctx = { ...ctx, tx: tx as unknown as TxClient };
      await this.deps.audit.record(tctx, {
        action: 'update',
        entity: { module: 'm0', type: 'user', id: user.id as UUID },
        before: {
          esignDeclarationVersion: user.esignDeclarationVersion,
          esignDeclarationAcceptedAt: user.esignDeclarationAcceptedAt?.toISOString() ?? null,
        },
        after: {
          esignDeclarationVersion: declaration.version,
          esignDeclarationAcceptedAt: now.toISOString(),
        },
        reason: 'Acceptation de la déclaration de signature électronique',
        metadata: { authTime: new Date(stamp.authTime).toISOString() },
      });
      await this.deps.events.publish(tctx, coreUserEsignDeclarationAccepted, {
        userId: user.id as UUID,
        declarationVersion: declaration.version,
      });
    });
    return { acceptedAt: now.toISOString() };
  }
}
