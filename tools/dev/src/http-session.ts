/**
 * Petit client HTTP de l'API **sans navigateur** (scripts de démonstration locaux) : connexion par
 * le parcours OIDC de développement avec un pot à témoins, appels JSON avec la session, et preuve
 * de signature électronique (`EsignProof`) par la réauthentification de l'émetteur de
 * développement.
 *
 * Parcours de connexion (le même qu'un navigateur) :
 *
 * 1. `GET /api/v1/m0/auth/login` → 302 vers l'émetteur + témoin d'état `bv_oidc_state` ;
 * 2. `GET <autorisation de l'émetteur>&login_hint=<compte>` → 302 vers `/auth/callback?code&state` ;
 * 3. `GET /auth/callback` (avec le témoin d'état) → témoin de session `bv_session`, 302 vers le web.
 *
 * Signature : le défi (`POST …/sign-challenge` du module ou `POST /m0/esign/challenges`) donne une
 * `reauthUrl` ; l'émetteur renvoie `code` et `state` vers la page de retour du web, que l'on ne
 * suit pas ; `POST /m0/esign/reauth/complete` les échange contre le jeton OIDC frais.
 *
 * Écritures : en-tête `Origin` du web (exigé par la protection CSRF quand le durcissement est
 * actif) et `x-csrf-token` si une valeur est fournie. Développement seulement : l'émetteur de
 * développement n'existe pas en production. Les erreurs ne reprennent que le code, la clé i18n et
 * un extrait des détails, jamais de corps complet.
 *
 * @packageDocumentation
 */

/** Pot à témoins minimal (un seul hôte : l'API). Les attributs autres que `Max-Age` sont ignorés. */
export class CookieJar {
  private readonly cookies = new Map<string, string>();

  /** Enregistre les en-têtes `Set-Cookie` d'une réponse (`Max-Age=0` ou valeur vide : efface). */
  store(setCookies: readonly string[]): void {
    for (const raw of setCookies) {
      const [pair = '', ...attrs] = raw.split(';');
      const i = pair.indexOf('=');
      if (i <= 0) continue;
      const name = pair.slice(0, i).trim();
      const value = pair.slice(i + 1).trim();
      const expired = attrs.some((a) => /^\s*max-age\s*=\s*0\s*$/i.test(a));
      if (expired || value === '') this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  get(name: string): string | undefined {
    return this.cookies.get(name);
  }

  /** Valeur de l'en-tête `Cookie` (vide si aucun témoin). */
  header(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }
}

/** Témoin de session de l'API (`apps/api/src/m0-core/auth/cookies.ts`). */
export const SESSION_COOKIE = 'bv_session';

/** Réponse d'un appel. */
export interface HttpResult {
  status: number;
  body: Record<string, unknown>;
}

/** Erreur d'appel : code HTTP, code et clé i18n de l'API. */
export class ApiCallError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly i18nKey: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiCallError';
  }
}

/** Fonction `fetch` injectable (tests). */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Options d'une session. */
export interface HttpSessionOptions {
  /** Base de l'API, ex. `http://localhost:4000`. */
  apiUrl: string;
  /** Origine du web envoyée en `Origin` sur les écritures (défaut : `http://localhost:3000`). */
  webOrigin?: string;
  /** Jeton CSRF à double soumission, si le durcissement est actif. */
  csrfToken?: string;
  fetch?: FetchLike;
}

function setCookiesOf(res: Response): string[] {
  const h = res.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof h.getSetCookie === 'function') return h.getSetCookie();
  const one = res.headers.get('set-cookie');
  return one ? [one] : [];
}

/** Résumé d'une erreur de l'API, sans corps complet (aucune PII). */
export function describeError(method: string, path: string, r: HttpResult): ApiCallError {
  const err = (r.body.error ?? r.body) as { code?: string; i18nKey?: string; details?: unknown };
  const code = typeof err.code === 'string' ? err.code : '';
  const key = typeof err.i18nKey === 'string' ? err.i18nKey : '';
  const details = err.details !== undefined ? JSON.stringify(err.details).slice(0, 300) : '';
  return new ApiCallError(
    r.status,
    code,
    key,
    `${method} ${path} → ${r.status} ${code} ${key} ${details}`.trim(),
  );
}

/** Session HTTP d'un compte synthétique, ouverte par le parcours OIDC de développement. */
export class HttpSession {
  readonly jar = new CookieJar();
  private readonly fetchFn: FetchLike;
  private readonly webOrigin: string;

  constructor(
    private readonly options: HttpSessionOptions,
    /** Compte (`login_hint` de l'émetteur de développement). */
    readonly account: string,
  ) {
    this.fetchFn = options.fetch ?? ((input, init) => fetch(input, init));
    this.webOrigin = options.webOrigin ?? 'http://localhost:3000';
  }

  /** Vrai si l'URL vise l'API (`localhost` et `127.0.0.1` confondus : boucle locale). */
  private isApi(url: string): boolean {
    const u = new URL(url);
    const api = new URL(this.options.apiUrl);
    const loop = (h: string) => (h === '127.0.0.1' || h === '[::1]' ? 'localhost' : h);
    return loop(u.hostname) === loop(api.hostname) && u.port === api.port;
  }

  private async raw(url: string, init: RequestInit = {}): Promise<Response> {
    const api = this.isApi(url);
    const cookie = this.jar.header();
    const headers = new Headers(init.headers);
    if (cookie && api) headers.set('cookie', cookie);
    const res = await this.fetchFn(url, { ...init, headers, redirect: 'manual' });
    if (api) this.jar.store(setCookiesOf(res));
    return res;
  }

  private static location(res: Response, step: string): string {
    const loc = res.headers.get('location');
    if (res.status < 300 || res.status >= 400 || !loc) {
      throw new Error(`connexion : redirection attendue à l'étape « ${step} » (${res.status})`);
    }
    return loc;
  }

  /** Ajoute `login_hint` à l'URL d'autorisation de l'émetteur de développement. */
  static withLoginHint(authorizeUrl: string, account: string): string {
    const u = new URL(authorizeUrl);
    u.searchParams.set('login_hint', account);
    return u.toString();
  }

  /** Ouvre la session (parcours OIDC complet). */
  async login(): Promise<this> {
    const start = await this.raw(`${this.options.apiUrl}/api/v1/m0/auth/login`);
    const authorize = HttpSession.location(start, 'login');
    const issuer = await this.raw(HttpSession.withLoginHint(authorize, this.account));
    const callback = new URL(HttpSession.location(issuer, 'émetteur'), this.options.apiUrl);
    if (callback.searchParams.has('error')) throw new Error(`connexion refusée : ${this.account}`);
    const done = await this.raw(callback.toString());
    const back = HttpSession.location(done, 'callback');
    if (!this.jar.get(SESSION_COOKIE) || /[?&]error=/.test(back)) {
      throw new Error(`connexion sans session : ${this.account}`);
    }
    return this;
  }

  /** Appel JSON (`path` relatif à `/api/v1`). */
  async call(method: string, path: string, body?: unknown): Promise<HttpResult> {
    const write = !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
    const headers: Record<string, string> = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (write) {
      headers.origin = this.webOrigin;
      if (this.options.csrfToken) headers['x-csrf-token'] = this.options.csrfToken;
    }
    const res = await this.raw(`${this.options.apiUrl}/api/v1${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      json = {};
    }
    return { status: res.status, body: json };
  }

  /** Appel qui doit réussir (2xx), sinon {@link ApiCallError}. */
  async ok<T = Record<string, unknown>>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await this.call(method, path, body);
    if (r.status >= 300) throw describeError(method, path, r);
    return r.body as T;
  }

  /** Téléverse un fichier (`POST /m0/files`, multipart) ; renvoie son identifiant. */
  async upload(fileName: string, mime: string, bytes: Uint8Array): Promise<string> {
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: mime }), fileName);
    const res = await this.raw(`${this.options.apiUrl}/api/v1/m0/files`, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        origin: this.webOrigin,
        ...(this.options.csrfToken ? { 'x-csrf-token': this.options.csrfToken } : {}),
      },
      body: form,
    });
    const json = (await res.json().catch(() => ({}))) as { fileId?: string };
    if (res.status >= 300 || !json.fileId) throw new Error(`POST /m0/files → ${res.status}`);
    return json.fileId;
  }

  /**
   * Preuve de signature d'un défi : réauthentification du même compte chez l'émetteur de
   * développement (MFA simulée), puis échange du code contre le jeton frais.
   */
  async esignProof(challenge: {
    challengeId: string;
    reauthUrl: string;
  }): Promise<{ challengeId: string; idToken: string }> {
    const res = await this.raw(HttpSession.withLoginHint(challenge.reauthUrl, this.account));
    const back = new URL(HttpSession.location(res, 'réauthentification'));
    const code = back.searchParams.get('code');
    const state = back.searchParams.get('state');
    if (!code || !state) throw new Error(`réauthentification refusée : ${this.account}`);
    const done = await this.ok<{ challengeId?: string; idToken?: string }>(
      'POST',
      '/m0/esign/reauth/complete',
      { state, code },
    );
    if (!done.idToken) throw new Error('réauthentification sans jeton');
    return { challengeId: done.challengeId ?? challenge.challengeId, idToken: done.idToken };
  }
}

/** Sessions ouvertes à la demande, une par compte synthétique. */
export class SessionPool {
  private readonly sessions = new Map<string, Promise<HttpSession>>();

  constructor(private readonly options: HttpSessionOptions) {}

  /** Session du compte (ouverte au premier appel). */
  as(account: string): Promise<HttpSession> {
    let s = this.sessions.get(account);
    if (!s) {
      s = new HttpSession(this.options, account).login();
      this.sessions.set(account, s);
      // Un échec n'est pas mis en cache : l'appel suivant réessaie.
      s.catch(() => this.sessions.delete(account));
    }
    return s;
  }
}
