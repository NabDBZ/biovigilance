/**
 * Services de plateforme dont dépend M8 (interfaces des contrats seulement) et outils communs :
 * identifiants UUID v7, erreurs typées, contexte d'écriture (permission + transaction), audit et
 * publication des événements `stats.*` par l'outbox.
 *
 * En test : simulacres de `@biovigil/testing`. En production : services de M0 injectés par la
 * coquille (`CORE_SERVICE_TOKENS`), voir `apps/api/src/modules/m8.ts`.
 *
 * @packageDocumentation
 */
import { createHash, randomBytes } from 'node:crypto';
import {
  BiovigilError,
  type AuditRecordInput,
  type AuditService,
  type AuthzResource,
  type AuthzService,
  type BiovigilErrorCode,
  type Clock,
  type DeadlineService,
  type DocumentService,
  type EntityRef,
  type EsignService,
  type ExportService,
  type EventBus,
  type EventDef,
  type JsonValue,
  type ObjectStore,
  type RequestContext,
  type SettingsService,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';

/** Exécution d'une unité de travail transactionnelle (Prisma `$transaction` en production). */
export interface M8TransactionRunner {
  run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T>;
  onRollback?(tx: TxClient, fn: () => void): void;
}

/** Dépendances de plateforme de M8. */
export interface M8Platform {
  clock: Clock;
  transactions: M8TransactionRunner;
  audit: AuditService;
  /** Vue « m8 » du bus (M8 ne publie que sous `stats.*`). */
  events: EventBus;
  authz: AuthzService;
  esign: EsignService;
  /** Vue « m8 » du service d'échéances (M8 ne planifie que `M8_EXEC_MONTHLY_REPORT`). */
  deadlines: DeadlineService;
  documents: DocumentService;
  /** Rendu PDF/A d'une version de document (M0) ; absent : l'export PDF/A est refusé. */
  exports?: Pick<ExportService, 'renderPdfA'>;
  storage: ObjectStore;
  settings: Pick<SettingsService, 'flag' | 'value'>;
}

/** UUID v7 (horodatage ms + aléa), généré côté application. */
export function newId(clock: Clock): UUID {
  const ms = BigInt(clock.now().getTime());
  const b = randomBytes(16);
  for (let i = 0; i < 6; i++) b[i] = Number((ms >> BigInt(8 * (5 - i))) & 0xffn);
  b.writeUInt8((b.readUInt8(6) & 0x0f) | 0x70, 6);
  b.writeUInt8((b.readUInt8(8) & 0x3f) | 0x80, 8);
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` as UUID;
}

/** Référence d'entité de M8. */
export function m8Ref(type: string, id: string): EntityRef {
  return { module: 'm8', type, id: id as UUID };
}

/** Lève une erreur normalisée de M8 (clé `m8.errors.<key>`, détails sans PII). */
export function fail(
  code: BiovigilErrorCode,
  key: string,
  details?: Record<string, JsonValue>,
): never {
  throw new BiovigilError(code, `m8.errors.${key}`, details);
}

/** Valide une entrée par son schéma Zod (chemins et codes seulement, jamais la valeur). */
export function parseInput<T>(
  schema: {
    safeParse(
      v: unknown,
    ):
      | { success: true; data: T }
      | { success: false; error: { issues: { path: (string | number)[]; code: string }[] } };
  },
  value: unknown,
): T {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  return fail('VALIDATION', 'invalid_input', {
    issues: r.error.issues.map((i) => `${i.path.join('.')}:${i.code}`),
  });
}

/** Contexte d'écriture : vérifie la permission puis exécute dans une transaction. */
export async function write<T>(
  p: M8Platform,
  ctx: RequestContext,
  permission: string | null,
  resource: AuthzResource | undefined,
  fn: (tctx: TxRequestContext) => Promise<T>,
): Promise<T> {
  if (permission) await p.authz.assert(ctx, permission, resource);
  return p.transactions.run(ctx, fn);
}

/** Contrôle de lecture. */
export async function read(
  p: M8Platform,
  ctx: RequestContext,
  permission: string,
  resource?: AuthzResource,
): Promise<void> {
  await p.authz.assert(ctx, permission, resource);
}

/** Audit d'une écriture (dans la transaction). */
export function audit(p: M8Platform, tctx: TxRequestContext, input: AuditRecordInput) {
  return p.audit.record(tctx, input);
}

/** Publication d'un événement M8 par l'outbox (dans la transaction). */
export function publish<T>(p: M8Platform, tctx: TxRequestContext, def: EventDef<T>, payload: T) {
  return p.events.publish(tctx, def, payload);
}

/** SHA-256 hexadécimal. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/** JSON canonique (clés triées). */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/** Valeur JSON sûre pour l'audit (dates en ISO, `undefined` retirés). */
export function toJson(value: unknown): JsonValue {
  return JSON.parse(canonicalJson(value)) as JsonValue;
}

/** Le lecteur n'a que le rôle `executive_reader` (lecture seule de la direction). */
export function isExecutiveOnly(ctx: RequestContext): boolean {
  return ctx.actor.roles.length > 0 && ctx.actor.roles.every((r) => r === 'executive_reader');
}

/** Objet JSON sûr (métadonnées d'audit). */
export function toJsonRecord(value: Record<string, unknown>): Record<string, JsonValue> {
  return toJson(value) as Record<string, JsonValue>;
}
