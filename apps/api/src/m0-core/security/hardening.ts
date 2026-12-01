/**
 * Durcissement HTTP de l'API (lot M0-57 ; sous-ensemble ASVS niveau 2, **à confirmer** par M7) :
 * en-têtes de sécurité (CSP, HSTS…), protection CSRF (origine + jeton à double soumission) pour
 * les requêtes à témoin de session, et limites de débit par clé (adresse, utilisateur) avec un
 * plafond plus strict pour l'authentification. Un `Retry-After` accompagne tout refus 429.
 *
 * @packageDocumentation
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Sous-ensemble de l'instance Fastify utilisé ici. */
export interface HookableServer {
  addHook(name: 'onRequest', fn: (req: HookRequest, reply: HookReply) => Promise<unknown>): unknown;
  addHook(
    name: 'onSend',
    fn: (req: HookRequest, reply: HookReply, payload: unknown) => Promise<unknown> | unknown,
  ): unknown;
}

/** Requête vue par les crochets. */
export interface HookRequest {
  method: string;
  url: string;
  ip: string;
  headers: Record<string, string | string[] | undefined>;
}

/** Réponse vue par les crochets. */
export interface HookReply {
  header(name: string, value: string): unknown;
  code(status: number): HookReply;
  send(payload?: unknown): unknown;
}

/** En-têtes de sécurité. L'API ne sert que du JSON, des fichiers signés et des téléchargements. */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'content-security-policy':
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-site',
  'cache-control': 'no-store',
};

/** Configuration du durcissement. */
export interface HardeningOptions {
  /** Origines autorisées pour les requêtes modificatrices à témoin (ex. `https://biovigil.biomed.example`). */
  allowedOrigins: readonly string[];
  /** Secret du jeton CSRF (≥ 32 octets), fourni par `@biovigil/config`. */
  csrfSecret: Uint8Array;
  /** Nom du témoin de session. */
  sessionCookie?: string;
  /** Fenêtre et plafonds de débit. */
  rateLimit?: Partial<RateLimitConfig>;
  now?: () => number;
}

/** Plafonds de débit. */
export interface RateLimitConfig {
  windowMs: number;
  /** Requêtes par fenêtre et par clé, usage courant. */
  max: number;
  /** Plafond des routes d'authentification (`/auth`, `/esign`). */
  authMax: number;
}

/** Valeurs par défaut (prudentes). */
export const DEFAULT_RATE_LIMIT: RateLimitConfig = { windowMs: 60_000, max: 600, authMax: 20 };

/** Limiteur à fenêtre fixe, en mémoire (une instance par processus ; Redis possible plus tard). */
export class RateLimiter {
  private readonly hits = new Map<string, { start: number; count: number }>();
  constructor(
    private readonly cfg: RateLimitConfig = DEFAULT_RATE_LIMIT,
    private readonly now: () => number = Date.now,
  ) {}

  /** Consomme une requête ; retourne les secondes avant reprise si refusée. */
  hit(key: string, limit: number): { ok: true } | { ok: false; retryAfterSeconds: number } {
    const t = this.now();
    let h = this.hits.get(key);
    if (!h || t - h.start >= this.cfg.windowMs) {
      h = { start: t, count: 0 };
      this.hits.set(key, h);
      if (this.hits.size > 50_000) this.sweep(t);
    }
    h.count++;
    if (h.count <= limit) return { ok: true };
    return {
      ok: false,
      retryAfterSeconds: Math.max(1, Math.ceil((h.start + this.cfg.windowMs - t) / 1000)),
    };
  }

  private sweep(t: number): void {
    for (const [k, v] of this.hits) if (t - v.start >= this.cfg.windowMs) this.hits.delete(k);
  }
}

/** Jeton CSRF lié à la session : `nonce.HMAC(nonce|session)`. */
export function issueCsrfToken(secret: Uint8Array, sessionId: string): string {
  const nonce = randomBytes(16).toString('hex');
  return `${nonce}.${createHmac('sha256', secret).update(`${nonce}|${sessionId}`).digest('hex')}`;
}

/** Vérifie un jeton CSRF (temps constant). */
export function verifyCsrfToken(
  secret: Uint8Array,
  sessionId: string,
  token: string | undefined,
): boolean {
  const [nonce, mac] = (token ?? '').split('.');
  if (!nonce || !mac || !/^[0-9a-f]+$/.test(nonce)) return false;
  const expected = createHmac('sha256', secret).update(`${nonce}|${sessionId}`).digest('hex');
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

function header(req: HookRequest, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

function cookie(req: HookRequest, name: string): string | undefined {
  const raw = header(req, 'cookie') ?? '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

/** Décision CSRF d'une requête (pure) : `null` si acceptée, sinon le motif. */
export function csrfViolation(req: HookRequest, opts: HardeningOptions): string | null {
  if (SAFE.has(req.method.toUpperCase())) return null;
  const session = cookie(req, opts.sessionCookie ?? 'biovigil_session');
  // Sans témoin de session (jeton porteur, service à service) : pas de CSRF possible.
  if (!session) return null;
  const origin = header(req, 'origin');
  if (!origin || !opts.allowedOrigins.includes(origin)) return 'origin';
  if (!verifyCsrfToken(opts.csrfSecret, session, header(req, 'x-csrf-token'))) return 'token';
  return null;
}

/** Installe les en-têtes, la protection CSRF et les limites de débit. */
export function applySecurityHardening(
  server: HookableServer,
  opts: HardeningOptions,
): RateLimiter {
  if (opts.csrfSecret.length < 32) throw new RangeError('secret CSRF de 32 octets minimum');
  const cfg = { ...DEFAULT_RATE_LIMIT, ...opts.rateLimit };
  const limiter = new RateLimiter(cfg, opts.now);
  server.addHook('onRequest', async (req, reply) => {
    const path = req.url.split('?')[0] ?? '';
    const isAuth = /\/(auth|esign)(\/|$)/.test(path);
    const key = `${isAuth ? 'auth' : 'api'}:${req.ip}`;
    const r = limiter.hit(key, isAuth ? cfg.authMax : cfg.max);
    if (!r.ok) {
      reply.header('retry-after', String(r.retryAfterSeconds));
      return reply.code(429).send({ code: 'RATE_LIMITED', i18nKey: 'errors.rate_limited' });
    }
    const violation = csrfViolation(req, opts);
    if (violation) {
      return reply.code(403).send({ code: 'FORBIDDEN', i18nKey: `errors.csrf.${violation}` });
    }
  });
  server.addHook('onSend', async (_req, reply, payload) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) reply.header(k, v);
    return payload;
  });
  return limiter;
}
