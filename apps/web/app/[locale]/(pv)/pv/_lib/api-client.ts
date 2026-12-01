/**
 * Client typé de l'API de M1 (`/api/v1/m1`), construit sur les schémas Zod de
 * `@biovigil/contracts/m1` : chaque entrée est validée avant l'envoi, chaque réponse à la
 * réception (un écart de contrat lève {@link M1ApiError} `CONTRACT`). Modèle :
 * `(core)/documents/_lib/api-client.ts`. La réauthentification de signature passe par
 * `POST /api/v1/m0/esign/reauth/complete` (même route que l'écran documentaire).
 *
 * @packageDocumentation
 */
import { esignProofSchema, type signatureChallengeSchema } from '@biovigil/contracts';
import {
  caseListResultSchema,
  m1FlagsResponseSchema,
  complianceDashboardSchema,
  exportResultSchema,
  lineListingQuerySchema,
  partnerExchangeCreateBodySchema,
  partnerExchangeViewSchema,
  reconciliationCreateBodySchema,
  reconciliationResultSchema,
  sdeaTermsViewSchema,
  intakeImportCiomsBodySchema,
  intakeImportE2bBodySchema,
  intakeImportReportSchema,
  followUpCreateBodySchema,
  followUpUpdateBodySchema,
  followUpViewSchema,
  duplicateCandidateViewSchema,
  duplicateDecisionBodySchema,
  caseNullifyBodySchema,
  caseNullifyResultSchema,
  nullifySignChallengeBodySchema,
  caseSignResultSchema,
  caseTransitionResultSchema,
  caseTriageBodySchema,
  caseWorkspaceSchema,
  causalityAssessBodySchema,
  intakeCreatedSchema,
  intakeViewSchema,
  internalAeFormSchema,
  m1SignChallengeResultSchema,
  meddraSearchHitSchema,
  messageListResultSchema,
  messageSubmitResultSchema,
  messageViewSchema,
  narrativeDraftSchema,
  reactionSchema,
  type CaseStatus,
  type M1UnmaskReason,
} from '@biovigil/contracts/m1';
import { z } from 'zod';

export type CaseWorkspace = z.infer<typeof caseWorkspaceSchema>;
export type CaseListItem = z.infer<typeof caseListResultSchema>['items'][number];
export type DuplicateView = z.infer<typeof duplicateCandidateViewSchema>;
export type FollowUpView = z.infer<typeof followUpViewSchema>;
export type ImportReport = z.infer<typeof intakeImportReportSchema>;
export type ExportResult = z.infer<typeof exportResultSchema>;
export type IntakeView = z.infer<typeof intakeViewSchema>;
export type MessageView = z.infer<typeof messageViewSchema>;
export type MeddraHit = z.infer<typeof meddraSearchHitSchema>;
export type SignChallenge = z.infer<typeof signatureChallengeSchema>;
export type InternalAeForm = z.input<typeof internalAeFormSchema>;
export type ReactionInput = z.input<typeof reactionSchema>;
export type TriageBody = z.input<typeof caseTriageBodySchema>;
export type CausalityBody = z.input<typeof causalityAssessBodySchema>;

/** Erreur d'appel (code normalisé, clé i18n, statut HTTP). */
export class M1ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly i18nKey?: string,
  ) {
    super(code);
    this.name = 'M1ApiError';
  }
}

/** URL de base de l'API (même origine par défaut). */
export function apiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').replace(/\/+$/, '');
}

const errorBody = z.object({
  error: z.object({ code: z.string(), i18nKey: z.string().optional() }),
});

/** Valide une entrée avant l'envoi (`VALIDATION` local, sans appel réseau). */
function input<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value);
  if (!r.success) throw new M1ApiError('VALIDATION', 0);
  return r.data;
}

async function request<S extends z.ZodTypeAny>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH',
  path: string,
  schema: S,
  options: { query?: Record<string, string | undefined>; body?: unknown; base?: string } = {},
): Promise<z.output<S>> {
  const qs = new URLSearchParams(
    Object.entries(options.query ?? {}).filter((e): e is [string, string] => e[1] !== undefined),
  );
  const url = `${apiBaseUrl()}${options.base ?? '/api/v1/m1'}${path}${qs.size ? `?${qs}` : ''}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'include',
      headers: {
        accept: 'application/json',
        ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch {
    throw new M1ApiError('NETWORK', 0);
  }
  const json: unknown = await res.json().catch(() => undefined);
  if (!res.ok) {
    const e = errorBody.safeParse(json);
    throw new M1ApiError(
      e.success ? e.data.error.code : 'HTTP',
      res.status,
      e.success ? e.data.error.i18nKey : undefined,
    );
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new M1ApiError('CONTRACT', res.status);
  return parsed.data;
}

const reauthCompleteSchema = esignProofSchema;
const intakeListSchema = z.object({ items: z.array(intakeViewSchema) });
const flagResultSchema = z
  .object({
    caseId: z.string().uuid(),
    versionNo: z.number(),
    notified: z.array(z.string()),
    alreadyNotified: z.array(z.string()),
  })
  .strict();
const fallbackReportSchema = z
  .object({
    episodeId: z.string().uuid(),
    paperIntakes: z.number(),
    ciomsSent: z.number(),
    pendingValidation: z.number(),
    maxEntryDelayHours: z.number(),
  })
  .strict();
const fallbackEntrySchema = z.union([
  z
    .object({
      id: z.string(),
      episodeId: z.string(),
      kind: z.literal('paper_intake'),
      intakeId: z.string(),
      receivedAt: z.string(),
      enteredAt: z.string(),
      channel: z.string(),
    })
    .strict(),
  z
    .object({
      id: z.string(),
      episodeId: z.string(),
      kind: z.literal('cioms_sent'),
      caseId: z.string(),
      sentAt: z.string(),
      enteredAt: z.string(),
      channel: z.string(),
      trackingRef: z.string().optional(),
      taskId: z.string().optional(),
    })
    .strict(),
]);
const fallbackStateSchema = z
  .object({
    open: z
      .object({
        id: z.string().uuid(),
        startedAt: z.string(),
        endedAt: z.string().optional(),
        reason: z.string(),
        drill: z.boolean(),
        declaredById: z.string(),
      })
      .nullable(),
    entries: z.array(fallbackEntrySchema),
    report: fallbackReportSchema.nullable(),
    episodeId: z.string().nullable(),
  })
  .strict();
const changedSchema = z.object({ caseId: z.string().uuid(), versionNo: z.number() }).passthrough();
const anyObject = z.record(z.string(), z.unknown());

/** API de M1. */
export const m1Api = {
  submitInternalForm: async (body: InternalAeForm) =>
    request('POST', '/intakes/internal-form', intakeCreatedSchema, {
      body: input(internalAeFormSchema, body),
    }),
  intakes: () => request('GET', '/intakes', intakeListSchema),
  cases: (status?: CaseStatus[]) =>
    request('GET', '/cases', caseListResultSchema, { query: { status: status?.join(',') } }),
  getCase: (id: string, unmask?: M1UnmaskReason) =>
    request('GET', `/cases/${id}`, caseWorkspaceSchema, { query: { unmask } }),
  patchReactions: async (id: string, v: number, reactions: ReactionInput[]) =>
    request('PATCH', `/cases/${id}/versions/${v}`, changedSchema, {
      body: { sections: { reactions: reactions.map((r) => input(reactionSchema, r)) } },
    }),
  transition: (id: string, v: number, to: CaseStatus) =>
    request('POST', `/cases/${id}/versions/${v}/transition`, caseTransitionResultSchema, {
      body: { to },
    }),
  triage: async (id: string, v: number, body: TriageBody) =>
    request('POST', `/cases/${id}/versions/${v}/triage`, anyObject, {
      body: input(caseTriageBodySchema, body),
    }),
  meddraSearch: (q: string, lang: 'fr' | 'en', version: string) =>
    request('GET', '/meddra/search', z.array(meddraSearchHitSchema), {
      query: { q, lang, version },
    }),
  draftNarrative: (id: string, v: number) =>
    request('POST', `/cases/${id}/versions/${v}/narrative/draft`, narrativeDraftSchema),
  saveNarrative: async (
    id: string,
    v: number,
    body: { narrativeEn: string; narrativeFr?: string },
  ) =>
    request('PUT', `/cases/${id}/versions/${v}/narrative`, anyObject, {
      body: input(narrativeDraftSchema, body),
    }),
  causality: (id: string, v: number) =>
    request('GET', `/cases/${id}/versions/${v}/causality`, anyObject),
  putCausality: async (id: string, v: number, body: CausalityBody) =>
    request('PUT', `/cases/${id}/versions/${v}/causality`, anyObject, {
      body: input(causalityAssessBodySchema, body),
    }),
  caseSignChallenge: (id: string, v: number, meaning: 'reviewed' | 'approved') =>
    request('POST', `/cases/${id}/versions/${v}/sign-challenge`, m1SignChallengeResultSchema, {
      body: { meaning },
    }),
  signCase: async (
    id: string,
    v: number,
    meaning: 'reviewed' | 'approved',
    esign: z.input<typeof esignProofSchema>,
  ) =>
    request('POST', `/cases/${id}/versions/${v}/sign`, caseSignResultSchema, {
      body: { meaning, esign: input(esignProofSchema, esign) },
    }),
  generateMessage: (id: string, v: number) =>
    request('POST', `/cases/${id}/versions/${v}/messages`, messageViewSchema, {
      body: { destination: 'HC_CV' },
    }),
  caseMessages: (id: string) => request('GET', `/cases/${id}/messages`, z.array(messageViewSchema)),
  messages: (status?: string) =>
    request('GET', '/messages', messageListResultSchema, { query: { status } }),
  submitChallenge: (messageId: string) =>
    request('POST', `/messages/${messageId}/sign-challenge`, m1SignChallengeResultSchema),
  submitMessage: async (messageId: string, esign: z.input<typeof esignProofSchema>) =>
    request('POST', `/messages/${messageId}/submit`, messageSubmitResultSchema, {
      body: { esign: input(esignProofSchema, esign) },
    }),
  nullifyChallenge: async (id: string, body: z.input<typeof nullifySignChallengeBodySchema>) =>
    request('POST', `/cases/${id}/nullify/sign-challenge`, m1SignChallengeResultSchema, {
      body: input(nullifySignChallengeBodySchema, body),
    }),
  nullify: async (id: string, body: z.input<typeof caseNullifyBodySchema>) =>
    request('POST', `/cases/${id}/nullify`, caseNullifyResultSchema, {
      body: input(caseNullifyBodySchema, body),
    }),
  /** `POST /cases/{id}/flags` (hors catalogue `M1_ROUTES`, lot M1-33). */
  addFlag: (id: string, situation: string) =>
    request('POST', `/cases/${id}/flags`, flagResultSchema, { body: { situation } }),
  duplicates: () =>
    request(
      'GET',
      '/duplicates',
      z.object({ items: z.array(duplicateCandidateViewSchema), total: z.number().optional() }),
    ),
  decideDuplicate: async (id: string, body: z.input<typeof duplicateDecisionBodySchema>) =>
    request('POST', `/duplicates/${id}/decision`, duplicateCandidateViewSchema, {
      body: input(duplicateDecisionBodySchema, body),
    }),
  followUps: (id: string) =>
    request(
      'GET',
      `/cases/${id}/follow-ups`,
      z.object({ priority: z.number().nullable(), items: z.array(followUpViewSchema) }),
    ),
  createFollowUp: async (id: string, body: z.input<typeof followUpCreateBodySchema>) =>
    request('POST', `/cases/${id}/follow-ups`, followUpViewSchema.passthrough(), {
      body: input(followUpCreateBodySchema, body),
    }),
  updateFollowUp: async (id: string, body: z.input<typeof followUpUpdateBodySchema>) =>
    request('PATCH', `/follow-ups/${id}`, followUpViewSchema, {
      body: input(followUpUpdateBodySchema, body),
    }),
  /** `POST /follow-ups/{id}/received` (hors catalogue `M1_ROUTES`, lot M1-25). */
  followUpReceived: (
    id: string,
    body: { significantNewInfo: boolean; receivedAt: string; changeSummary: string },
  ) => request('POST', `/follow-ups/${id}/received`, anyObject, { body }),
  importE2b: async (body: z.input<typeof intakeImportE2bBodySchema>) =>
    request('POST', '/intakes/import/e2b', intakeImportReportSchema, {
      body: input(intakeImportE2bBodySchema, body),
    }),
  importCioms: async (body: z.input<typeof intakeImportCiomsBodySchema>) =>
    request('POST', '/intakes/import/cioms', intakeCreatedSchema, {
      body: input(intakeImportCiomsBodySchema, body),
    }),
  partnerTerms: (id: string) =>
    request('GET', `/partners/${id}/sdea-terms`, z.object({ items: z.array(sdeaTermsViewSchema) })),
  partnerExchanges: (id: string) =>
    request(
      'GET',
      `/partners/${id}/exchanges`,
      z.object({ items: z.array(partnerExchangeViewSchema) }),
    ),
  createExchange: async (caseId: string, body: z.input<typeof partnerExchangeCreateBodySchema>) =>
    request('POST', `/cases/${caseId}/exchanges`, partnerExchangeViewSchema, {
      body: input(partnerExchangeCreateBodySchema, body),
    }),
  partnerReconciliations: (id: string) =>
    request(
      'GET',
      `/partners/${id}/reconciliations`,
      z.object({
        items: z.array(reconciliationResultSchema.extend({ signed: z.boolean() })),
      }),
    ),
  reconcile: async (id: string, body: z.input<typeof reconciliationCreateBodySchema>) =>
    request('POST', `/partners/${id}/reconciliations`, reconciliationResultSchema, {
      body: input(reconciliationCreateBodySchema, body),
    }),
  /** Signature du rapport de réconciliation (hors catalogue `M1_ROUTES`, lot M1-29). */
  reconciliationChallenge: (id: string) =>
    request('POST', `/partners/reconciliations/${id}/sign-challenge`, m1SignChallengeResultSchema),
  signReconciliation: async (id: string, esign: z.input<typeof esignProofSchema>) =>
    request('POST', `/partners/reconciliations/${id}/sign`, anyObject, {
      body: { esign: input(esignProofSchema, esign) },
    }),
  exportCioms: (id: string, lang: 'fr' | 'en', format: 'pdfa' | 'docx') =>
    request('GET', `/cases/${id}/exports/cioms`, exportResultSchema, { query: { lang, format } }),
  exportLineListing: async (query: z.input<typeof lineListingQuerySchema>) =>
    request('GET', '/exports/line-listing', exportResultSchema, {
      query: input(lineListingQuerySchema, query) as Record<string, string | undefined>,
    }),
  compliance: (from: string, to: string, groupBy: string) =>
    request('GET', '/dashboards/compliance', complianceDashboardSchema, {
      query: { from, to, groupBy },
    }),
  /** `GET /dashboards/readiness` (hors catalogue `M1_ROUTES`, lot M1-31). */
  readiness: () =>
    request(
      'GET',
      '/dashboards/readiness',
      z.object({ ready: z.boolean(), missing: z.array(z.string()), format: z.string() }),
    ),
  flags: () => request('GET', '/config/flags', m1FlagsResponseSchema),
  /** Mode dégradé (hors catalogue `M1_ROUTES`, lot M1-37). */
  fallbackState: () => request('GET', '/fallback', fallbackStateSchema),
  fallbackDeclare: async (body: { reason: string; drill?: boolean }) =>
    request('POST', '/fallback/episodes', anyObject, { body }),
  fallbackPaper: async (
    id: string,
    body: { receivedAt: string; channel: 'fax' | 'mail' | 'phone' | 'email'; summary: string },
  ) => request('POST', `/fallback/episodes/${id}/paper-intakes`, anyObject, { body }),
  fallbackClose: (id: string) =>
    request('POST', `/fallback/episodes/${id}/close`, fallbackReportSchema),
  completeReauth: (state: string, code: string) =>
    request('POST', '/esign/reauth/complete', reauthCompleteSchema, {
      base: '/api/v1/m0',
      body: { state, code },
    }),
};
