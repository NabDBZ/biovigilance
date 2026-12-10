// `pnpm demo:enrich` : client HTTP sans navigateur (pot à témoins, parcours OIDC de développement,
// preuve de signature) et logique d'idempotence (repères, empreintes, flags, éléments).
import { describe, expect, it } from 'vitest';
import {
  EnrichContext,
  containsTag,
  enrichLabel,
  hasStamp,
  runItems,
  stampedInstant,
  summarize,
  type EnrichItem,
} from '../src/demo-enrich-core.js';
import { AI_LOCAL_FLAGS, DEMO_HC_COMPANY_ID, flagAction } from '../src/demo-enrich-items.js';
import { CookieJar, HttpSession, SessionPool, type FetchLike } from '../src/http-session.js';

const API = 'http://localhost:4000';
const ISSUER = 'http://127.0.0.1:4010';

function redirect(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ location });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(null, { status: 302, headers });
}

/** Faux serveur : API + émetteur de développement, journal des requêtes. */
function fakeStack() {
  const seen: { url: string; headers: Headers; method: string }[] = [];
  const fetchFn: FetchLike = async (input, init) => {
    const url = new URL(input);
    const headers = new Headers(init?.headers);
    seen.push({ url: input, headers, method: init?.method ?? 'GET' });
    if (url.pathname === '/api/v1/m0/auth/login') {
      return redirect(`${ISSUER}/authorize?client_id=web&state=s1`, ['bv_oidc_state=s1; HttpOnly']);
    }
    if (url.pathname === '/authorize') {
      const who = url.searchParams.get('login_hint');
      if (url.searchParams.get('state') === 'reauth') {
        return redirect(`http://localhost:3000/esign/return?code=c2&state=reauth`);
      }
      return who === 'inconnu'
        ? redirect(`${API}/api/v1/m0/auth/callback?error=access_denied`)
        : redirect(`${API}/api/v1/m0/auth/callback?code=c1&state=s1`);
    }
    if (url.pathname === '/api/v1/m0/auth/callback') {
      if (url.searchParams.has('error')) return redirect('http://localhost:3000/?error=1');
      return redirect('http://localhost:3000/', [
        'bv_oidc_state=; Max-Age=0',
        'bv_session=sess-42; HttpOnly; Path=/',
      ]);
    }
    if (url.pathname === '/api/v1/m0/esign/reauth/complete') {
      return Response.json({ challengeId: 'ch-1', idToken: 'jeton-frais' });
    }
    if (url.pathname === '/api/v1/m1/echec') {
      return Response.json(
        { code: 'INVALID_STATE', i18nKey: 'm1.errors.x', details: { from: 'a' } },
        { status: 409 },
      );
    }
    return Response.json({ id: 'x', echo: init?.body ? JSON.parse(String(init.body)) : null });
  };
  return { fetchFn, seen };
}

describe('demo:enrich — client HTTP sans navigateur', () => {
  it('pot à témoins : enregistre, remplace et efface (Max-Age=0, valeur vide)', () => {
    const jar = new CookieJar();
    jar.store(['a=1; Path=/', 'b=2; HttpOnly']);
    expect(jar.header()).toBe('a=1; b=2');
    jar.store(['a=3', 'b=; Max-Age=0']);
    expect(jar.get('a')).toBe('3');
    expect(jar.get('b')).toBeUndefined();
    jar.store(['a=']);
    expect(jar.header()).toBe('');
  });

  it('connexion OIDC de développement : login_hint du compte, témoin de session, aucun témoin vers l’émetteur', async () => {
    const { fetchFn, seen } = fakeStack();
    const s = await new HttpSession({ apiUrl: API, fetch: fetchFn }, 'pv_specialist').login();
    expect(s.jar.get('bv_session')).toBe('sess-42');
    expect(s.jar.get('bv_oidc_state')).toBeUndefined();
    const authorize = seen.find((r) => r.url.startsWith(ISSUER));
    expect(new URL(authorize!.url).searchParams.get('login_hint')).toBe('pv_specialist');
    expect(authorize!.headers.get('cookie')).toBeNull();
    const callback = seen.find((r) => r.url.includes('/auth/callback'));
    expect(callback!.headers.get('cookie')).toContain('bv_oidc_state=s1');
  });

  it('connexion refusée : erreur explicite, la session n’est pas mise en cache', async () => {
    const { fetchFn } = fakeStack();
    const pool = new SessionPool({ apiUrl: API, fetch: fetchFn });
    await expect(pool.as('inconnu')).rejects.toThrow(/connexion refusée/);
    await expect(pool.as('inconnu')).rejects.toThrow(/connexion refusée/);
    expect(await pool.as('qa')).toBe(await pool.as('qa'));
  });

  it('écritures : Origin du web, témoin de session, corps JSON ; erreurs sans corps complet', async () => {
    const { fetchFn, seen } = fakeStack();
    const s = await new HttpSession(
      { apiUrl: API, webOrigin: 'http://localhost:3000', fetch: fetchFn },
      'qa',
    ).login();
    const body = await s.ok<{ echo: unknown }>('POST', '/m7/deviations', { a: 1 });
    expect(body.echo).toEqual({ a: 1 });
    const post = seen.at(-1)!;
    expect(post.headers.get('origin')).toBe('http://localhost:3000');
    expect(post.headers.get('cookie')).toContain('bv_session=sess-42');
    await s.ok('GET', '/m7/deviations');
    expect(seen.at(-1)!.headers.get('origin')).toBeNull();
    await expect(s.ok('POST', '/m1/echec', {})).rejects.toThrow(
      /POST \/m1\/echec → 409 INVALID_STATE m1\.errors\.x/,
    );
  });

  it('preuve de signature : réauthentification du même compte, échange du code', async () => {
    const { fetchFn, seen } = fakeStack();
    const s = await new HttpSession({ apiUrl: API, fetch: fetchFn }, 'pv_head').login();
    const proof = await s.esignProof({
      challengeId: 'ch-1',
      reauthUrl: `${ISSUER}/authorize?state=reauth&prompt=login`,
    });
    expect(proof).toEqual({ challengeId: 'ch-1', idToken: 'jeton-frais' });
    const reauth = seen.find((r) => r.url.includes('state=reauth'));
    expect(new URL(reauth!.url).searchParams.get('login_hint')).toBe('pv_head');
    const complete = seen.at(-1)!;
    expect(complete.method).toBe('POST');
    expect(complete.url).toBe(`${API}/api/v1/m0/esign/reauth/complete`);
  });
});

describe('demo:enrich — idempotence', () => {
  it('repère SYNTHÉTIQUE — DEMO-ENRICH <clé> : une clé ne reconnaît pas son préfixe (CAS-1 ≠ CAS-10)', () => {
    const label = enrichLabel('M1-CAS-10', 'texte');
    expect(label).toMatch(/^SYNTHÉTIQUE — DEMO-ENRICH M1-CAS-10 — /);
    expect(containsTag([{ d: label }], 'M1-CAS-10')).toBe(true);
    expect(containsTag([{ d: label }], 'M1-CAS-1')).toBe(false);
  });

  it('empreinte d’horodatage (texte masqué) : secondes 41, millisecondes = index', () => {
    const now = new Date('2026-12-10T15:07:12.345Z');
    const at = stampedInstant(now, 2, 7);
    expect(at).toBe('2026-12-10T13:07:41.007Z');
    expect(hasStamp(at, 7)).toBe(true);
    expect(hasStamp(at, 8)).toBe(false);
    expect(hasStamp('2026-12-10T13:07:40.007Z', 7)).toBe(false);
    expect(hasStamp(undefined, 7)).toBe(false);
    expect(() => stampedInstant(now, 1, 0)).toThrow(RangeError);
  });

  it('flags de l’assistant : valeur déjà appliquée → rien ; demande en attente → approbation ; sinon proposition', () => {
    const at = (s: string) => `2026-12-10T10:00:0${s}.000Z`;
    const change = (id: string, proposed: unknown, status: string, t: string) => ({
      id,
      target: { kind: 'flag', key: 'm2.ai.provider' },
      proposed,
      status,
      createdAt: at(t),
    });
    expect(flagAction([], 'm2.ai.provider', 'fake')).toEqual({ action: 'propose' });
    expect(flagAction([change('1', 'fake', 'applied', '1')], 'm2.ai.provider', 'fake')).toEqual({
      action: 'skip',
    });
    // La dernière valeur appliquée compte (retour à « disabled » après « fake »).
    expect(
      flagAction(
        [change('1', 'fake', 'applied', '1'), change('2', 'disabled', 'applied', '2')],
        'm2.ai.provider',
        'fake',
      ),
    ).toEqual({ action: 'propose' });
    expect(flagAction([change('3', 'fake', 'proposed', '3')], 'm2.ai.provider', 'fake')).toEqual({
      action: 'approve',
      id: '3',
    });
    expect(AI_LOCAL_FLAGS.map(([k]) => k)).toEqual([
      'm2.ai.provider',
      'm2.ai.tokens.max_per_report',
      'm2.ai.tokens.max_per_month',
      'm2.ai.asr_drafting.enabled',
    ]);
  });

  it('numéro de compagnie REP manifestement fictif (jamais un identifiant réel)', () => {
    expect(DEMO_HC_COMPANY_ID).toMatch(/^SYNTH-/);
  });

  it('éléments : présent → sauté, créé, échec isolé (les suivants continuent), résumé par module', async () => {
    const ctx = new EnrichContext(new SessionPool({ apiUrl: API }), {
      products: [],
      substances: [],
    });
    let runs = 0;
    const item = (key: string, present: boolean, fail = false): EnrichItem => ({
      key,
      module: key.slice(0, 2),
      label: key,
      exists: async () => present,
      run: async () => {
        runs += 1;
        if (fail) throw new Error('refus');
        return 'ok';
      },
    });
    const lines: string[] = [];
    const out = await runItems(
      ctx,
      [item('M1-A', true), item('M1-B', false), item('M2-C', false, true), item('M2-D', false)],
      (l) => lines.push(l),
    );
    expect(out.map((o) => o.outcome)).toEqual(['present', 'created', 'failed', 'created']);
    expect(runs).toBe(3);
    expect(lines[2]).toMatch(/^ {2}! M2-C .*échec \(refus\)/);
    expect(summarize(out)).toEqual([
      'M1 : 1 créé(s), 1 déjà présent(s), 0 échec(s)',
      'M2 : 1 créé(s), 0 déjà présent(s), 1 échec(s)',
    ]);
  });
});
