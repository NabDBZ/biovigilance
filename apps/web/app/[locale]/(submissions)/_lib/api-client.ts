/**
 * Client typé de l'API de M6 (`/api/v1/m6`), construit sur les schémas Zod de
 * `@biovigil/contracts/m6` : chaque réponse est validée à la réception (un écart de contrat lève
 * {@link M6ApiError} `CONTRACT`). Modèle : `(core)/documents/_lib/api-client.ts`.
 *
 * @packageDocumentation
 */
import { pageSchema, signatureChallengeSchema } from '@biovigil/contracts';
import {
  m6BoardSchema,
  m6CertificateViewSchema,
  m6CompanyProfileViewSchema,
  m6DashboardSchema,
  m6DossierIdRequestViewSchema,
  m6DossierViewSchema,
  m6EnrollmentViewSchema,
  m6OutageViewSchema,
  m6PackageViewSchema,
  m6PackageSummarySchema,
  m6ReconciliationViewSchema,
  m6TransmissionAssistanceSchema,
  m6TransmissionDetailSchema,
  m6TransmissionViewSchema,
  m6TransmitPackageResponseSchema,
  m6ValidatePackageResponseSchema,
  type M6BoardItem,
} from '@biovigil/contracts/m6';
import { z } from 'zod';

export type M6Board = z.infer<typeof m6BoardSchema>;
export type { M6BoardItem };
export type M6Profile = z.infer<typeof m6CompanyProfileViewSchema>;
export type M6Dossier = z.infer<typeof m6DossierViewSchema>;
export type M6DossierRequest = z.infer<typeof m6DossierIdRequestViewSchema>;
export type M6Enrollment = z.infer<typeof m6EnrollmentViewSchema>;
export type M6Certificate = z.infer<typeof m6CertificateViewSchema>;
export type M6Package = z.infer<typeof m6PackageViewSchema>;
export type M6Transmission = z.infer<typeof m6TransmissionViewSchema>;
export type M6TransmissionDetail = z.infer<typeof m6TransmissionDetailSchema>;
export type M6Assistance = z.infer<typeof m6TransmissionAssistanceSchema>;
export type M6Outage = z.infer<typeof m6OutageViewSchema>;
export type M6Reconciliation = z.infer<typeof m6ReconciliationViewSchema>;
export type M6Dashboard = z.infer<typeof m6DashboardSchema>;

/** Erreur d'API (code normalisé, sans PII). */
export class M6ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
    this.name = 'M6ApiError';
  }
}

/** URL de base de l'API (sans barre oblique finale). */
export function apiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').replace(/\/+$/, '');
}

type Query = Record<string, string | undefined>;

async function request<S extends z.ZodTypeAny>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH',
  path: string,
  options: { query?: Query; body?: unknown; schema: S; base?: string },
): Promise<z.output<S>> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(options.query ?? {})) if (v !== undefined) params.set(k, v);
  const qs = params.toString();
  const url = `${apiBaseUrl()}${options.base ?? '/api/v1/m6'}${path}${qs ? `?${qs}` : ''}`;
  let response: Response;
  try {
    response = await fetch(url, {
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
    throw new M6ApiError('NETWORK', 0);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as
      | { error?: { code?: string; details?: { reason?: string } } }
      | undefined;
    throw new M6ApiError(
      body?.error?.details?.reason ?? body?.error?.code ?? 'UNKNOWN',
      response.status,
    );
  }
  const parsed = options.schema.safeParse(await response.json());
  if (!parsed.success) throw new M6ApiError('CONTRACT', response.status);
  return parsed.data;
}

const listOf = <S extends z.ZodTypeAny>(s: S) => pageSchema(s);
const reauthCompleteSchema = z.object({ challengeId: z.string().uuid(), idToken: z.string() });
const fileSchema = z.object({ fileId: z.string().uuid(), sha256: z.string() });

/** Appels de M6. */
export const m6Api = {
  board: (section?: string) =>
    request('GET', '/board', { query: { section }, schema: m6BoardSchema }),
  dashboard: (from: string, to: string) =>
    request('GET', '/dashboard', { query: { from, to }, schema: m6DashboardSchema }),
  profile: () => request('GET', '/company-profile', { schema: m6CompanyProfileViewSchema }),
  updateProfile: (body: { hcCompanyId: string; reason: string }) =>
    request('PUT', '/company-profile', { body, schema: m6CompanyProfileViewSchema }),
  dossiers: () => request('GET', '/dossiers', { schema: listOf(m6DossierViewSchema) }),
  createDossier: (body: Record<string, unknown>) =>
    request('POST', '/dossiers', { body, schema: m6DossierViewSchema }),
  dossierRequests: () =>
    request('GET', '/dossier-id-requests', { schema: listOf(m6DossierIdRequestViewSchema) }),
  requestDossierId: (body: { plannedFilingDate: string }) =>
    request('POST', '/dossier-id-requests', {
      body,
      schema: z.object({ request: m6DossierIdRequestViewSchema }).passthrough(),
    }),
  enrollments: () => request('GET', '/enrollments', { schema: z.array(m6EnrollmentViewSchema) }),
  updateEnrollment: (kind: string, body: Record<string, unknown>) =>
    request('PUT', `/enrollments/${kind}`, { body, schema: m6EnrollmentViewSchema }),
  certificates: () => request('GET', '/certificates', { schema: z.array(m6CertificateViewSchema) }),
  pkg: (id: string) => request('GET', `/packages/${id}`, { schema: m6PackageViewSchema }),
  assemble: (id: string, format: 'ectd' | 'non_ectd') =>
    request('POST', `/packages/${id}/assemble`, {
      body: { format },
      schema: m6PackageSummarySchema.or(m6PackageViewSchema),
    }),
  validate: (id: string) =>
    request('POST', `/packages/${id}/validate`, { schema: m6ValidatePackageResponseSchema }),
  acceptFinding: (id: string, findingId: string, reason: string) =>
    request('POST', `/packages/${id}/findings/${findingId}/accept`, {
      body: { reason },
      schema: z.unknown(),
    }),
  packageSignChallenge: (id: string) =>
    request('POST', `/packages/${id}/sign-challenge`, { schema: signatureChallengeSchema }),
  signPackage: (id: string, esign: { challengeId: string; idToken: string }) =>
    request('POST', `/packages/${id}/sign`, { body: { esign }, schema: m6PackageSummarySchema }),
  transmit: (id: string, body: { channel: string; environment: string }) =>
    request('POST', `/packages/${id}/transmit`, {
      body,
      schema: m6TransmitPackageResponseSchema,
    }),
  downloadUrl: (id: string, format: 'zip' | 'targz') =>
    `${apiBaseUrl()}/api/v1/m6/packages/${id}/download?format=${format}`,
  transmissions: (query: Query) =>
    request('GET', '/transmissions', { query, schema: listOf(m6TransmissionViewSchema) }),
  exportUrl: (format: 'csv' | 'pdf', from: string, to: string) =>
    `${apiBaseUrl()}/api/v1/m6/transmissions/export?${new URLSearchParams({ format, from, to }).toString()}`,
  transmission: (id: string) =>
    request('GET', `/transmissions/${id}`, { schema: m6TransmissionDetailSchema }),
  assistance: (id: string) =>
    request('GET', `/transmissions/${id}/assistance`, {
      schema: m6TransmissionAssistanceSchema,
    }),
  recordManual: (
    id: string,
    body: {
      sentAt: string;
      proofs: {
        kind: string;
        file: { fileId: string; sha256: string };
        confirmationNumber?: string;
      }[];
    },
  ) =>
    request('POST', `/transmissions/${id}/manual-record`, {
      body: { ...body, ackFiles: [] },
      schema: m6TransmissionDetailSchema,
    }),
  cancel: (id: string, reason: string) =>
    request('POST', `/transmissions/${id}/cancel`, {
      body: { reason },
      schema: m6TransmissionViewSchema,
    }),
  fallback: (id: string, body: { channel: string; reason: string }) =>
    request('POST', `/transmissions/${id}/fallback`, {
      body,
      schema: m6TransmissionViewSchema,
    }),
  outages: (open?: boolean) =>
    request('GET', '/outages', {
      query: { open: open === undefined ? undefined : String(open) },
      schema: listOf(m6OutageViewSchema),
    }),
  declareOutage: (body: { channel: string; description: string }) =>
    request('POST', '/outages', { body, schema: m6OutageViewSchema }),
  closeOutage: (id: string, reason: string) =>
    request('PATCH', `/outages/${id}/close`, { body: { reason }, schema: m6OutageViewSchema }),
  reconciliations: () =>
    request('GET', '/reconciliations', { schema: listOf(m6ReconciliationViewSchema) }),
  reviewChallenge: (id: string) =>
    request('POST', `/reconciliations/${id}/review-challenge`, {
      schema: signatureChallengeSchema,
    }),
  reviewReconciliation: (id: string, esign: { challengeId: string; idToken: string }) =>
    request('POST', `/reconciliations/${id}/review`, {
      body: { esign },
      schema: m6ReconciliationViewSchema,
    }),
  /** Retour de la réauthentification : échange du code contre le jeton frais (route de M0). */
  completeReauth: (state: string, code: string) =>
    request('POST', '/esign/reauth/complete', {
      base: '/api/v1/m0',
      body: { state, code },
      schema: reauthCompleteSchema,
    }),
  /** Téléverse un fichier de preuve (M0) : renvoie la référence et le SHA-256. */
  uploadFile: async (file: File): Promise<z.infer<typeof fileSchema>> => {
    const form = new FormData();
    form.set('file', file);
    let response: Response;
    try {
      response = await fetch(`${apiBaseUrl()}/api/v1/m0/files`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'x-correlation-id': crypto.randomUUID() },
        body: form,
      });
    } catch {
      throw new M6ApiError('NETWORK', 0);
    }
    if (!response.ok) throw new M6ApiError('UNKNOWN', response.status);
    const parsed = fileSchema.safeParse(await response.json());
    if (!parsed.success) throw new M6ApiError('CONTRACT', response.status);
    return parsed.data;
  },
};
