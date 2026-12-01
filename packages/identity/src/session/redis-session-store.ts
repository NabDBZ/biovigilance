/**
 * Sessions dans Redis (lot M0-12 ; plusieurs instances de l'API) : même contrat que
 * `InMemorySessionStore` (`SessionStore` de `@biovigil/identity/oidc`).
 *
 * - clé de session = empreinte SHA-256 du jeton opaque (le jeton lui-même n'est jamais stocké) ;
 * - index par utilisateur (ensemble des empreintes) pour fermer toutes ses sessions ;
 * - expiration Redis = durée maximale absolue + marge : l'inactivité est décidée par
 *   `OidcLoginService.authenticate`, qui journalise `session_timeout` (REQ-M0-014, REQ-M0-015) ;
 * - connexions en cours (état OIDC) à usage unique, expiration de 10 minutes, `GETDEL`.
 *
 * Aucune PII : identifiants internes, identifiant IdP opaque et méthodes d'authentification.
 *
 * @packageDocumentation
 */
import { randomUUID } from 'node:crypto';
import {
  PENDING_LOGIN_TTL_MS,
  randomToken,
  sha256Hex,
  type AuthorizationRequest,
  type SessionRecord,
  type SessionStore,
} from '../oidc/index.js';

/** Sous-ensemble d'un client Redis (`ioredis`) utilisé par les sessions. */
export interface SessionRedisClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'PX', ms: number): Promise<unknown>;
  getdel(key: string): Promise<string | null>;
  del(...keys: string[]): Promise<number>;
  sadd(key: string, ...members: string[]): Promise<number>;
  srem(key: string, ...members: string[]): Promise<number>;
  smembers(key: string): Promise<string[]>;
  pexpire(key: string, ms: number): Promise<number>;
}

/** Options. */
export interface RedisSessionStoreOptions {
  prefix?: string;
  /** Durée de vie d'une clé de session (défaut 12 h + 5 min, durée absolue + marge). */
  ttlMs?: number;
  now?: () => Date;
}

type StoredSession = Omit<SessionRecord, 'createdAt' | 'lastSeenAt' | 'rotatedAt' | 'authTime'> & {
  createdAt: number;
  lastSeenAt: number;
  rotatedAt: number;
  authTime: number;
};

type StoredPending = Omit<AuthorizationRequest, 'createdAt'> & {
  createdAt: number;
  returnTo: string;
};

function encode(s: SessionRecord): string {
  const out: StoredSession = {
    ...s,
    createdAt: s.createdAt.getTime(),
    lastSeenAt: s.lastSeenAt.getTime(),
    rotatedAt: s.rotatedAt.getTime(),
    authTime: s.authTime.getTime(),
  };
  return JSON.stringify(out);
}

function decode(raw: string | null): SessionRecord | undefined {
  if (!raw) return undefined;
  try {
    const s = JSON.parse(raw) as StoredSession;
    return {
      ...s,
      createdAt: new Date(s.createdAt),
      lastSeenAt: new Date(s.lastSeenAt),
      rotatedAt: new Date(s.rotatedAt),
      authTime: new Date(s.authTime),
    };
  } catch {
    return undefined;
  }
}

/** Sessions dans Redis. */
export class RedisSessionStore implements SessionStore {
  private readonly prefix: string;
  private readonly ttlMs: number;
  private readonly now: () => Date;

  constructor(
    private readonly redis: SessionRedisClient,
    options: RedisSessionStoreOptions = {},
  ) {
    this.prefix = options.prefix ?? 'biovigil:session:';
    this.ttlMs = options.ttlMs ?? 12 * 3_600_000 + 5 * 60_000;
    this.now = options.now ?? (() => new Date());
  }

  private sessionKey(hash: string) {
    return `${this.prefix}s:${hash}`;
  }

  private userKey(userId: string) {
    return `${this.prefix}u:${userId}`;
  }

  private pendingKey(state: string) {
    return `${this.prefix}p:${sha256Hex(state)}`;
  }

  private async write(hash: string, session: SessionRecord): Promise<void> {
    await this.redis.set(this.sessionKey(hash), encode(session), 'PX', this.ttlMs);
    await this.redis.sadd(this.userKey(session.userId), hash);
    await this.redis.pexpire(this.userKey(session.userId), this.ttlMs);
  }

  async create(record: Omit<SessionRecord, 'id'>) {
    const token = randomToken();
    const session: SessionRecord = { ...record, id: randomUUID() };
    await this.write(sha256Hex(token), session);
    return { token, session };
  }

  async find(token: string) {
    return decode(await this.redis.get(this.sessionKey(sha256Hex(token))));
  }

  async rotate(token: string, at: Date) {
    const hash = sha256Hex(token);
    const session = decode(await this.redis.getdel(this.sessionKey(hash)));
    if (!session) return undefined;
    await this.redis.srem(this.userKey(session.userId), hash);
    const next = randomToken();
    await this.write(sha256Hex(next), { ...session, rotatedAt: at, lastSeenAt: at });
    return next;
  }

  async touch(token: string, at: Date) {
    const hash = sha256Hex(token);
    const session = decode(await this.redis.get(this.sessionKey(hash)));
    if (session) await this.write(hash, { ...session, lastSeenAt: at });
  }

  async destroy(token: string) {
    const hash = sha256Hex(token);
    const session = decode(await this.redis.getdel(this.sessionKey(hash)));
    if (session) await this.redis.srem(this.userKey(session.userId), hash);
    return session;
  }

  async destroyForUser(userId: string) {
    const hashes = await this.redis.smembers(this.userKey(userId));
    const out: SessionRecord[] = [];
    for (const h of hashes) {
      const s = decode(await this.redis.getdel(this.sessionKey(h)));
      if (s) out.push(s);
    }
    await this.redis.del(this.userKey(userId));
    return out;
  }

  async savePending(request: AuthorizationRequest & { returnTo: string }) {
    const stored: StoredPending = { ...request, createdAt: request.createdAt.getTime() };
    await this.redis.set(
      this.pendingKey(request.state),
      JSON.stringify(stored),
      'PX',
      PENDING_LOGIN_TTL_MS,
    );
  }

  async takePending(state: string) {
    const raw = await this.redis.getdel(this.pendingKey(state));
    if (!raw) return undefined;
    try {
      const p = JSON.parse(raw) as StoredPending;
      if (p.createdAt < this.now().getTime() - PENDING_LOGIN_TTL_MS) return undefined;
      return { ...p, createdAt: new Date(p.createdAt) };
    } catch {
      return undefined;
    }
  }
}
