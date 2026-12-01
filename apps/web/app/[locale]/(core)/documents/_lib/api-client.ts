/**
 * Client typé de l'API documentaire de M0 (`/api/v1/m0`), construit sur les schémas Zod de
 * `@biovigil/contracts` : chaque entrée est validée avant l'envoi, chaque réponse à la réception
 * (un écart de contrat lève {@link ApiError} `CONTRACT`).
 *
 * L'URL de base vient de `NEXT_PUBLIC_API_BASE_URL` (vide : même origine que l'application, derrière
 * le mandataire inverse). En développement et dans les tests, elle pointe vers le serveur d'API
 * simulé (`tests/mock-api`), qui sert les gestionnaires MSW de `@biovigil/testing`.
 *
 * La session est portée par le témoin HttpOnly de l'API (`credentials: 'include'`).
 */
import {
  auditEventViewSchema,
  createChallengeInputSchema,
  createDocumentInputSchema,
  documentViewSchema,
  m0Api,
  pageSchema,
  referentialViewSchemas,
  signatureChallengeSchema,
  signatureViewSchema,
  storedFileSchema,
  versionViewSchema,
  deadlineViewSchema,
  signInputSchema,
  type CreateDocumentInput,
  type CreateChallengeInput,
  type DocumentType,
  type DocumentVersionStatus,
  type EntityRef,
  type JsonValue,
} from '@biovigil/contracts';
import { z } from 'zod';

export type DocumentView = z.infer<typeof documentViewSchema>;
export type VersionView = z.infer<typeof versionViewSchema>;
export type SignatureView = z.infer<typeof signatureViewSchema>;
export type SignatureChallenge = z.infer<typeof signatureChallengeSchema>;
export type AuditEventView = z.infer<typeof auditEventViewSchema>;
export type DeadlineView = z.infer<typeof deadlineViewSchema>;
export type TemplateView = z.infer<typeof m0Api.templateViewSchema>;
export type MeView = z.infer<typeof m0Api.meResponseSchema>;
export type MergeFieldView = z.infer<typeof m0Api.mergeFieldViewSchema>;
export type ProductView = z.infer<typeof referentialViewSchemas.product>;
export type PresentationView = z.infer<typeof referentialViewSchemas.presentation>;

/**
 * Contenu d'une version (`GET /document-versions/{id}/content`) : **provisoire**, en attente de la
 * demande de contrat `2026-11-29-m0-documents-ui` (la vue `VersionView` ne porte ni le contenu ni la
 * révision).
 */
export const versionContentSchema = z.object({
  tiptapJson: z.custom<JsonValue>((v) => typeof v === 'object' && v !== null),
  revision: z.number().int().nonnegative(),
});
export type VersionContent = z.infer<typeof versionContentSchema>;

/**
 * Retour de la réauthentification (`POST /esign/reauth/complete`) : **provisoire**, route décrite
 * par la demande de contrat `2026-11-28-m0-esign-reauth` (M0-25), pas encore au catalogue.
 */
export const reauthCompleteSchema = z.object({
  purpose: z.literal('signature'),
  challengeId: z.string().uuid(),
  idToken: z.string().min(1),
});

/** Erreur d'appel : code du contrat (`CONFLICT`, `FORBIDDEN`…), `NETWORK` ou `CONTRACT`. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly i18nKey?: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(code);
    this.name = 'ApiError';
  }
}

/** URL de base de l'API (sans barre oblique finale). */
export function apiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').replace(/\/+$/, '');
}

const BASE_PATH = '/api/v1/m0';

export type Query = Record<string, string | number | boolean | readonly string[] | undefined>;

function buildUrl(path: string, query?: Query): string {
  const url = `${apiBaseUrl()}${BASE_PATH}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      if (value.length > 0) params.set(key, value.join(','));
    } else params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

const errorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    i18nKey: z.string().optional(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});

export async function request<S extends z.ZodTypeAny>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  options: { query?: Query; body?: unknown; schema: S },
): Promise<z.output<S>> {
  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method,
      credentials: 'include',
      headers: {
        accept: 'application/json',
        'x-correlation-id': crypto.randomUUID(),
        ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch {
    throw new ApiError('NETWORK', 0);
  }
  if (!response.ok) {
    const parsed = errorBodySchema.safeParse(await response.json().catch(() => undefined));
    if (parsed.success) {
      throw new ApiError(
        parsed.data.error.code,
        response.status,
        parsed.data.error.i18nKey,
        parsed.data.error.details,
      );
    }
    throw new ApiError('HTTP', response.status);
  }
  const json: unknown = response.status === 204 ? undefined : await response.json();
  const out = options.schema.safeParse(json);
  if (!out.success) throw new ApiError('CONTRACT', response.status);
  return out.data as z.output<S>;
}

/** Filtres serveur de `GET /documents` (contrat `documentsQuerySchema`). */
export interface DocumentsFilter {
  entity?: EntityRef;
  types?: readonly DocumentType[];
  status?: readonly DocumentVersionStatus[];
  cursor?: string;
  limit?: number;
}

/** Client de l'API documentaire. */
export const documentsApi = {
  me: async () => request('GET', '/me', { schema: m0Api.meResponseSchema }),

  listDocuments: async (filter: DocumentsFilter = {}) =>
    request('GET', '/documents', {
      query: {
        entityModule: filter.entity?.module,
        entityType: filter.entity?.type,
        entityId: filter.entity?.id,
        type: filter.types,
        status: filter.status,
        cursor: filter.cursor,
        limit: filter.limit,
      },
      schema: pageSchema(documentViewSchema),
    }),

  getDocument: async (id: string) =>
    request('GET', `/documents/${encodeURIComponent(id)}`, { schema: documentViewSchema }),

  createDocument: async (input: CreateDocumentInput) =>
    request('POST', '/documents', {
      body: parseInput(createDocumentInputSchema, input),
      schema: documentViewSchema,
    }),

  getVersionContent: async (versionId: string) =>
    request('GET', `/document-versions/${encodeURIComponent(versionId)}/content`, {
      schema: versionContentSchema,
    }),

  updateVersionContent: async (versionId: string, tiptapJson: JsonValue, revision: number) =>
    request('PUT', `/document-versions/${encodeURIComponent(versionId)}/content`, {
      body: parseInput(m0Api.updateContentBodySchema, { tiptapJson, revision }),
      schema: m0Api.revisionResponseSchema,
    }),

  submitForReview: async (versionId: string) =>
    request('POST', `/document-versions/${encodeURIComponent(versionId)}/submit-for-review`, {
      schema: versionViewSchema,
    }),

  rejectVersion: async (versionId: string, reason: string) =>
    request('POST', `/document-versions/${encodeURIComponent(versionId)}/reject`, {
      body: parseInput(m0Api.reasonBodySchema, { reason }),
      schema: versionViewSchema,
    }),

  exportVersion: async (versionId: string, format: 'docx' | 'pdfa', language?: 'fr' | 'en') =>
    request('POST', `/document-versions/${encodeURIComponent(versionId)}/exports`, {
      body: parseInput(m0Api.versionExportBodySchema, {
        format,
        ...(language ? { language } : {}),
      }),
      schema: storedFileSchema,
    }),

  fileDownloadUrl: async (fileId: string) =>
    request('GET', `/files/${encodeURIComponent(fileId)}/download-url`, {
      schema: m0Api.downloadUrlResponseSchema,
    }),

  listTemplates: async () =>
    request('GET', '/templates', { schema: z.array(m0Api.templateViewSchema) }),

  listMergeFields: async () =>
    request('GET', '/merge-fields', { schema: z.array(m0Api.mergeFieldViewSchema) }),

  entityAuditHistory: async (entity: EntityRef) =>
    request(
      'GET',
      `/audit-events/entity/${entity.module}/${encodeURIComponent(entity.type)}/${encodeURIComponent(entity.id)}`,
      { schema: z.array(auditEventViewSchema) },
    ),

  listOpenDeadlines: async () =>
    request('GET', '/deadlines', {
      query: { module: 'm0', status: ['open', 'missed'], limit: 100 },
      schema: pageSchema(deadlineViewSchema),
    }),

  listProducts: async () =>
    request('GET', '/referentials/product', {
      query: { limit: 100 },
      schema: pageSchema(referentialViewSchemas.product),
    }),

  createSignatureChallenge: async (input: CreateChallengeInput) =>
    request('POST', '/esign/challenges', {
      body: parseInput(createChallengeInputSchema, input),
      schema: signatureChallengeSchema,
    }),

  completeReauth: async (state: string, code: string) =>
    request('POST', '/esign/reauth/complete', {
      body: { state, code },
      schema: reauthCompleteSchema,
    }),

  applySignature: async (challengeId: string, idToken: string) =>
    request('POST', '/esign/signatures', {
      body: parseInput(signInputSchema, { challengeId, idToken }),
      schema: signatureViewSchema,
    }),
};

export function parseInput<T>(schema: z.ZodTypeAny, value: T): T {
  const r = schema.safeParse(value);
  if (!r.success) throw new ApiError('VALIDATION', 0);
  return r.data as T;
}

/** Version d'un document par identifiant (courante ou en vigueur). */
export function findVersion(doc: DocumentView, versionId: string): VersionView | undefined {
  return [doc.currentVersion, doc.effectiveVersion].find((v) => v?.id === versionId);
}
