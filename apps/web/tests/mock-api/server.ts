/**
 * Serveur d'API **simulé** de BioVigil pour le développement et les tests Playwright (lot M0-35).
 *
 * Il sert, sur `http://127.0.0.1:${MOCK_API_PORT}`, les gestionnaires MSW des routes M0 de
 * `@biovigil/testing` (`createBusinessHandlers`), précédés de quelques gestionnaires propres à la
 * démonstration : utilisateur courant (`/me`), contenu d'une version, historique d'audit,
 * référentiels, planification des échéances `CORE_SIGNATURE_STEP`, réauthentification OIDC
 * simulée (`/mock-idp/authorize` puis `/esign/reauth/complete`) et téléchargement des fichiers.
 *
 * L'utilisateur est choisi par le témoin `bv_mock_user` (`author`, `reviewer`, `approver`) ;
 * aucune donnée réelle, aucun secret.
 *
 *   pnpm --filter @biovigil/web mock-api
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import {
  auditEventViewSchema,
  isBiovigilError,
  m0Api,
  signatureChallengeSchema,
  signatureViewSchema,
  type UUID,
} from '@biovigil/contracts';
import { createM0MergeFieldProviders, MergeFieldRegistry } from '@biovigil/documents/merge';
import { createBusinessHandlers } from '@biovigil/testing';
import { getResponse, http, HttpResponse, type HttpHandler } from 'msw';
import { z } from 'zod';
import {
  closeStepDeadline,
  createMockState,
  MOCK_USERS,
  submitWithDeadlines,
  type MockUserKey,
} from './seed';

const PORT = Number(process.env.MOCK_API_PORT ?? 4010);
const ORIGIN = `http://127.0.0.1:${PORT}`;
/** Page de retour de la réauthentification (enregistrée auprès de l'IdP dans la vraie API). */
const REDIRECT_URI =
  process.env.ESIGN_REAUTH_REDIRECT_URI ??
  `http://127.0.0.1:${process.env.E2E_PORT ?? 3100}/documents/sign/callback`;
const API = '/api/v1/m0';

const state = await createMockState();
const { biz } = state;

function userOf(request: Request): MockUserKey {
  const cookie = request.headers.get('cookie') ?? '';
  const m = /(?:^|;\s*)bv_mock_user=(author|reviewer|approver)/.exec(cookie);
  return (m?.[1] as MockUserKey | undefined) ?? 'author';
}
const contextOf = (request: Request) => state.contextFor(userOf(request));

/** Exécute un gestionnaire et convertit les erreurs BioVigil en réponse d'erreur du contrat. */
async function guarded(request: Request, fn: () => Promise<Response>): Promise<Response> {
  const correlationId = request.headers.get('x-correlation-id') ?? 'mock-correlation';
  try {
    return await fn();
  } catch (e) {
    if (isBiovigilError(e)) {
      return HttpResponse.json(e.toResponse(correlationId), { status: e.httpStatus });
    }
    console.error(e);
    return HttpResponse.json(
      { error: { code: 'INVALID_STATE', i18nKey: 'errors.internal', correlationId } },
      { status: 500 },
    );
  }
}

/** Codes de réauthentification en attente (code → défi, utilisateur). */
const reauthCodes = new Map<string, { challengeId: UUID; user: MockUserKey }>();

const demoHandlers: HttpHandler[] = [
  http.get(`*${API}/me`, ({ request }) =>
    guarded(request, async () => {
      const key = userOf(request);
      const u = MOCK_USERS[key];
      const ctx = contextOf(request);
      return HttpResponse.json(
        m0Api.meResponseSchema.parse({
          id: u.id,
          email: u.email,
          displayName: u.displayName,
          locale: 'fr',
          status: 'active',
          isServiceAccount: false,
          roles: [...u.roles],
          permissions: [...ctx.actor.permissions].sort(),
          flags: {},
          esignDeclarationVersion: '1',
        }),
      );
    }),
  ),
  // Provisoire (demande de contrat m0-documents-ui) : contenu et révision d'une version.
  http.get(`*${API}/document-versions/:id/content`, ({ request, params }) =>
    guarded(request, async () => {
      const id = params.id as UUID;
      biz.documents.getVersion(id);
      return HttpResponse.json({
        tiptapJson: biz.documents.versionContent(id) ?? { type: 'doc', content: [] },
        revision: biz.documents.versionRevision(id) ?? 0,
      });
    }),
  ),
  http.post(`*${API}/document-versions/:id/submit-for-review`, ({ request, params }) =>
    guarded(request, async () => {
      const view = await submitWithDeadlines(biz, contextOf(request), params.id as UUID);
      return HttpResponse.json(view);
    }),
  ),
  http.post(`*${API}/esign/challenges`, ({ request }) =>
    guarded(request, async () => {
      const body = (await request.json()) as never;
      const challenge = await biz.esign.createChallenge(contextOf(request), body);
      const nonce = new URL(challenge.reauthUrl).searchParams.get('nonce') ?? '';
      const reauthUrl =
        `${ORIGIN}/mock-idp/authorize?prompt=login&max_age=0&acr_values=mfa` +
        `&nonce=${nonce}&state=${challenge.challengeId}`;
      return HttpResponse.json(signatureChallengeSchema.parse({ ...challenge, reauthUrl }), {
        status: 201,
      });
    }),
  ),
  http.post(`*${API}/esign/reauth/complete`, ({ request }) =>
    guarded(request, async () => {
      const body = z
        .object({ state: z.string().uuid(), code: z.string().min(1) })
        .strict()
        .parse(await request.json());
      const pending = reauthCodes.get(body.code);
      reauthCodes.delete(body.code);
      const user = userOf(request);
      if (!pending || pending.challengeId !== body.state || pending.user !== user) {
        return HttpResponse.json(
          { error: { code: 'REAUTH_REQUIRED', i18nKey: 'esign.errors.reauth_failed' } },
          { status: 401 },
        );
      }
      const idToken = biz.oidc.issueIdToken({
        sub: MOCK_USERS[user].id,
        nonce: biz.esign.nonceOf(pending.challengeId) ?? '',
        name: MOCK_USERS[user].displayName,
      });
      return HttpResponse.json({ purpose: 'signature', challengeId: pending.challengeId, idToken });
    }),
  ),
  http.post(`*${API}/esign/signatures`, ({ request }) =>
    guarded(request, async () => {
      const ctx = contextOf(request);
      const signature = await biz.esign.sign(ctx, (await request.json()) as never);
      const target = biz.esign.targetOf(signature.id);
      if (target?.kind === 'document_version') {
        await closeStepDeadline(biz, ctx, target.versionId, signature.id);
      }
      return HttpResponse.json(signatureViewSchema.parse(signature), { status: 201 });
    }),
  ),
  http.get(`*${API}/audit-events/entity/:module/:type/:id`, ({ request, params }) =>
    guarded(request, async () => {
      const entity = { module: params.module, type: params.type, id: params.id } as never;
      const events = await biz.core.audit.history(contextOf(request), entity);
      return HttpResponse.json(z.array(auditEventViewSchema).parse(events));
    }),
  ),
  http.get(`*${API}/referentials/:kind`, ({ request, params }) =>
    guarded(request, async () => {
      const products = await biz.core.referentials.listProducts();
      const items =
        params.kind === 'product'
          ? products
          : params.kind === 'presentation'
            ? products.flatMap((p) => p.presentations)
            : [];
      return HttpResponse.json({ items, total: items.length });
    }),
  ),
  http.get(`*${API}/files/:id/download-url`, ({ request, params }) =>
    guarded(request, async () => {
      const memory = await biz.core.storage.signedDownloadUrl(
        contextOf(request),
        params.id as UUID,
        300,
      );
      return HttpResponse.json({
        url: `${ORIGIN}/mock-files/${String(params.id)}?u=${encodeURIComponent(memory)}`,
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
      });
    }),
  ),
  http.get('*/mock-files/:id', ({ request }) =>
    guarded(request, async () => {
      const memory = new URL(request.url).searchParams.get('u') ?? '';
      const { fileId, bytes } = biz.core.storage.resolveSignedUrl(memory);
      const head = biz.core.storage.head(fileId);
      return new HttpResponse(bytes, {
        headers: {
          'content-type': head?.mime ?? 'application/octet-stream',
          'content-disposition': `attachment; filename="${head?.filename ?? fileId}"`,
        },
      });
    }),
  ),
  // IdP simulé : réauthentification « réussie » (MFA comprise) puis retour vers l'application.
  http.get('*/mock-idp/authorize', ({ request }) => {
    const url = new URL(request.url);
    const challengeId = (url.searchParams.get('state') ?? '') as UUID;
    const code = randomUUID();
    reauthCodes.set(code, { challengeId, user: userOf(request) });
    const back = new URL(REDIRECT_URI);
    back.searchParams.set('state', challengeId);
    back.searchParams.set('code', code);
    return new HttpResponse(null, { status: 302, headers: { location: back.toString() } });
  }),
];

/** Champs fusionnés de M0 offerts à l'insertion (définitions seulement : aucune résolution ici). */
function m0MergeFields() {
  const unused = () => Promise.reject(new Error('résolution non servie par l’API simulée'));
  const registry = new MergeFieldRegistry();
  const providers = createM0MergeFieldProviders({
    getOrganization: unused,
    getProduct: unused,
    getSubstance: unused,
    getPresentation: unused,
    getAuthorization: unused,
    listPersonsByRole: unused,
    getDocumentVersion: unused,
    getUserDisplayName: unused,
    now: () => new Date(),
  });
  for (const provider of providers) registry.register(provider);
  return registry
    .list({ confidentiality: 'internal' })
    .map(({ namespace, key, labelKey, type, pii }) => ({ namespace, key, labelKey, type, pii }));
}

const handlers = [
  ...demoHandlers,
  ...createBusinessHandlers(biz, { context: contextOf, mergeFields: m0MergeFields() }),
];

function cors(req: IncomingMessage, res: ServerResponse) {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('access-control-allow-credentials', 'true');
    res.setHeader('vary', 'origin');
  }
}

async function toRequest(req: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === 'string') headers.set(k, v);
    else if (Array.isArray(v)) headers.set(k, v.join(', '));
  }
  const method = req.method ?? 'GET';
  return new Request(`${ORIGIN}${req.url ?? '/'}`, {
    method,
    headers,
    ...(method === 'GET' || method === 'HEAD' || chunks.length === 0
      ? {}
      : { body: Buffer.concat(chunks) }),
  });
}

const server = createServer((req, res) => {
  void (async () => {
    cors(req, res);
    if (req.method === 'OPTIONS') {
      res.setHeader('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('access-control-allow-headers', 'content-type,x-correlation-id');
      res.setHeader('access-control-max-age', '600');
      res.writeHead(204).end();
      return;
    }
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
      return;
    }
    const request = await toRequest(req);
    const response = await getResponse(handlers, request);
    if (!response) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'NOT_FOUND', i18nKey: 'errors.not_found' } }));
      return;
    }
    response.headers.forEach((value, key) => res.setHeader(key, value));
    res.writeHead(response.status);
    res.end(Buffer.from(await response.arrayBuffer()));
  })().catch((e: unknown) => {
    console.error(e);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
});

server.listen(PORT, '127.0.0.1', () => {
  process.stdout.write(`API simulée BioVigil : ${ORIGIN}${API}\n`);
});
