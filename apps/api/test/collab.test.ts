/**
 * Lot M0-32 : collaboration temps réel (Hocuspocus auto-hébergé) — deux clients simultanés
 * convergent, la reconnexion ne perd rien, l'état est persisté (`yjs_state` + instantané JSON) et
 * audité ; un lecteur sans droit de modification est en lecture seule. Données synthétiques.
 */
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import * as Y from 'yjs';
import type { UUID } from '@biovigil/contracts';
import { collabDocumentName } from '@biovigil/documents/editor/collab';
import type { DocumentRepository } from '@biovigil/documents/repository';
import { createCollabServer } from '../src/m0-core/collab/index.js';
import { AUTHENTICATOR } from '../src/m0-core/core.module/tokens.js';
import { DOCUMENT_REPOSITORY } from '../src/m0-core/documents/index.js';
import { M0_MANIFEST } from '../src/m0-core/platform/index.js';
import type { Authenticator } from '../src/m0-core/context/authenticator.js';
import { devStubToken } from '../src/m0-core/context/authenticator.js';
import { NODE_CODE, seedDocumentFixtures, sopContent } from './support/documents.js';
import { hasDatabase } from './support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from './support/platform.js';

const until = async (cond: () => boolean | Promise<boolean>, ms = 10_000) => {
  const t0 = Date.now();
  while (!(await cond())) {
    if (Date.now() - t0 > ms) throw new Error('délai dépassé');
    await new Promise((r) => setTimeout(r, 50));
  }
};

/** Texte d'un document collaboratif (fragment `default`). */
const textOf = (doc: Y.Doc) => doc.getXmlFragment('default').toString();

/** Ajoute un paragraphe à la fin du fragment partagé. */
function appendParagraph(doc: Y.Doc, text: string) {
  const frag = doc.getXmlFragment('default');
  const p = new Y.XmlElement('paragraph');
  p.insert(0, [new Y.XmlText(text)]);
  frag.insert(frag.length, [p]);
}

describe.skipIf(!hasDatabase)('M0-32 : collaboration temps réel', () => {
  let env: PlatformTestEnv;
  let server: ReturnType<typeof createCollabServer>;
  let url: string;
  const ids: Record<string, UUID> = {};
  const providers: HocuspocusProvider[] = [];

  const connect = (who: UUID, roles: string[], document = new Y.Doc()) => {
    const websocketProvider = new HocuspocusProviderWebsocket({
      url,
      WebSocketPolyfill: WebSocket,
    });
    const provider = new HocuspocusProvider({
      websocketProvider,
      name: collabDocumentName(ids.version!),
      document,
      token: devStubToken({ sub: who, roles: roles as never }),
      onAuthenticationFailed: ({ reason }) => {
        throw new Error(`authentification refusée : ${reason}`);
      },
    });
    provider.attach();
    providers.push(provider);
    return provider;
  };

  beforeAll(async () => {
    env = await createPlatformTestEnv('m032', { app: { modules: [{ manifest: M0_MANIFEST }] } });
    await seedDocumentFixtures(env.db.prisma);
    ids.a = await env.user('pv_specialist', 'Rédactrice A (synthétique)');
    ids.b = await env.user('pv_specialist', 'Rédacteur B (synthétique)');
    ids.reader = await env.user('read_only_auditor', 'Lecteur fictif');
    const res = await request(env.app.getHttpServer() as Parameters<typeof request>[0])
      .post('/api/v1/m0/documents')
      .set(env.as(ids.a!, ['pv_specialist']))
      .send({
        type: 'sop',
        title: 'SOP collaborative',
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: { kind: 'generated', tiptapJson: sopContent('Texte initial.') },
      });
    expect(res.status).toBe(201);
    ids.version = res.body.currentVersion.id;
    server = createCollabServer({
      db: env.db.prisma,
      repository: env.app.get<DocumentRepository>(DOCUMENT_REPOSITORY),
      authenticator: env.app.get<Authenticator>(AUTHENTICATOR),
      port: 0,
      debounceMs: 100,
    });
    await server.listen();
    url = server.webSocketURL;
  }, 240_000);

  afterAll(async () => {
    for (const p of providers) p.destroy();
    await server?.destroy();
    await env?.close();
  });

  it('deux clients simultanés convergent ; reconnexion sans perte ; persistance auditée', async () => {
    const a = connect(ids.a!, ['pv_specialist']);
    const b = connect(ids.b!, ['pv_specialist']);
    await until(() => a.isSynced && b.isSynced);
    expect(textOf(a.document)).toContain('Texte initial.');
    appendParagraph(a.document, 'Ajout de A.');
    appendParagraph(b.document, 'Ajout de B.');
    await until(
      () =>
        textOf(a.document) === textOf(b.document) &&
        textOf(a.document).includes('Ajout de B.') &&
        textOf(b.document).includes('Ajout de A.'),
    );
    // B se déconnecte ; A continue ; B revient et récupère tout.
    b.disconnect();
    appendParagraph(a.document, 'Pendant l’absence de B.');
    await new Promise((r) => setTimeout(r, 200));
    await b.connect();
    await until(() => textOf(b.document).includes('Pendant l’absence de B.'));
    // Persistance : `yjs_state` et instantané JSON du brouillon.
    await until(async () => {
      const v = await env.db.prisma.documentVersion.findUniqueOrThrow({
        where: { id: ids.version! },
      });
      return (
        JSON.stringify(v.contentRef).includes('Pendant l’absence de B.') && v.yjsState !== null
      );
    });
    const audit = await env.db.prisma.auditEvent.findMany({
      where: { entityId: ids.version!, action: 'update' },
    });
    expect(audit.length).toBeGreaterThan(0);
  });

  it('un lecteur sans droit de modification est en lecture seule', async () => {
    const r = connect(ids.reader!, ['read_only_auditor']);
    await until(() => r.isSynced);
    appendParagraph(r.document, 'Tentative du lecteur.');
    await new Promise((res) => setTimeout(res, 400));
    const v = await env.db.prisma.documentVersion.findUniqueOrThrow({
      where: { id: ids.version! },
    });
    expect(JSON.stringify(v.contentRef)).not.toContain('Tentative du lecteur.');
  });
});
