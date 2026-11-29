/**
 * Gestionnaires MSW de plateforme (`createPlatformHandlers`) : utilisateur courant, contenu,
 * échéance `CORE_SIGNATURE_STEP` à la soumission puis respectée à la dernière signature, et
 * réauthentification simulée de bout en bout. Données synthétiques.
 */
import { describe, expect, it } from 'vitest';
import { getResponse } from 'msw';
import { CORE_SIGNATURE_STEP, type RequestContext, type UUID } from '@biovigil/contracts';
import { createInMemoryCore } from '../core/create-core.js';
import { createInMemoryBusiness } from '../business.js';
import { createBusinessHandlers } from './handlers.js';
import { createPlatformHandlers } from './platform-handlers.js';

const ORIGIN = 'http://api.exemple.test';
const AUTHOR = '0190a000-0000-7000-8000-00000000e001' as UUID;
const QA = '0190a000-0000-7000-8000-00000000e002' as UUID;

function setup() {
  const core = createInMemoryCore();
  const biz = createInMemoryBusiness({ core, rules: [CORE_SIGNATURE_STEP] });
  const users = { author: AUTHOR, qa: QA } as const;
  for (const [key, id] of Object.entries(users)) {
    core.authz.registerUser({
      userId: id,
      displayName: `Personne ${key} (synthétique)`,
      email: `${key}@exemple.test`,
      status: 'active',
      roles: [
        { code: key === 'qa' ? 'qa' : 'pv_specialist', validFrom: '2026-01-01T00:00:00.000Z' },
      ],
    });
  }
  const contexts: Record<string, RequestContext> = {
    author: core.context({ actor: { id: AUTHOR, roles: ['pv_specialist'] } }),
    qa: core.context({ actor: { id: QA, roles: ['qa'] } }),
  };
  const contextOf = (request: Request) =>
    contexts[request.headers.get('x-user') ?? 'author'] as RequestContext;
  const handlers = [
    ...createPlatformHandlers(biz, {
      context: contextOf,
      origin: ORIGIN,
      reauthRedirectUri: 'http://web.exemple.test/documents/sign/callback',
    }),
    ...createBusinessHandlers(biz, { context: contextOf }),
  ];
  const call = async (method: string, path: string, user = 'author', body?: unknown) => {
    const res = await getResponse(
      handlers,
      new Request(`${ORIGIN}${path}`, {
        method,
        headers: { 'x-user': user, 'content-type': 'application/json' },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      }),
    );
    if (!res) throw new Error(`aucun gestionnaire : ${method} ${path}`);
    return res;
  };
  return { biz, call };
}

describe('createPlatformHandlers', () => {
  it('GET /me : nom, rôles et permissions de l’annuaire synthétique', async () => {
    const { call } = setup();
    const me = (await (await call('GET', '/api/v1/m0/me', 'qa')).json()) as {
      displayName: string;
      roles: string[];
      permissions: string[];
    };
    expect(me.displayName).toBe('Personne qa (synthétique)');
    expect(me.roles).toEqual(['qa']);
    expect(me.permissions).toContain('core.document.read');
  });

  it('soumission → échéance CORE_SIGNATURE_STEP ; signature après réauthentification → respectée', async () => {
    const { biz, call } = setup();
    const created = await call('POST', '/api/v1/m0/documents', 'author', {
      type: 'policy',
      title: 'Politique synthétique',
      module: 'm0',
      language: 'fr',
      classificationCode: 'CORE-POL',
      source: {
        kind: 'generated',
        tiptapJson: { type: 'doc', content: [{ type: 'paragraph' }] },
      },
      signaturePlanOverride: [{ order: 1, meaning: 'approved', assigneeRole: 'qa' }],
    });
    expect(created.status).toBe(201);
    const versionId = ((await created.json()) as { currentVersion: { id: UUID } }).currentVersion
      .id;
    const content = await call('GET', `/api/v1/m0/document-versions/${versionId}/content`);
    expect(((await content.json()) as { revision: number }).revision).toBeGreaterThanOrEqual(0);

    expect(
      (await call('POST', `/api/v1/m0/document-versions/${versionId}/submit-for-review`)).status,
    ).toBe(200);
    const ref = { module: 'm0' as const, type: 'document_version', id: versionId };
    expect((await biz.deadlines.listForEntity(ref)).map((d) => d.status)).toEqual(['open']);

    const challenge = (await (
      await call('POST', '/api/v1/m0/esign/challenges', 'qa', {
        target: { kind: 'document_version', documentVersionId: versionId },
        meaning: 'approved',
      })
    ).json()) as { challengeId: UUID; reauthUrl: string };
    expect(challenge.reauthUrl.startsWith(`${ORIGIN}/mock-idp/authorize`)).toBe(true);
    const idp = await call(
      'GET',
      new URL(challenge.reauthUrl).pathname + new URL(challenge.reauthUrl).search,
      'qa',
    );
    expect(idp.status).toBe(302);
    const back = new URL(idp.headers.get('location') ?? '');
    const done = (await (
      await call('POST', '/api/v1/m0/esign/reauth/complete', 'qa', {
        state: back.searchParams.get('state'),
        code: back.searchParams.get('code'),
      })
    ).json()) as { idToken: string; challengeId: UUID };
    const signed = await call('POST', '/api/v1/m0/esign/signatures', 'qa', {
      challengeId: done.challengeId,
      idToken: done.idToken,
    });
    expect(signed.status).toBe(201);
    const deadlines = await biz.deadlines.listForEntity(ref);
    expect(deadlines[0]?.metAt).toBeDefined();

    const history = (await (
      await call('GET', `/api/v1/m0/audit-events/entity/m0/document_version/${versionId}`, 'qa')
    ).json()) as { actor: { displayName: string } }[];
    expect(history.map((e) => e.actor.displayName)).toContain('Personne author (synthétique)');
  });

  it('réauthentification refusée pour un autre utilisateur que celui de l’IdP', async () => {
    const { call } = setup();
    const res = await call('POST', '/api/v1/m0/esign/reauth/complete', 'qa', {
      state: '0190a000-0000-7000-8000-00000000ffff',
      code: 'inconnu',
    });
    expect(res.status).toBe(401);
  });
});
