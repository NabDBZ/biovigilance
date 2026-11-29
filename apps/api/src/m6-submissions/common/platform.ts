/**
 * Services de plateforme dont dépend M6 (interfaces des contrats seulement) et outils communs :
 * identifiants UUID v7, erreurs typées (`M6_ERROR_REASONS`), contexte d'écriture (permission +
 * transaction), audit et publication `submission.*` par l'outbox.
 *
 * En test : simulacres de `@biovigil/testing`. En production : services de M0 injectés par la
 * coquille `apps/api` (jetons `CORE_SERVICE_TOKENS`) ; voir `M6SubmissionsModule.forRoot`.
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
  type DeadlineMetEvidence,
  type DeadlineView,
  type ScheduleInput,
  type EntityRef,
  type EsignService,
  type EventBus,
  type EventDef,
  type HolidayProvider,
  type JsonValue,
  type ObjectStore,
  type RequestContext,
  type SettingsService,
  type TaskService,
  type TxClient,
  type TxRequestContext,
  type UUID,
  type VersionView,
} from '@biovigil/contracts';
import { M6_ERROR_REASONS, m6ErrorI18nKey, type M6ErrorReason } from '@biovigil/contracts/m6';

/** Exécution d'une unité de travail transactionnelle (Prisma `$transaction` en production). */
export interface M6TransactionRunner {
  run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T>;
  /** Crochet d'annulation (les dépôts en mémoire s'y restaurent). */
  onRollback?(tx: TxClient, fn: () => void): void;
}

/**
 * Lecture des versions de documents de M0 (API publique du dépôt documentaire ; jamais sa base)
 * et de leur contenu (rendu stocké).
 */
export interface M6DocumentPort {
  getVersion(ctx: RequestContext, versionId: UUID): Promise<VersionView | undefined>;
}

/** Lecture d'une échéance amont (contrôle `DEADLINE_NOT_OWNED` / `DEADLINE_CLOSED`). */
export interface M6DeadlineLookup {
  get(ctx: RequestContext, deadlineId: UUID): Promise<DeadlineView | undefined>;
  /**
   * Planification des règles techniques de M6 (`M6_*`, lot M6-22) par le moteur de M0.
   * Absente : aucune échéance M6 n'est planifiée (les tâches restent créées).
   */
  schedule?(ctx: TxRequestContext, input: ScheduleInput): Promise<DeadlineView>;
  /** Marque une échéance **de M6** respectée (INT-03 : seulement les règles `M6_*`). */
  markMet?(ctx: TxRequestContext, id: UUID, evidence: DeadlineMetEvidence): Promise<DeadlineView>;
  /** Échéances d'une entité de M6. */
  listForEntity?(entity: EntityRef): Promise<DeadlineView[]>;
}

/**
 * Qualification d'un connecteur par M7 (`validation.connector.qualified`). Valeur prudente : un
 * enregistrement inconnu n'est jamais qualifié.
 */
export interface M6QualificationPort {
  isQualified(validationRecordId: string): Promise<boolean>;
}

/** Aucun connecteur qualifié (valeur prudente tant que l'abonnement M7 n'est pas branché). */
export const NO_QUALIFIED_CONNECTORS: M6QualificationPort = { isQualified: async () => false };

/** Dépendances de plateforme de M6. */
export interface M6Platform {
  clock: Clock;
  transactions: M6TransactionRunner;
  audit: AuditService;
  /** Vue « m6 » du bus (M6 ne publie que sous `submission.*`). */
  events: EventBus;
  authz: AuthzService;
  esign: EsignService;
  tasks: TaskService;
  storage: ObjectStore;
  settings: Pick<SettingsService, 'flag'>;
  /** Jours ouvrables de Santé Canada (calendriers `CA_FED` + `ON`, INT-09). */
  holidays: HolidayProvider;
  documents: M6DocumentPort;
  deadlines?: M6DeadlineLookup;
  qualifications: M6QualificationPort;
}

let lastMs = -1;
let seq = 0;

/**
 * UUID v7 (horodatage ms + aléa), généré côté application (QO-69). Monotone dans une même
 * milliseconde (compteur de 12 bits dans `rand_a`, RFC 9562 §6.2) : l'ordre des identifiants
 * suit l'ordre de création (historique des validations, horloge figée des tests).
 */
export function newId(clock: Clock): UUID {
  const now = clock.now().getTime();
  const ms = BigInt(now);
  const b = randomBytes(16);
  for (let i = 0; i < 6; i++) b[i] = Number((ms >> BigInt(8 * (5 - i))) & 0xffn);
  if (now === lastMs && seq < 0xfff) seq += 1;
  else {
    lastMs = now;
    seq = b.readUInt16BE(6) & 0x3ff;
  }
  b.writeUInt8(0x70 | ((seq >> 8) & 0x0f), 6);
  b.writeUInt8(seq & 0xff, 7);
  b.writeUInt8((b.readUInt8(8) & 0x3f) | 0x80, 8);
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` as UUID;
}

/** Référence d'entité de M6. */
export function m6Ref(type: string, id: UUID): EntityRef {
  return { module: 'm6', type, id };
}

/** Lève une erreur typée de M6 : code normalisé du motif, clé i18n, détails sans PII. */
export function m6Fail(
  reason: M6ErrorReason,
  details: Record<string, JsonValue> = {},
  i18nKey?: string,
): never {
  throw new BiovigilError(M6_ERROR_REASONS[reason], i18nKey ?? m6ErrorI18nKey(reason), {
    reason,
    ...details,
  });
}

/**
 * Valide une entrée par son schéma Zod ; en cas d'échec, lève `VALIDATION` avec les seuls
 * chemins et codes (jamais la valeur refusée). Un motif typé peut être déduit du chemin.
 */
export function parseM6Input<T>(
  schema: {
    safeParse(v: unknown):
      | { success: true; data: T }
      | {
          success: false;
          error: { issues: { path: (string | number)[]; code: string; message: string }[] };
        };
  },
  value: unknown,
  reasonForPath?: (path: string) => M6ErrorReason | undefined,
): T {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const issues = r.error.issues.map((i) => `${i.path.join('.')}:${i.code}`);
  for (const i of r.error.issues) {
    const reason = reasonForPath?.(i.path.join('.'));
    if (reason) m6Fail(reason, { issues });
  }
  throw new BiovigilError('VALIDATION', 'm6.errors.invalid_input', { issues });
}

/** Contexte d'écriture : vérifie la permission puis exécute dans une transaction. */
export async function write<T>(
  p: M6Platform,
  ctx: RequestContext,
  permission: string | null,
  resource: AuthzResource | undefined,
  fn: (tctx: TxRequestContext) => Promise<T>,
): Promise<T> {
  if (permission) await p.authz.assert(ctx, permission, resource);
  return p.transactions.run(ctx, fn);
}

/** Audit d'une écriture (dans la transaction). */
export function audit(p: M6Platform, tctx: TxRequestContext, input: AuditRecordInput) {
  return p.audit.record(tctx, input);
}

/** Publication d'un événement `submission.*` par l'outbox (dans la transaction). */
export function publish<T>(p: M6Platform, tctx: TxRequestContext, def: EventDef<T>, payload: T) {
  return p.events.publish(tctx, def, payload);
}

/** JSON canonique (clés triées) : condensé d'idempotence et manifeste. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/** SHA-256 hexadécimal. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Lit un flux web jusqu'au bout. */
export async function readAll(stream: ReadableStream): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value as Uint8Array);
  }
  return Buffer.concat(chunks);
}
