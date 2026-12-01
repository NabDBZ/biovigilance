/**
 * Gestionnaires MSW des routes REST métier de M0 (`packages/contracts/src/api/m0`), adossés aux
 * simulacres en mémoire : documents, gabarits, signatures, imports, recherche, échéances,
 * tâches, notifications. Les entrées sont validées par les schémas du catalogue, les sorties
 * revalidées par le schéma de réponse (un écart de contrat fait échouer le test en 500).
 *
 * S'y ajoutent les routes `files` (téléversement, URL signée) et les gels juridiques
 * (`placeLegalHold`, `releaseLegalHold`), dont les documents dépendent. Les autres routes de
 * plateforme (auth, utilisateurs, rôles, audit, destructions, référentiels, configuration,
 * inspection, confidentialité, santé, accueil) ne sont pas servies ici.
 *
 * @packageDocumentation
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  isBiovigilError,
  m0Api,
  type ApiRouteDef,
  type HolidayCalendar,
  type IsoDate,
  type JsonValue,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import type { z } from 'zod';
import { uuidv7 } from '../core/ids.js';
import { fail, paginate } from '../business-support.js';
import type { InMemoryBusiness } from '../business.js';

/** Jour férié servi par `GET /holidays` (données synthétiques fournies par le test). */
export interface HolidayRow {
  id: UUID;
  calendar: HolidayCalendar;
  date: IsoDate;
  nameFr: string;
  nameEn: string;
  sourceUrl: string;
  approvedBy?: UUID;
}

/** Options des gestionnaires. */
export interface BusinessHandlersOptions {
  /** Origine des requêtes interceptées ; défaut `*` (toute origine). */
  baseUrl?: string;
  /** Contexte de la requête (défaut : acteur par défaut du cœur, `core.ctx`). */
  context?: (request: Request) => RequestContext;
  holidays?: HolidayRow[];
  mergeFields?: {
    namespace: string;
    key: string;
    labelKey: string;
    type: 'text' | 'date' | 'number' | 'list';
    pii: boolean;
  }[];
}

interface CallArgs {
  ctx: RequestContext;
  params: Record<string, unknown>;
  query: Record<string, unknown>;
  body: Record<string, unknown>;
  request: Request;
}

type Impl = (a: CallArgs) => Promise<unknown>;

/** Opérations servies hors des étiquettes métier (fichiers, gels juridiques). */
export const BUSINESS_EXTRA_OPERATIONS = [
  'uploadFile',
  'getFileDownloadUrl',
  'placeLegalHold',
  'releaseLegalHold',
] as const;

/** Étiquettes (tags) des routes servies par ces gestionnaires. */
export const BUSINESS_ROUTE_TAGS = [
  'documents',
  'templates',
  'esign',
  'imports',
  'search',
  'deadlines',
  'tasks',
  'notifications',
] as const;

function toMswPath(path: string): string {
  return path.replace(/\{([A-Za-z]+)\}/g, ':$1');
}

function parseWith(
  schema: z.ZodTypeAny | undefined,
  value: unknown,
  where: string,
): Record<string, unknown> {
  if (!schema) return {};
  const r = schema.safeParse(value);
  if (!r.success) {
    fail('VALIDATION', 'errors.validation', {
      where,
      paths: r.error.issues.map((i) => i.path.join('.')),
    });
  }
  return (r.data ?? {}) as Record<string, unknown>;
}

/**
 * Chaîne de requête → objet : une clé répétée (ou dont le schéma attend un tableau) devient un
 * tableau.
 */
function queryObject(url: URL, route: ApiRouteDef): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const shape = (route.request?.query as { shape?: Record<string, z.ZodTypeAny> } | undefined)
    ?.shape;
  for (const key of new Set(url.searchParams.keys())) {
    const all = url.searchParams.getAll(key);
    const field = shape?.[key];
    const inner =
      field && 'unwrap' in field ? (field as z.ZodOptional<z.ZodTypeAny>).unwrap() : field;
    out[key] =
      all.length > 1 || (inner?.def as { type?: string } | undefined)?.type === 'array'
        ? all
        : all[0];
  }
  return out;
}

function parseJson(raw: string): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return fail('VALIDATION', 'errors.invalid_json');
  }
}

function checkAccess(route: ApiRouteDef, ctx: RequestContext): void {
  const access = route.access;
  if (
    access === 'public' ||
    access === 'session' ||
    access === 'internal' ||
    access === 'esign.by_meaning'
  )
    return;
  if (access === 'service_account') {
    if (ctx.actor.kind !== 'service') fail('FORBIDDEN', 'errors.forbidden', { access });
    return;
  }
  if (!ctx.actor.permissions.has(access))
    fail('FORBIDDEN', 'errors.forbidden', { permission: access });
}

const id = (a: CallArgs) => a.params.id as UUID;

/** Construit les implémentations des opérations métier. */
function implementations(
  svc: InMemoryBusiness,
  options: BusinessHandlersOptions,
): Record<string, Impl> {
  const comments = new Map<
    UUID,
    {
      id: UUID;
      documentVersionId: UUID;
      threadId: UUID;
      anchorId?: string;
      authorId: UUID;
      body: string;
      createdAt: string;
      resolvedAt?: string;
      resolvedBy?: UUID;
    }
  >();
  const changeRequests: { id: UUID; holiday: JsonValue }[] = [];
  const newId = () => uuidv7(svc.core.clock.now());
  const now = () => svc.core.clock.nowIso();
  const d = svc.documents;
  return {
    // Fichiers
    uploadFile: async (a) => {
      const form = await a.request.formData();
      const file = form.get('file');
      if (!file || typeof file === 'string')
        fail('VALIDATION', 'errors.validation', { paths: ['file'] });
      return svc.core.storage.put(a.ctx, {
        bytes: new Uint8Array(await file.arrayBuffer()),
        mime: file.type || 'application/octet-stream',
        filename: file.name || 'fichier',
      });
    },
    getFileDownloadUrl: async (a) => {
      const ttl = 300;
      const url = await svc.core.storage.signedDownloadUrl(a.ctx, id(a), ttl);
      return {
        url,
        expiresAt: new Date(svc.core.clock.now().getTime() + ttl * 1000).toISOString(),
      };
    },
    // Gels juridiques
    placeLegalHold: async (a) => {
      const { holdId } = await d.setLegalHold(
        a.ctx,
        a.body.scope as never,
        a.body.reason as string,
      );
      return d.legalHold(holdId);
    },
    releaseLegalHold: async (a) => {
      await d.releaseLegalHold(a.ctx, id(a), a.body.reason as string);
      return d.legalHold(id(a));
    },
    // Documents
    createDocument: (a) => d.create(a.ctx, a.body as never),
    listDocuments: async (a) => {
      const q = a.query as {
        entityModule?: string;
        entityType?: string;
        entityId?: UUID;
        type?: string[];
        status?: string[];
        cursor?: string;
        limit?: number;
      };
      const all =
        q.entityModule && q.entityType && q.entityId
          ? await d.listForEntity(a.ctx, {
              module: q.entityModule as never,
              type: q.entityType,
              id: q.entityId,
            })
          : d.listAll();
      const items = all
        .filter((x) => !q.type || q.type.includes(x.type))
        .filter((x) => !q.status || q.status.includes(x.currentVersion.status));
      return paginate(items, q);
    },
    getDocument: (a) => d.get(a.ctx, id(a)),
    updateVersionContent: (a) => d.updateContent(a.ctx, id(a), a.body as never),
    createVersion: (a) => d.newVersion(a.ctx, id(a), a.body as never),
    submitVersionForReview: (a) => d.submitForReview(a.ctx, id(a)),
    rejectVersion: (a) => d.reject(a.ctx, id(a), a.body.reason as string),
    retireVersion: (a) =>
      d.retire(a.ctx, id(a), a.body.reason as string, a.body.signatureId as UUID),
    markVersionSubmitted: (a) =>
      d.markSubmitted(a.ctx, id(a), a.body.submissionId as UUID, a.body.signatureId as UUID),
    compareVersions: (a) => d.compare(a.ctx, a.query.from as UUID, a.query.to as UUID),
    linkDocument: (a) => d.link(a.ctx, id(a), a.body.entity as never, a.body.role as string),
    unlinkDocument: (a) => d.unlink(a.ctx, id(a), a.body.entity as never, a.body.reason as string),
    listComments: async (a) => {
      d.getVersion(id(a));
      return [...comments.values()].filter((c) => c.documentVersionId === id(a));
    },
    createComment: async (a) => {
      const v = d.getVersion(id(a));
      if (v.status !== 'draft' && v.status !== 'in_review')
        fail('LOCKED', 'documents.errors.version_locked');
      const cid = newId();
      const c = {
        id: cid,
        documentVersionId: id(a),
        threadId: (a.body.threadId as UUID | undefined) ?? cid,
        ...(a.body.anchorId ? { anchorId: a.body.anchorId as string } : {}),
        authorId: a.ctx.actor.id,
        body: a.body.body as string,
        createdAt: now(),
      };
      comments.set(cid, c);
      return c;
    },
    updateComment: async (a) => {
      const c = comments.get(a.params.commentId as UUID);
      if (!c || c.documentVersionId !== id(a))
        fail('NOT_FOUND', 'documents.errors.comment_not_found');
      if (c.authorId !== a.ctx.actor.id && !a.body.resolved)
        fail('FORBIDDEN', 'documents.errors.comment_author');
      c.body = a.body.body as string;
      if (a.body.resolved) {
        c.resolvedAt = now();
        c.resolvedBy = a.ctx.actor.id;
      }
      return c;
    },
    exportVersion: async (a) => {
      const r =
        a.body.format === 'docx'
          ? await svc.exports.renderDocx(
              a.ctx,
              id(a),
              a.body.language ? { language: a.body.language as never } : {},
            )
          : await svc.exports.renderPdfA(
              a.ctx,
              id(a),
              a.body.language ? { language: a.body.language as never } : {},
            );
      return { fileId: r.fileId, sha256: r.sha256 };
    },
    buildPackage: (a) => svc.exports.buildPackage(a.ctx, a.body as never),
    // Gabarits
    listTemplates: async () =>
      d
        .listAll()
        .filter((x) => x.type === 'template')
        .map((x) => ({
          documentId: x.id,
          number: x.number,
          title: x.title,
          module: x.module,
          language: x.language,
          status: x.currentVersion.status,
        })),
    createTemplate: async (a) => {
      if (a.body.type !== 'template') fail('VALIDATION', 'documents.errors.not_a_template');
      return d.create(a.ctx, a.body as never);
    },
    listMergeFields: async (a) =>
      (options.mergeFields ?? []).filter(
        (f) => !a.query.namespace || f.namespace === a.query.namespace,
      ),
    // Signatures
    createSignatureChallenge: (a) => svc.esign.createChallenge(a.ctx, a.body as never),
    applySignature: (a) => svc.esign.sign(a.ctx, a.body as never),
    verifySignature: (a) => svc.esign.verify(id(a)),
    // Imports
    createImportBatch: (a) => svc.imports.createBatch(a.ctx, a.body as never),
    addImportFiles: (a) => svc.imports.addFiles(a.ctx, id(a), a.body.fileIds as UUID[]),
    closeImportBatch: (a) => svc.imports.closeBatch(a.ctx, id(a)),
    getImportItem: async (a) => svc.imports.getItem(a.ctx, id(a)),
    confirmImportItem: (a) => svc.imports.confirmItem(a.ctx, id(a), a.body as never),
    excludeImportItem: (a) => svc.imports.excludeItem(a.ctx, id(a), a.body.reason as string),
    // Recherche
    search: (a) => {
      const { cursor, limit, ...query } = a.query;
      return svc.search.search(a.ctx, query as never, {
        ...(cursor ? { cursor: cursor as string } : {}),
        ...(limit ? { limit: limit as number } : {}),
      });
    },
    listSavedSearches: (a) => svc.search.listSavedSearches(a.ctx),
    saveSearch: (a) =>
      svc.search.saveSearch(
        a.ctx,
        a.body.name as string,
        a.body.query as never,
        a.body.shared as boolean,
      ),
    deleteSavedSearch: (a) => svc.search.deleteSavedSearch(a.ctx, id(a)),
    // Échéances
    listDeadlines: (a) => {
      const { cursor, limit, ...filter } = a.query;
      return svc.deadlines.query(a.ctx, filter as never, {
        ...(cursor ? { cursor: cursor as string } : {}),
        ...(limit ? { limit: limit as number } : {}),
      });
    },
    getDeadline: (a) => svc.deadlines.get(a.ctx, id(a)),
    waiveDeadline: (a) =>
      svc.core.transaction(a.ctx, (tctx) =>
        svc.deadlines.waive(
          tctx,
          id(a),
          a.body.justification as string,
          a.body.signatureId as UUID,
        ),
      ),
    listDeadlineRules: async () => svc.deadlines.listRules(),
    previewDeadline: async (a) => {
      const { rule: code, ...input } = a.body;
      const detail = await svc.deadlines.preview(code as string, input as never);
      return {
        dueAt: detail.dueAt,
        reminders: detail.reminders.map((r) => ({ label: r.label, at: r.at })),
      };
    },
    listHolidays: async (a) =>
      (options.holidays ?? [])
        .filter((h) => !a.query.calendar || h.calendar === a.query.calendar)
        .filter((h) => !a.query.year || h.date.startsWith(`${a.query.year as number}-`)),
    proposeHoliday: async (a) => {
      const cr = { id: newId(), holiday: a.body as JsonValue };
      changeRequests.push(cr);
      return { changeRequestId: cr.id };
    },
    // Tâches
    myTasks: (a) => {
      const q = a.query as {
        includeRoleQueues?: boolean;
        status?: never[];
        module?: string;
        cursor?: string;
        limit?: number;
      };
      return svc.tasks
        .myQueue(a.ctx, {
          ...(q.includeRoleQueues !== undefined ? { includeRoleQueues: q.includeRoleQueues } : {}),
          ...(q.status ? { status: q.status } : {}),
        })
        .then((p) =>
          paginate(
            p.items.filter((t) => !q.module || t.module === q.module),
            q,
          ),
        );
    },
    overdueTasks: async (a) => {
      const q = a.query as { module?: never; cursor?: string; limit?: number };
      return paginate(await svc.tasks.overdue(a.ctx, q.module ? { module: q.module } : {}), q);
    },
    getTask: (a) => svc.tasks.get(a.ctx, id(a)),
    claimTask: (a) => svc.tasks.claim(a.ctx, id(a)),
    assignTask: (a) =>
      svc.tasks.assign(
        a.ctx,
        id(a),
        (a.body.to as never) ?? {},
        a.body.reason as string | undefined,
      ),
    blockTask: (a) => svc.tasks.block(a.ctx, id(a), a.body.reason as string),
    completeTask: (a) => svc.tasks.complete(a.ctx, id(a), a.body.outcome as string | undefined),
    cancelTask: (a) => svc.tasks.cancel(a.ctx, id(a), a.body.reason as string),
    // Notifications
    inbox: (a) => svc.notifications.inbox(a.ctx, a.query as never),
    markNotificationsRead: (a) => svc.notifications.markRead(a.ctx, a.body.ids as UUID[]),
    getNotificationPreferences: async (a) => ({ items: svc.notifications.getPreferences(a.ctx) }),
    putNotificationPreferences: async (a) => ({
      items: svc.notifications.setPreferences(a.ctx, a.body.items as never),
    }),
  };
}

/** Routes métier de M0 servies par {@link createBusinessHandlers}. */
export function businessRoutes(): ApiRouteDef[] {
  return m0Api.M0_ROUTES.filter(
    (r) =>
      (BUSINESS_ROUTE_TAGS as readonly string[]).includes(r.tags?.[0] ?? '') ||
      (BUSINESS_EXTRA_OPERATIONS as readonly string[]).includes(r.operationId),
  );
}

/** Crée les gestionnaires MSW des routes métier de M0. */
export function createBusinessHandlers(
  services: InMemoryBusiness,
  options: BusinessHandlersOptions = {},
): HttpHandler[] {
  const impls = implementations(services, options);
  const base = options.baseUrl ?? '*';
  const contextOf = options.context ?? (() => services.core.ctx);
  return businessRoutes().map((route) => {
    const impl = impls[route.operationId];
    const ok = route.responses[0] as ApiRouteDef['responses'][number];
    return http[route.method](`${base}${toMswPath(route.path)}`, async ({ request, params }) => {
      const correlationId = request.headers.get('x-correlation-id') ?? 'msw-correlation';
      try {
        const ctx = { ...contextOf(request), correlationId };
        checkAccess(route, ctx);
        if (!impl)
          fail('INVALID_STATE', 'errors.not_implemented', { operationId: route.operationId });
        const url = new URL(request.url);
        const multipart = route.request?.bodyContentType === 'multipart/form-data';
        const raw = route.request?.body && !multipart ? await request.text() : '';
        const out = await impl({
          ctx,
          params: parseWith(route.request?.params, params, 'params'),
          query: parseWith(route.request?.query, queryObject(url, route), 'query'),
          body: multipart ? {} : parseWith(route.request?.body, parseJson(raw), 'body'),
          request,
        });
        if (!ok.schema) return new HttpResponse(null, { status: ok.status });
        return HttpResponse.json(ok.schema.parse(out) as never, { status: ok.status });
      } catch (e) {
        if (isBiovigilError(e)) {
          return HttpResponse.json(e.toResponse(correlationId), { status: e.httpStatus });
        }
        return HttpResponse.json(
          { error: { code: 'INVALID_STATE', i18nKey: 'errors.internal', correlationId } },
          { status: 500 },
        );
      }
    });
  });
}
