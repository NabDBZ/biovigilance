/**
 * Client typé de la piste d'audit et de l'espace inspecteur (lot M0-22, écran E14). Schémas de
 * `@biovigil/contracts` ; endpoints ajoutés par M0-22 (sessions de l'inspecteur, export remis,
 * échantillon de revue) décrits ici (demande de contrat `2026-11-29-m0-inspection-ui`).
 */
import {
  AUDIT_ACTIONS,
  auditActionSchema,
  auditEventViewSchema,
  auditQuerySchema,
  chainVerificationResultSchema,
  m0Api,
  pageSchema,
  type AuditQuery,
} from '@biovigil/contracts';
import { z } from 'zod';
import { parseInput, request } from '../../documents/_lib/api-client';

export { AUDIT_ACTIONS };
export type InspectionSession = z.infer<typeof m0Api.inspectionSessionViewSchema>;
export type ChainVerification = z.infer<typeof chainVerificationResultSchema>;

/** Filtres de l'écran (valeurs du formulaire). */
export interface AuditFilters {
  module?: string;
  entityType?: string;
  entityId?: string;
  actorId?: string;
  action?: string;
  from?: string;
  to?: string;
}

/** Décalage de l'heure de l'Est (America/Toronto) à un instant, en minutes (ex. −300). */
export function torontoOffsetMinutes(at: Date): number {
  const part = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Toronto',
    timeZoneName: 'shortOffset',
  })
    .formatToParts(at)
    .find((p) => p.type === 'timeZoneName')?.value;
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(part ?? '');
  if (!m) return 0;
  const minutes = Number(m[2]) * 60 + Number(m[3] ?? 0);
  return m[1] === '-' ? -minutes : minutes;
}

/** Date HE (`AAAA-MM-JJ`) → instant UTC de début (00:00:00) ou de fin (23:59:59) de journée HE. */
export function dayBoundary(day: string, end: boolean): string {
  const local = Date.parse(`${day}T${end ? '23:59:59' : '00:00:00'}Z`);
  const offset = torontoOffsetMinutes(new Date(local + 12 * 3_600_000));
  return new Date(local - offset * 60_000).toISOString().replace('.000Z', 'Z');
}

/** Filtre `AuditQuery` (exports) à partir du formulaire. */
export function toAuditQuery(f: AuditFilters): AuditQuery {
  const q: AuditQuery = {
    ...(f.module ? { module: f.module as AuditQuery['module'] } : {}),
    ...(f.actorId ? { actorId: f.actorId as never } : {}),
    ...(f.action ? { actions: [f.action as never] } : {}),
    ...(f.from ? { from: dayBoundary(f.from, false) } : {}),
    ...(f.to ? { to: dayBoundary(f.to, true) } : {}),
    ...(f.module && f.entityType && f.entityId
      ? { entity: { module: f.module as never, type: f.entityType, id: f.entityId as never } }
      : {}),
  };
  return auditQuerySchema.parse(q);
}

export const auditReviewSampleSchema = z.object({
  from: z.string(),
  to: z.string(),
  seed: z.number().int(),
  population: z.number().int(),
  sample: z.array(auditEventViewSchema),
  targeted: z.array(z.object({ action: auditActionSchema, count: z.number().int() })),
});

const exportBody = z
  .object({ filter: auditQuerySchema, format: z.enum(['csv', 'jsonl']) })
  .strict();

export const auditApi = {
  events: async (f: AuditFilters, cursor?: string) =>
    request('GET', '/audit-events', {
      query: {
        entityModule: f.entityType && f.entityId ? f.module || undefined : undefined,
        entityType: f.entityType && f.entityId ? f.entityType : undefined,
        entityId: f.entityType && f.entityId ? f.entityId : undefined,
        module: f.module || undefined,
        actorId: f.actorId || undefined,
        actions: f.action ? [f.action] : undefined,
        from: f.from ? dayBoundary(f.from, false) : undefined,
        to: f.to ? dayBoundary(f.to, true) : undefined,
        cursor,
        limit: 50,
      },
      schema: pageSchema(auditEventViewSchema),
    }),
  verifyChain: async () =>
    request('POST', '/audit-chain/verify', { body: {}, schema: chainVerificationResultSchema }),
  exportEvents: async (f: AuditFilters, format: 'csv' | 'jsonl') =>
    request('POST', '/audit-events/exports', {
      body: parseInput(exportBody, { filter: toAuditQuery(f), format }),
      schema: m0Api.exportAcceptedResponseSchema,
    }),
  sample: async (from: string, to: string, size: number) =>
    request('GET', '/audit-review/sample', {
      query: { from: dayBoundary(from, false), to: dayBoundary(to, true), size },
      schema: auditReviewSampleSchema,
    }),
  sessions: async () =>
    request('GET', '/inspection-sessions', {
      query: { limit: 100 },
      schema: pageSchema(m0Api.inspectionSessionViewSchema),
    }),
  mySessions: async () =>
    request('GET', '/inspection-sessions/mine', {
      schema: z.array(m0Api.inspectionSessionViewSchema),
    }),
  session: async (id: string) =>
    request('GET', `/inspection-sessions/${encodeURIComponent(id)}`, {
      schema: m0Api.inspectionSessionViewSchema,
    }),
  openSession: async (input: z.input<typeof m0Api.inspectionSessionBodySchema>) =>
    request('POST', '/inspection-sessions', {
      body: parseInput(m0Api.inspectionSessionBodySchema, input),
      schema: m0Api.inspectionSessionViewSchema,
    }),
  sessionExport: async (id: string, f: AuditFilters, format: 'csv' | 'jsonl') =>
    request('POST', `/inspection-sessions/${encodeURIComponent(id)}/audit-exports`, {
      body: parseInput(exportBody, { filter: toAuditQuery(f), format }),
      schema: z.object({ exportId: z.string(), session: m0Api.inspectionSessionViewSchema }),
    }),
  closeSession: async (id: string) =>
    request('POST', `/inspection-sessions/${encodeURIComponent(id)}/close`, {
      schema: m0Api.inspectionSessionViewSchema,
    }),
};
