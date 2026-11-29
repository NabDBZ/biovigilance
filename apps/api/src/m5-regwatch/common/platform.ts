/**
 * Services de plateforme dont dépend M5 (interfaces des contrats seulement) et outils communs :
 * identifiants UUID v7, erreurs typées, contexte d'écriture (permission + transaction), audit et
 * publication `homologation.*` / `regwatch.*` par l'outbox.
 *
 * En test : simulacres de `@biovigil/testing`. En production : services de M0 injectés par la
 * coquille (`CORE_SERVICE_TOKENS`) ; voir `apps/api/src/modules/m5.ts`.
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
  type Clock,
  type DeadlineService,
  type DocumentService,
  type EntityRef,
  type BiovigilErrorCode,
  type EsignService,
  type EventBus,
  type EventDef,
  type JsonValue,
  type ObjectStore,
  type PiiCrypto,
  type ReferentialService,
  type RequestContext,
  type SearchRecordService,
  type SettingsService,
  type TaskService,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';

/** Exécution d'une unité de travail transactionnelle (Prisma `$transaction` en production). */
export interface M5TransactionRunner {
  run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T>;
  /** Crochet d'annulation (les dépôts en mémoire s'y restaurent). */
  onRollback?(tx: TxClient, fn: () => void): void;
}

/** Dépendances de plateforme de M5. */
export interface M5Platform {
  clock: Clock;
  transactions: M5TransactionRunner;
  audit: AuditService;
  /** Vue « m5 » du bus (M5 ne publie que sous `homologation.*` et `regwatch.*`). */
  events: EventBus;
  authz: AuthzService;
  esign: EsignService;
  /** Vue « m5 » du service d'échéances (M5 ne planifie que ses règles `M5_*`). */
  deadlines: DeadlineService;
  tasks: TaskService;
  documents: DocumentService;
  storage: ObjectStore;
  settings: Pick<SettingsService, 'flag'>;
  referentials: ReferentialService;
  pii: PiiCrypto;
  /** Trace des recherches (DC-M3-03, CR-M5-02) : un `SearchRecord` par recherche. */
  searchRecords: SearchRecordService;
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

/** Référence d'entité de M5. */
export function m5Ref(type: string, id: string): EntityRef {
  return { module: 'm5', type, id: id as UUID };
}

/** Lève une erreur normalisée de M5 (clé `m5.errors.<key>`, détails sans PII). */
export function fail(
  code: BiovigilErrorCode,
  key: string,
  details?: Record<string, JsonValue>,
): never {
  throw new BiovigilError(code, `m5.errors.${key}`, details);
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
  p: M5Platform,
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
  p: M5Platform,
  ctx: RequestContext,
  permission: string,
  resource?: AuthzResource,
): Promise<void> {
  await p.authz.assert(ctx, permission, resource);
}

/** Audit d'une écriture (dans la transaction). */
export function audit(p: M5Platform, tctx: TxRequestContext, input: AuditRecordInput) {
  return p.audit.record(tctx, input);
}

/** Publication d'un événement M5 par l'outbox (dans la transaction). */
export function publish<T>(p: M5Platform, tctx: TxRequestContext, def: EventDef<T>, payload: T) {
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
