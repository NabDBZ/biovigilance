/**
 * Connexion OIDC (M0 P1, §7.2 ; lot M0-11 ; REQ-M0-009, 013, 015) : démarrage (état, nonce, PKCE),
 * retour (vérifications, MFA obligatoire, provisionnement au premier login à l'état
 * `pending_activation` sans rôle, refus d'un compte suspendu, désactivé ou expiré), sessions
 * (rotation du jeton, expiration), déconnexion et journal `auth_events`.
 *
 * @packageDocumentation
 */
import {
  coreUserLoggedIn,
  coreUserProvisioned,
  type Actor,
  type AuditService,
  type EventBus,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import type { PrismaClient, User } from '@prisma/client';
import type { PrismaAuthzService } from '../authz/prisma-authz.service.js';
import {
  recordAuthEvent,
  subjectHash,
  type AuthEventKind,
  type RequestMeta,
} from './auth-events.js';
import { safeEqual } from './pkce.js';
import type { SessionRecord, SessionStore } from './session-store.js';
import { OidcError, type IdentityProvider, type VerifiedIdentity } from './types.js';

/** Motifs de refus de connexion (renvoyés à l'interface comme codes). */
export type LoginFailureReason =
  | OidcError['reason']
  | 'mfa_missing'
  | 'account_disabled'
  | 'account_conflict'
  | 'profile_incomplete'
  | 'provisioning_unavailable'
  | 'account_locked';

/** Résultat du retour OIDC. */
export type LoginResult =
  | { ok: true; token: string; session: SessionRecord; returnTo: string; provisioned: boolean }
  | { ok: false; reason: LoginFailureReason };

/** Options. */
export interface OidcLoginOptions {
  /** URL de retour enregistrée auprès de l'IdP (`…/api/v1/m0/auth/callback`). */
  redirectUri: string;
  /** MFA obligatoire pour tout compte humain (REQ-M0-009) ; défaut : oui. */
  requireMfa?: boolean;
  /** Rotation du jeton de session (défaut 10 min). */
  rotateAfterMs?: number;
  /** Inactivité maximale (défaut 15 min, REQ-M0-014 ; paramétrable au lot M0-12). */
  idleTimeoutMs?: number;
  /** Durée maximale absolue d'une session (défaut 12 h). */
  absoluteTimeoutMs?: number;
  /** Clé HMAC des identifiants inconnus du journal (secret `@biovigil/config`). */
  subjectHashKey?: string;
  /**
   * Inactivité maximale lue à chaque requête, en ms (paramètre `session.idle_timeout_minutes`,
   * lot M0-12) ; prioritaire sur `idleTimeoutMs`.
   */
  idleTimeout?: () => Promise<number>;
  /** Verrouillage après échecs (lot M0-12 : 5 échecs en 15 min, `@biovigil/identity/session`). */
  lockout?: LoginLockoutHook;
}

/** Verrouillage des connexions (implémentations : `@biovigil/identity/session`). */
export interface LoginLockoutHook {
  lockedUntil(key: string): Promise<Date | undefined>;
  registerFailure(key: string): Promise<{ failures: number; lockedUntil?: Date }>;
  reset(key: string): Promise<void>;
}

/** Dépendances. */
export interface OidcLoginDeps {
  db: PrismaClient;
  provider: IdentityProvider;
  sessions: SessionStore;
  authz: PrismaAuthzService;
  /** Obligatoire pour provisionner un compte (aucune écriture réglementée sans audit). */
  audit?: AuditService;
  events?: EventBus;
  now?: () => Date;
  options: OidcLoginOptions;
}

/** Résultat de l'authentification d'une requête par sa session. */
export interface SessionAuthentication {
  actor?: Actor;
  session?: SessionRecord;
  /** Nouveau jeton à poser dans le cookie (rotation). */
  rotatedToken?: string;
  /** Session fermée (expiration ou compte désactivé) : effacer le cookie. */
  ended?: boolean;
}

/** `returnTo` sûr : chemin local seulement (pas de redirection ouverte). */
export function safeReturnTo(raw: unknown): string {
  return typeof raw === 'string' && /^\/(?![/\\])[\x21-\x7e]*$/.test(raw) && raw.length <= 500
    ? raw
    : '/';
}

/** Service de connexion OIDC. */
export class OidcLoginService {
  private readonly now: () => Date;
  private readonly o: Required<
    Omit<OidcLoginOptions, 'subjectHashKey' | 'idleTimeout' | 'lockout'>
  > &
    Pick<OidcLoginOptions, 'subjectHashKey' | 'idleTimeout' | 'lockout'>;

  constructor(private readonly deps: OidcLoginDeps) {
    this.now = deps.now ?? (() => new Date());
    this.o = {
      requireMfa: true,
      rotateAfterMs: 10 * 60_000,
      idleTimeoutMs: 15 * 60_000,
      absoluteTimeoutMs: 12 * 3_600_000,
      ...deps.options,
    };
  }

  /** Démarre la connexion : URL de l'IdP et état à lier au navigateur (cookie). */
  async beginLogin(input: { returnTo?: unknown }): Promise<{ url: string; state: string }> {
    const request = await this.deps.provider.createAuthorizationRequest({
      redirectUri: this.o.redirectUri,
      purpose: 'login',
    });
    await this.deps.sessions.savePending({ ...request, returnTo: safeReturnTo(input.returnTo) });
    return { url: request.url, state: request.state };
  }

  private async log(
    kind: AuthEventKind,
    meta: RequestMeta,
    extra: Omit<Parameters<typeof recordAuthEvent>[1], 'type' | 'at' | keyof RequestMeta> = {},
  ) {
    await recordAuthEvent(this.deps.db, { type: kind, at: this.now(), ...meta, ...extra });
  }

  private async fail(
    reason: LoginFailureReason,
    meta: RequestMeta,
    who: { userId?: string; identity?: VerifiedIdentity } = {},
    kind: AuthEventKind = 'login_failure',
  ): Promise<LoginResult> {
    const key = this.lockoutKey(who);
    // Un refus pour verrouillage n'est pas un nouvel échec (le verrou n'est pas prolongé).
    const outcome =
      key && this.o.lockout && reason !== 'account_locked'
        ? await this.o.lockout.registerFailure(key)
        : undefined;
    await this.log(kind, meta, {
      ...(who.userId ? { userId: who.userId } : {}),
      ...(!who.userId && who.identity
        ? {
            subjectHash: subjectHash(
              who.identity.issuer,
              who.identity.subject,
              this.o.subjectHashKey,
            ),
          }
        : {}),
      detail: {
        reason,
        ...(outcome ? { failures: outcome.failures } : {}),
        ...(outcome?.lockedUntil ? { lockedUntil: outcome.lockedUntil.toISOString() } : {}),
      },
    });
    return { ok: false, reason };
  }

  /** Clé du verrouillage : utilisateur connu, sinon empreinte de l'identifiant IdP (sans PII). */
  private lockoutKey(who: { userId?: string; identity?: VerifiedIdentity }): string | undefined {
    if (who.userId) return `user:${who.userId}`;
    if (who.identity) {
      return `subject:${subjectHash(who.identity.issuer, who.identity.subject, this.o.subjectHashKey)}`;
    }
    return undefined;
  }

  /** Retour de l'IdP. `browserState` est l'état lu dans le cookie lié au navigateur. */
  async completeLogin(input: {
    state?: string;
    code?: string;
    error?: string;
    browserState?: string;
    meta: RequestMeta;
  }): Promise<LoginResult> {
    const { meta } = input;
    if (!input.state || !input.browserState || !safeEqual(input.state, input.browserState)) {
      return this.fail('state_invalid', meta);
    }
    const pending = await this.deps.sessions.takePending(input.state);
    if (!pending) return this.fail('state_invalid', meta);
    if (input.error || !input.code) return this.fail('idp_error', meta);
    let identity: VerifiedIdentity;
    try {
      identity = await this.deps.provider.exchangeCode({ code: input.code, request: pending });
    } catch (e) {
      return this.fail(e instanceof OidcError ? e.reason : 'token_exchange_failed', meta);
    }
    const { db } = this.deps;
    let user = await db.user.findUnique({
      where: {
        oidcIssuer_oidcSubject: { oidcIssuer: identity.issuer, oidcSubject: identity.subject },
      },
    });
    const lockKey = this.lockoutKey(user ? { userId: user.id } : { identity });
    if (lockKey && this.o.lockout && (await this.o.lockout.lockedUntil(lockKey))) {
      return this.fail('account_locked', meta, { ...(user ? { userId: user.id } : {}), identity });
    }
    if (this.o.requireMfa && !identity.mfa) {
      return this.fail(
        'mfa_missing',
        meta,
        { ...(user ? { userId: user.id } : {}), identity },
        'mfa_missing',
      );
    }
    let provisioned = false;
    if (!user) {
      const created = await this.provision(identity);
      if (typeof created === 'string') return this.fail(created, meta, { identity });
      user = created;
      provisioned = true;
    }
    if (!this.accountUsable(user)) return this.fail('account_disabled', meta, { userId: user.id });

    if (this.o.lockout) await this.o.lockout.reset(`user:${user.id}`);
    const at = this.now();
    const { token, session } = await this.deps.sessions.create({
      userId: user.id,
      issuer: identity.issuer,
      subject: identity.subject,
      createdAt: at,
      lastSeenAt: at,
      rotatedAt: at,
      authTime: identity.authTime,
      amr: identity.amr,
      mfa: identity.mfa,
      ...(identity.idpSessionId ? { idpSessionId: identity.idpSessionId } : {}),
    });
    const userId = user.id;
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { lastLoginAt: at } });
      await recordAuthEvent(tx, {
        type: 'login_success',
        at,
        ...meta,
        userId,
        sessionId: session.id,
        detail: { mfa: identity.mfa, amr: identity.amr.slice(0, 10), provisioned },
      });
      if (this.deps.events) {
        await this.deps.events.publish(
          { ...systemCtx(userId, session.id), tx: tx as unknown as TxClient },
          coreUserLoggedIn,
          { userId: userId as UUID, sessionId: session.id, mfa: identity.mfa },
        );
      }
    });
    return { ok: true, token, session, returnTo: pending.returnTo, provisioned };
  }

  private accountUsable(user: User): boolean {
    const now = this.now();
    if (user.isServiceAccount) return false;
    if (user.status !== 'active' && user.status !== 'pending_activation') return false;
    if (user.deactivatedAt && user.deactivatedAt <= now) return false;
    if (user.accessExpiresAt && user.accessExpiresAt <= now) return false;
    return true;
  }

  /** Premier login : compte `pending_activation`, sans rôle (M0 P1.1), audité. */
  private async provision(identity: VerifiedIdentity): Promise<User | LoginFailureReason> {
    const { db, audit } = this.deps;
    if (!audit) return 'provisioning_unavailable';
    if (!identity.email || !identity.displayName) return 'profile_incomplete';
    const email = identity.email;
    const displayName = identity.displayName;
    if (await db.user.findUnique({ where: { email } })) return 'account_conflict';
    return db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          oidcIssuer: identity.issuer,
          oidcSubject: identity.subject,
          email,
          displayName,
          status: 'pending_activation',
        },
      });
      const ctx = { ...systemCtx(user.id), tx: tx as unknown as TxClient };
      await audit.record(ctx, {
        action: 'create',
        entity: { module: 'm0', type: 'user', id: user.id as UUID },
        after: { id: user.id, email, displayName, status: user.status, isServiceAccount: false },
        metadata: { source: 'oidc_first_login', provider: this.deps.provider.name },
      });
      if (this.deps.events) {
        await this.deps.events.publish(ctx, coreUserProvisioned, {
          userId: user.id as UUID,
          isServiceAccount: false,
        });
      }
      return user;
    });
  }

  /** Authentifie une requête par le jeton de son cookie de session. */
  async authenticate(
    token: string | undefined,
    meta: RequestMeta = {},
  ): Promise<SessionAuthentication> {
    if (!token) return {};
    const { sessions, db } = this.deps;
    const session = await sessions.find(token);
    if (!session) return { ended: true };
    const now = this.now();
    const idleMs = this.o.idleTimeout ? await this.o.idleTimeout() : this.o.idleTimeoutMs;
    const idle = now.getTime() - session.lastSeenAt.getTime() > idleMs;
    const tooOld = now.getTime() - session.createdAt.getTime() > this.o.absoluteTimeoutMs;
    if (idle || tooOld) {
      await sessions.destroy(token);
      await this.log('session_timeout', meta, {
        userId: session.userId,
        sessionId: session.id,
        sessionDurationSec: durationSec(session, now),
        detail: { reason: idle ? 'idle' : 'absolute' },
      });
      return { ended: true };
    }
    const user = await db.user.findUnique({ where: { id: session.userId } });
    if (!user || !this.accountUsable(user)) {
      await sessions.destroy(token);
      await this.log('logout', meta, {
        userId: session.userId,
        sessionId: session.id,
        sessionDurationSec: durationSec(session, now),
        detail: { reason: 'account_disabled' },
      });
      return { ended: true };
    }
    const actor =
      user.status === 'active'
        ? await this.deps.authz.resolveActor(user.id, { sessionId: session.id })
        : undefined;
    let rotatedToken: string | undefined;
    if (now.getTime() - session.rotatedAt.getTime() > this.o.rotateAfterMs) {
      rotatedToken = await sessions.rotate(token, now);
    } else {
      await sessions.touch(token, now);
    }
    return {
      actor: actor ?? {
        kind: 'user',
        id: user.id as UUID,
        sessionId: session.id,
        roles: [],
        permissions: new Set(),
      },
      session,
      ...(rotatedToken ? { rotatedToken } : {}),
    };
  }

  /** Ferme la session (journal avec la durée) ; URL de déconnexion de l'IdP si elle existe. */
  async logout(
    token: string | undefined,
    meta: RequestMeta = {},
    postLogoutRedirectUri?: string,
  ): Promise<{ endSessionUrl?: string }> {
    const session = token ? await this.deps.sessions.destroy(token) : undefined;
    if (session) {
      await this.log('logout', meta, {
        userId: session.userId,
        sessionId: session.id,
        sessionDurationSec: durationSec(session, this.now()),
      });
    }
    const endSessionUrl = await this.deps.provider
      .endSessionUrl(postLogoutRedirectUri ? { postLogoutRedirectUri } : {})
      .catch(() => undefined);
    return endSessionUrl ? { endSessionUrl } : {};
  }

  /** Ferme toutes les sessions d'un utilisateur (désactivation, M0 P1.5). */
  async endSessionsForUser(userId: string, meta: RequestMeta = {}): Promise<number> {
    const closed = await this.deps.sessions.destroyForUser(userId);
    for (const s of closed) {
      await this.log('logout', meta, {
        userId,
        sessionId: s.id,
        sessionDurationSec: durationSec(s, this.now()),
        detail: { reason: 'account_disabled' },
      });
    }
    return closed.length;
  }
}

function durationSec(session: SessionRecord, now: Date): number {
  return Math.max(0, Math.round((now.getTime() - session.createdAt.getTime()) / 1000));
}

/** Contexte « système » de l'authentification (aucune permission). */
function systemCtx(userId: string, sessionId?: string) {
  return {
    actor: {
      kind: 'user' as const,
      id: userId as UUID,
      ...(sessionId ? { sessionId } : {}),
      roles: [],
      permissions: new Set<string>(),
    },
    locale: 'fr' as const,
    correlationId: `auth-${sessionId ?? userId}`,
  };
}
