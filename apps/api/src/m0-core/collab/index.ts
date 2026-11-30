/**
 * Collaboration temps réel (lot M0-32) : serveur **Hocuspocus auto-hébergé** (MIT ; aucun
 * service infonuagique TipTap), un document par version brouillon (`document_version:<id>`).
 *
 * - **Authentification** : le jeton du fournisseur est présenté à l'authentificateur de l'API
 *   (session OIDC ou jeton de compte de service, bouchon en développement) ; l'acteur doit pouvoir
 *   modifier le document (`assertEdit`), sinon la connexion est en lecture seule (lecture
 *   permise) ou refusée.
 * - **Chargement** : `yjs_state` s'il existe, sinon le JSON du brouillon (`content_ref`).
 * - **Persistance** (anti-rebond 30 s par défaut) : `yjs_state` et **instantané JSON** validé par
 *   le schéma de l'éditeur dans `content_ref`, révision incrémentée, audit `update` au nom du
 *   dernier auteur. Une version qui n'est plus un brouillon n'est jamais modifiée.
 *
 * @packageDocumentation
 */
import type { IncomingMessage } from 'node:http';
import { Server, type ServerConfiguration } from '@hocuspocus/server';
import {
  BiovigilError,
  type JsonValue,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import {
  applyYState,
  jsonFromYDoc,
  versionIdOfCollabName,
  yStateFromJson,
} from '@biovigil/documents/editor/collab';
import type { DocumentRepository } from '@biovigil/documents/repository';
import { parseTiptapContent } from '@biovigil/documents/repository';
import type { Prisma, PrismaClient } from '@prisma/client';
import type { Authenticator } from '../context/authenticator.js';

/** Contexte d'une connexion collaborative. */
export interface CollabContext {
  ctx: RequestContext;
  versionId: UUID;
}

/** Options du serveur. */
export interface CollabServerOptions {
  db: PrismaClient;
  repository: DocumentRepository;
  authenticator: Authenticator;
  /** Port d'écoute (0 : port libre). */
  port?: number;
  /** Adresse d'écoute (défaut 127.0.0.1). */
  address?: string;
  /** Anti-rebond de la persistance, en ms (défaut 30 000). */
  debounceMs?: number;
}

/** Requête minimale présentée à l'authentificateur. */
function fakeRequest(token: string): IncomingMessage {
  const headers: Record<string, string> = {};
  if (token.startsWith('bv_session=')) headers.cookie = token;
  else headers.authorization = `Bearer ${token}`;
  return { headers, url: '/collab', method: 'GET' } as unknown as IncomingMessage;
}

/** Crée le serveur collaboratif (non démarré : `listen()`). */
export function createCollabServer(options: CollabServerOptions): Server<CollabContext> {
  const debounce = options.debounceMs ?? 30_000;
  const configuration: Partial<ServerConfiguration<CollabContext>> = {
    name: 'biovigil-collab',
    port: options.port ?? 0,
    address: options.address ?? '127.0.0.1',
    quiet: true,
    stopOnSignals: false,
    debounce,
    maxDebounce: debounce,
    websocketOptions: { maxPayload: 4 * 1024 * 1024 },
    async onAuthenticate(data) {
      const versionId = versionIdOfCollabName(data.documentName) as UUID | undefined;
      if (!versionId) throw new BiovigilError('VALIDATION', 'errors.collab.document_name');
      const { actor } = await options.authenticator.authenticate(fakeRequest(data.token));
      if (!actor) throw new BiovigilError('UNAUTHENTICATED', 'errors.unauthenticated');
      const ctx: RequestContext = {
        actor,
        locale: 'fr',
        correlationId: `collab:${data.socketId}`,
      };
      const { version, document } = await options.repository.requireVersion(versionId);
      let canEdit = version.status === 'draft' && !version.lockedAt;
      if (canEdit) {
        try {
          await options.repository.assertEdit(ctx, document);
        } catch {
          canEdit = false;
        }
      }
      if (!canEdit) {
        await options.repository.assertRead(ctx, document);
        data.connectionConfig.readOnly = true;
      }
      return { ctx, versionId };
    },
    async onLoadDocument(data) {
      const versionId = versionIdOfCollabName(data.documentName) as UUID;
      const v = await options.db.documentVersion.findUniqueOrThrow({ where: { id: versionId } });
      const state = v.yjsState
        ? new Uint8Array(v.yjsState)
        : yStateFromJson(v.contentRef ?? { type: 'doc', content: [] });
      applyYState(data.document, state);
      return data.document;
    },
    async onStoreDocument(data) {
      const last = data.lastContext;
      if (!last?.ctx) return;
      const versionId = last.versionId;
      const json = parseTiptapContent(jsonFromYDoc(data.document)) as unknown as JsonValue;
      const { encodeStateAsUpdate } = await import('yjs');
      const state = Buffer.from(encodeStateAsUpdate(data.document));
      await options.db.$transaction(async (tx) => {
        const n = await tx.documentVersion.updateMany({
          where: { id: versionId, status: 'draft', lockedAt: null },
          data: {
            yjsState: state,
            contentRef: json as Prisma.InputJsonValue,
            revision: { increment: 1 },
          },
        });
        if (n.count === 0) return;
        await options.repository.deps.audit.record(
          { ...last.ctx, tx: tx as unknown as TxClient },
          {
            action: 'update',
            entity: { module: 'm0', type: 'document_version', id: versionId },
            after: { contentSaved: true, via: 'collaboration' },
            reason: 'Enregistrement du brouillon collaboratif',
            metadata: { clients: data.clientsCount },
          },
        );
      });
    },
  };
  return new Server<CollabContext>(configuration);
}
