/**
 * Émetteur de jetons `client_credentials` de test (boucle locale, exclu de la compilation) :
 * découverte, JWKS (clé ES256 générée), `/token` qui n'accepte que les secrets déclarés pour un
 * client, et `mint` pour forger des jetons (cas négatifs). Données synthétiques seulement.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWK } from 'jose';

export const TEST_AUDIENCE = 'api://biovigil-test';

export class TestTokenServer {
  private server?: Server;
  private key?: { privateKey: CryptoKey; jwk: JWK };
  issuer = '';
  /** Secrets acceptés par client. */
  readonly clients = new Map<string, Set<string>>();
  /** Nombre d'appels au point de terminaison `token`. */
  calls = 0;

  constructor(private readonly now: () => Date = () => new Date()) {}

  async start(): Promise<this> {
    const { privateKey, publicKey } = await generateKeyPair('ES256');
    this.key = { privateKey, jwk: { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'ES256' } };
    const server = createServer((req, res) => {
      void (async () => {
        const url = new URL(req.url ?? '/', this.issuer);
        const json = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(body));
        };
        if (url.pathname === '/.well-known/openid-configuration') {
          return json(200, {
            issuer: this.issuer,
            jwks_uri: `${this.issuer}/jwks`,
            token_endpoint: `${this.issuer}/token`,
          });
        }
        if (url.pathname === '/jwks') return json(200, { keys: [this.key?.jwk] });
        if (url.pathname === '/token') {
          this.calls += 1;
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
          const client = form.get('client_id') ?? '';
          const ok =
            form.get('grant_type') === 'client_credentials' &&
            this.clients.get(client)?.has(form.get('client_secret') ?? '');
          if (!ok) return json(401, { error: 'invalid_client' });
          return json(200, {
            token_type: 'Bearer',
            access_token: await this.mint({ azp: client }),
            expires_in: 300,
          });
        }
        return json(404, {});
      })();
    });
    this.server = server;
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    this.issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return this;
  }

  async stop(): Promise<void> {
    await new Promise<void>((r) => (this.server ? this.server.close(() => r()) : r()));
  }

  /** Forge un jeton signé par la clé de l'émetteur. */
  async mint(
    claims: Record<string, unknown>,
    opts: { audience?: string; issuer?: string; expiresIn?: number } = {},
  ): Promise<string> {
    const nowSec = Math.floor(this.now().getTime() / 1000);
    return new SignJWT(claims)
      .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
      .setIssuer(opts.issuer ?? this.issuer)
      .setAudience(opts.audience ?? TEST_AUDIENCE)
      .setSubject(String(claims.azp ?? claims.appid ?? 'synthetic'))
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + (opts.expiresIn ?? 300))
      .sign(this.key?.privateKey as CryptoKey);
  }
}
