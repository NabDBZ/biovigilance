/**
 * Verrouillage après échecs de connexion (lot M0-12 ; QO-61 : **5 échecs en 15 minutes**,
 * verrouillage de 15 minutes, valeurs prudentes à confirmer par Biomed).
 *
 * Fenêtre glissante par clé (utilisateur connu, ou empreinte HMAC de l'identifiant IdP d'un
 * inconnu) : au 5e échec dans la fenêtre, la clé est verrouillée ; une connexion réussie remet le
 * compteur à zéro. Les clés ne contiennent aucune PII (identifiant interne ou empreinte).
 *
 * @packageDocumentation
 */

/** Paramètres du verrouillage. */
export interface LockoutPolicy {
  /** Nombre d'échecs qui déclenche le verrouillage (défaut 5). */
  maxFailures: number;
  /** Fenêtre de comptage, en millisecondes (défaut 15 min). */
  windowMs: number;
  /** Durée du verrouillage, en millisecondes (défaut 15 min). */
  lockMs: number;
}

/** Valeurs prudentes (QO-61). */
export const DEFAULT_LOCKOUT_POLICY: LockoutPolicy = {
  maxFailures: 5,
  windowMs: 15 * 60_000,
  lockMs: 15 * 60_000,
};

/** Résultat de l'enregistrement d'un échec. */
export interface FailureOutcome {
  failures: number;
  /** Fin du verrouillage s'il vient d'être (ou est toujours) posé. */
  lockedUntil?: Date;
}

/** Verrouillage des connexions. */
export interface LoginLockout {
  /** Fin du verrouillage en cours, ou `undefined`. */
  lockedUntil(key: string): Promise<Date | undefined>;
  registerFailure(key: string): Promise<FailureOutcome>;
  reset(key: string): Promise<void>;
}

/** Verrouillage en mémoire (un seul processus ; tests et développement). */
export class InMemoryLoginLockout implements LoginLockout {
  private readonly failures = new Map<string, number[]>();
  private readonly locks = new Map<string, number>();
  readonly policy: LockoutPolicy;

  constructor(
    policy: Partial<LockoutPolicy> = {},
    private readonly now: () => Date = () => new Date(),
  ) {
    this.policy = { ...DEFAULT_LOCKOUT_POLICY, ...policy };
  }

  async lockedUntil(key: string) {
    const until = this.locks.get(key);
    if (until === undefined) return undefined;
    if (until <= this.now().getTime()) {
      this.locks.delete(key);
      return undefined;
    }
    return new Date(until);
  }

  async registerFailure(key: string): Promise<FailureOutcome> {
    const t = this.now().getTime();
    const list = (this.failures.get(key) ?? []).filter((x) => x > t - this.policy.windowMs);
    list.push(t);
    this.failures.set(key, list);
    if (list.length >= this.policy.maxFailures) {
      const until = t + this.policy.lockMs;
      this.locks.set(key, Math.max(until, this.locks.get(key) ?? 0));
      this.failures.delete(key);
    }
    const lockedUntil = await this.lockedUntil(key);
    return { failures: list.length, ...(lockedUntil ? { lockedUntil } : {}) };
  }

  async reset(key: string) {
    this.failures.delete(key);
  }
}

/** Transaction Redis (`MULTI`) chaînable. */
export interface LockoutRedisPipeline {
  zremrangebyscore(key: string, min: number | string, max: number | string): LockoutRedisPipeline;
  zadd(key: string, score: number, member: string): LockoutRedisPipeline;
  zcard(key: string): LockoutRedisPipeline;
  pexpire(key: string, ms: number): LockoutRedisPipeline;
  exec(): Promise<[Error | null, unknown][] | null>;
}

/** Sous-ensemble d'un client Redis (`ioredis`) utilisé par le verrouillage. */
export interface LockoutRedisClient {
  multi(): LockoutRedisPipeline;
  set(key: string, value: string, mode: 'PX', ms: number): Promise<unknown>;
  get(key: string): Promise<string | null>;
  del(...keys: string[]): Promise<number>;
}

/**
 * Verrouillage dans Redis (plusieurs instances de l'API) : ensemble trié des échecs par clé
 * (fenêtre glissante, transaction `MULTI`) et clé de verrou à expiration.
 */
export class RedisLoginLockout implements LoginLockout {
  readonly policy: LockoutPolicy;
  private seq = 0;

  constructor(
    private readonly redis: LockoutRedisClient,
    options: { policy?: Partial<LockoutPolicy>; prefix?: string; now?: () => Date } = {},
  ) {
    this.policy = { ...DEFAULT_LOCKOUT_POLICY, ...options.policy };
    this.prefix = options.prefix ?? 'biovigil:auth:lockout:';
    this.now = options.now ?? (() => new Date());
  }

  private readonly prefix: string;
  private readonly now: () => Date;

  async lockedUntil(key: string) {
    const raw = await this.redis.get(`${this.prefix}lock:${key}`);
    const until = raw ? Number(raw) : NaN;
    return Number.isFinite(until) && until > this.now().getTime() ? new Date(until) : undefined;
  }

  async registerFailure(key: string): Promise<FailureOutcome> {
    const t = this.now().getTime();
    const k = `${this.prefix}failures:${key}`;
    this.seq = (this.seq + 1) % 1_000_000;
    const result = await this.redis
      .multi()
      .zremrangebyscore(k, '-inf', t - this.policy.windowMs)
      .zadd(k, t, `${t}:${this.seq}:${Math.random().toString(36).slice(2, 8)}`)
      .zcard(k)
      .pexpire(k, this.policy.windowMs)
      .exec();
    const count = Number(result?.[2]?.[1] ?? 0);
    if (count >= this.policy.maxFailures) {
      const until = t + this.policy.lockMs;
      await this.redis.set(`${this.prefix}lock:${key}`, String(until), 'PX', this.policy.lockMs);
      await this.redis.del(k);
    }
    const lockedUntil = await this.lockedUntil(key);
    return { failures: count, ...(lockedUntil ? { lockedUntil } : {}) };
  }

  async reset(key: string) {
    await this.redis.del(`${this.prefix}failures:${key}`);
  }
}
