/**
 * Émetteur OIDC de développement et de test, en processus (`node:http`, boucle locale) :
 * découverte, `/authorize` (consentement automatique pour le profil synthétique demandé),
 * `/token` (code à usage unique, PKCE S256 obligatoire, client vérifié), `/jwks` (clé ES256
 * générée au démarrage) et `/logout`. **Interdit en production** ; données synthétiques seulement.
 *
 * Le profil de la prochaine connexion est fixé par {@link DevOidcIssuer.nextLogin} (ou par le
 * paramètre `login_hint` = clé d'un profil enregistré).
 *
 * @packageDocumentation
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWK } from 'jose';
import { codeChallengeS256, randomToken, safeEqual } from './pkce.js';

/** Profil synthétique d'une connexion. */
export interface DevLoginProfile {
  sub: string;
  email?: string;
  name?: string;
  /** Défaut : `['pwd', 'mfa']`. */
  amr?: string[];
  acrs?: string[];
  tid?: string;
  /** Décalage de `auth_time` par rapport à maintenant, en secondes (défaut 0). */
  authTimeOffsetSeconds?: number;
  /** N'émet pas `auth_time`. */
  omitAuthTime?: boolean;
  /** Altérations pour les tests négatifs. */
  tamper?: {
    nonce?: string;
    audience?: string;
    issuer?: string;
    expiredSeconds?: number;
    foreignKey?: boolean;
  };
  /** Refus de l'IdP (`error=access_denied`). */
  deny?: boolean;
  /** Revendications supplémentaires (ex. `oid`). */
  extraClaims?: Record<string, unknown>;
}

/** Options de l'émetteur. */
export interface DevOidcIssuerOptions {
  clientId: string;
  /** Secret attendu (client confidentiel) ; absent : client public (PKCE seul). */
  clientSecret?: string;
  now?: () => Date;
  /** `NODE_ENV` : l'émetteur refuse de démarrer en production. */
  nodeEnv?: string;
  /** Port d'écoute sur la boucle locale (défaut : port libre ; ex. 4100 pour `pnpm dev:all`). */
  port?: number;
}

interface PendingCode {
  profile: DevLoginProfile;
  nonce: string;
  redirectUri: string;
  codeChallenge: string;
  clientId: string;
  expiresAt: number;
}

/** Émetteur OIDC de développement. */
export class DevOidcIssuer {
  private server?: Server;
  private key?: { privateKey: CryptoKey; jwk: JWK };
  private foreignKey?: CryptoKey;
  private readonly codes = new Map<string, PendingCode>();
  private readonly profiles = new Map<string, DevLoginProfile>();
  private next?: DevLoginProfile;
  private readonly now: () => Date;
  issuer = '';

  constructor(private readonly options: DevOidcIssuerOptions) {
    if ((options.nodeEnv ?? process.env.NODE_ENV) === 'production') {
      throw new Error('émetteur OIDC de développement interdit en production');
    }
    this.now = options.now ?? (() => new Date());
  }

  /** Démarre l'émetteur sur un port libre de la boucle locale. */
  async start(): Promise<this> {
    const { privateKey, publicKey } = await generateKeyPair('ES256');
    const jwk = { ...(await exportJWK(publicKey)), kid: randomToken(8), alg: 'ES256', use: 'sig' };
    this.key = { privateKey, jwk };
    this.foreignKey = (await generateKeyPair('ES256')).privateKey;
    const server = createServer((req, res) => {
      this.handle(req, res).catch(() => {
        res.statusCode = 500;
        res.end();
      });
    });
    this.server = server;
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(this.options.port ?? 0, '127.0.0.1', () => resolve());
    });
    const { port } = server.address() as AddressInfo;
    this.issuer = `http://127.0.0.1:${port}`;
    return this;
  }

  /** Arrête l'émetteur. */
  async stop(): Promise<void> {
    await new Promise<void>((resolve) =>
      this.server ? this.server.close(() => resolve()) : resolve(),
    );
  }

  /** Fixe le profil de la prochaine connexion. */
  nextLogin(profile: DevLoginProfile): void {
    this.next = profile;
  }

  /** Enregistre un profil sélectionnable par `login_hint`. */
  registerProfile(hint: string, profile: DevLoginProfile): void {
    this.profiles.set(hint, profile);
  }

  /**
   * Simule le navigateur : suit l'URL d'autorisation et renvoie l'URL de retour (avec `code` et
   * `state`, ou `error`).
   */
  async authorize(authorizationUrl: string): Promise<URL> {
    const res = await fetch(authorizationUrl, { redirect: 'manual' });
    const location = res.headers.get('location');
    if (res.status !== 302 || !location) throw new Error(`autorisation refusée (${res.status})`);
    return new URL(location);
  }

  private json(res: ServerResponse, status: number, body: unknown): void {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify(body));
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', this.issuer);
    switch (url.pathname) {
      case '/.well-known/openid-configuration':
        return this.json(res, 200, {
          issuer: this.issuer,
          authorization_endpoint: `${this.issuer}/authorize`,
          token_endpoint: `${this.issuer}/token`,
          jwks_uri: `${this.issuer}/jwks`,
          end_session_endpoint: `${this.issuer}/logout`,
          response_types_supported: ['code'],
          subject_types_supported: ['public'],
          id_token_signing_alg_values_supported: ['ES256'],
          code_challenge_methods_supported: ['S256'],
          token_endpoint_auth_methods_supported: ['client_secret_post', 'none'],
        });
      case '/jwks':
        return this.json(res, 200, { keys: [this.key?.jwk] });
      case '/authorize':
        return this.authorizeEndpoint(url, res);
      case '/token':
        return this.tokenEndpoint(req, res);
      case '/logout':
        res.statusCode = 200;
        return void res.end('ok');
      default:
        return this.json(res, 404, { error: 'not_found' });
    }
  }

  private authorizeEndpoint(url: URL, res: ServerResponse): void {
    const q = url.searchParams;
    const redirectUri = q.get('redirect_uri') ?? '';
    const state = q.get('state') ?? '';
    if (
      q.get('response_type') !== 'code' ||
      q.get('client_id') !== this.options.clientId ||
      q.get('code_challenge_method') !== 'S256' ||
      !q.get('code_challenge') ||
      !q.get('nonce') ||
      !redirectUri
    ) {
      return this.json(res, 400, { error: 'invalid_request' });
    }
    const hint = q.get('login_hint');
    if (!hint && !this.next && this.profiles.size > 0) return this.chooser(url, res);
    const profile = (hint ? this.profiles.get(hint) : undefined) ?? this.next;
    this.next = undefined;
    const back = new URL(redirectUri);
    back.searchParams.set('state', state);
    if (!profile || profile.deny) {
      back.searchParams.set('error', 'access_denied');
    } else {
      const code = randomToken();
      this.codes.set(code, {
        profile,
        nonce: q.get('nonce') ?? '',
        redirectUri,
        codeChallenge: q.get('code_challenge') ?? '',
        clientId: this.options.clientId,
        expiresAt: this.now().getTime() + 60_000,
      });
      back.searchParams.set('code', code);
    }
    res.statusCode = 302;
    res.setHeader('location', back.toString());
    res.end();
  }

  /**
   * Page de choix du compte synthétique (développement local, navigateur) : un lien par profil
   * enregistré, qui reprend la demande d'autorisation avec `login_hint`. Aucune saisie de secret.
   */
  private chooser(url: URL, res: ServerResponse): void {
    const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const items = [...this.profiles.entries()]
      .map(([hint, p]) => {
        const next = new URL(url);
        next.searchParams.set('login_hint', hint);
        return `<li><a href="${esc(next.pathname + next.search)}">${esc(p.name ?? hint)}</a> <code>${esc(hint)}</code></li>`;
      })
      .join('');
    res.statusCode = 200;
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(
      `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Émetteur OIDC de développement</title></head>` +
        `<body><h1>Compte synthétique (développement)</h1><p>MFA simulée. Aucune donnée réelle.</p><ul>${items}</ul></body></html>`,
    );
  }

  private async tokenEndpoint(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
    const code = form.get('code') ?? '';
    const pending = this.codes.get(code);
    this.codes.delete(code); // usage unique
    const secretOk = this.options.clientSecret
      ? safeEqual(form.get('client_secret') ?? '', this.options.clientSecret)
      : true;
    if (
      form.get('grant_type') !== 'authorization_code' ||
      !pending ||
      pending.expiresAt < this.now().getTime() ||
      form.get('client_id') !== pending.clientId ||
      form.get('redirect_uri') !== pending.redirectUri ||
      codeChallengeS256(form.get('code_verifier') ?? '') !== pending.codeChallenge ||
      !secretOk
    ) {
      return this.json(res, 400, { error: 'invalid_grant' });
    }
    const p = pending.profile;
    const nowSec = Math.floor(this.now().getTime() / 1000);
    const exp = p.tamper?.expiredSeconds ? nowSec - p.tamper.expiredSeconds : nowSec + 300;
    const claims: Record<string, unknown> = {
      nonce: p.tamper?.nonce ?? pending.nonce,
      amr: p.amr ?? ['pwd', 'mfa'],
      ...(p.acrs ? { acrs: p.acrs } : {}),
      ...(p.email ? { email: p.email } : {}),
      ...(p.name ? { name: p.name } : {}),
      ...(p.tid ? { tid: p.tid } : {}),
      ...(p.omitAuthTime ? {} : { auth_time: nowSec + (p.authTimeOffsetSeconds ?? 0) }),
      sid: randomToken(8),
      ...p.extraClaims,
    };
    const key = p.tamper?.foreignKey ? this.foreignKey : this.key?.privateKey;
    const idToken = await new SignJWT(claims)
      .setProtectedHeader({ alg: 'ES256', kid: this.key?.jwk.kid ?? '' })
      .setIssuer(p.tamper?.issuer ?? this.issuer)
      .setAudience(p.tamper?.audience ?? pending.clientId)
      .setSubject(p.sub)
      .setIssuedAt(nowSec)
      .setExpirationTime(exp)
      .sign(key as CryptoKey);
    return this.json(res, 200, {
      token_type: 'Bearer',
      id_token: idToken,
      access_token: randomToken(),
      expires_in: 300,
    });
  }
}
