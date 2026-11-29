/**
 * Serveur d'API **simulé** de BioVigil pour le développement et les tests Playwright (lot M0-35).
 *
 * Il sert, sur `http://127.0.0.1:${MOCK_API_PORT}`, les gestionnaires MSW des routes M0 de
 * `@biovigil/testing` : `createPlatformHandlers` (utilisateur courant `/me`, contenu d'une
 * version, historique d'audit, référentiels, échéances `CORE_SIGNATURE_STEP`, réauthentification
 * OIDC simulée, téléchargement des fichiers) puis `createBusinessHandlers`.
 *
 * L'utilisateur est choisi par le témoin `bv_mock_user` (`author`, `reviewer`, `approver`) ;
 * aucune donnée réelle, aucun secret.
 *
 *   pnpm --filter @biovigil/web mock-api
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createM0MergeFieldProviders, MergeFieldRegistry } from '@biovigil/documents/merge';
import { createBusinessHandlers, createPlatformHandlers } from '@biovigil/testing';
import { getResponse } from 'msw';
import { createAuditHandlers } from './audit';
import { createReferentialHandlers } from './referentials';
import { createRetentionHandlers } from './retention';
import { createTemplateHandlers } from './templates';
import { createImportHandlers } from './imports';
import { createMockState, type MockUserKey } from './seed';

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
  const m = /(?:^|;\s*)bv_mock_user=(author|reviewer|approver|admin|inspector)/.exec(cookie);
  return (m?.[1] as MockUserKey | undefined) ?? 'author';
}
const contextOf = (request: Request) => state.contextFor(userOf(request));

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
  ...createReferentialHandlers(biz, contextOf),
  ...createAuditHandlers(biz, contextOf),
  ...createRetentionHandlers(contextOf),
  ...createTemplateHandlers(biz, contextOf),
  ...createImportHandlers(biz, contextOf),
  ...createPlatformHandlers(biz, {
    context: contextOf,
    origin: ORIGIN,
    reauthRedirectUri: REDIRECT_URI,
  }),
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
