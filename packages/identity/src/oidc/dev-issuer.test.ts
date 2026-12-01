/**
 * Émetteur OIDC de développement (`pnpm dev:all`) : port fixe et page de choix d'un compte
 * synthétique quand aucun profil n'est imposé. Données synthétiques seulement.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DevOidcIssuer } from './dev-issuer.js';

describe('DevOidcIssuer (développement local)', () => {
  let issuer: DevOidcIssuer | undefined;
  afterEach(async () => {
    await issuer?.stop();
    issuer = undefined;
  });

  const authorizeUrl = (base: string) => {
    const u = new URL(`${base}/authorize`);
    u.search = new URLSearchParams({
      response_type: 'code',
      client_id: 'dev',
      code_challenge_method: 'S256',
      code_challenge: 'x'.repeat(43),
      nonce: 'n',
      state: 's',
      redirect_uri: 'http://localhost:4000/cb',
    }).toString();
    return u.toString();
  };

  it('écoute sur le port demandé et propose les profils enregistrés', async () => {
    const probe = await new DevOidcIssuer({ clientId: 'dev' }).start();
    const port = Number(new URL(probe.issuer).port);
    await probe.stop();
    issuer = await new DevOidcIssuer({ clientId: 'dev', port }).start();
    expect(issuer.issuer).toBe(`http://127.0.0.1:${port}`);
    issuer.registerProfile('qa', { sub: 'synthetic-qa', name: 'Assurance qualité <fictif>' });
    const page = await fetch(authorizeUrl(issuer.issuer), { redirect: 'manual' });
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('login_hint=qa');
    expect(html).toContain('&#60;fictif&#62;');
    const back = await issuer.authorize(`${authorizeUrl(issuer.issuer)}&login_hint=qa`);
    expect(back.searchParams.get('code')).toBeTruthy();
  });

  it('sans profil enregistré ni imposé : refus (comportement des tests)', async () => {
    issuer = await new DevOidcIssuer({ clientId: 'dev' }).start();
    const back = await issuer.authorize(authorizeUrl(issuer.issuer));
    expect(back.searchParams.get('error')).toBe('access_denied');
  });
});
