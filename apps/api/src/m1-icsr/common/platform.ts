/**
 * Services de plateforme dont dépend M1 (interfaces des contrats seulement) et outils communs :
 * identifiants UUID v7, transaction, contrôle d'accès, audit et publication par l'outbox.
 *
 * En test : simulacres de `@biovigil/testing` (`createInMemoryCore`, `createInMemoryBusiness`).
 * En production : services de M0 injectés par la coquille `apps/api` (jetons `CORE_SERVICE_TOKENS`).
 *
 * @packageDocumentation
 */
import { randomBytes } from 'node:crypto';
import {
  BiovigilError,
  type AuditRecordInput,
  type AuditService,
  type AuthzResource,
  type AuthzService,
  type Clock,
  type DeadlineService,
  type EntityRef,
  type EsignService,
  type EventBus,
  type EventDef,
  type JsonValue,
  type NotificationService,
  type PiiCrypto,
  type RequestContext,
  type TaskService,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';

/** Exécution d'une unité de travail transactionnelle (Prisma `$transaction` en production). */
export interface M1TransactionRunner {
  run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T>;
  /** Crochet d'annulation (les dépôts en mémoire s'y restaurent). */
  onRollback?(tx: TxClient, fn: () => void): void;
}

/** Dépendances de plateforme de M1. */
export interface M1Platform {
  clock: Clock;
  transactions: M1TransactionRunner;
  audit: AuditService;
  events: EventBus;
  authz: AuthzService;
  pii: PiiCrypto;
  esign: EsignService;
  /** Vue « m1 » du service d'échéances (M1 ne planifie que ses règles, INT-03). */
  deadlines: DeadlineService;
  /** Tâches (suivi d'un intake incomplet, tâches critiques). */
  tasks: TaskService;
  /** Notifications (repli de l'alerte à M4, lot M1-33) ; facultatif. */
  notifications?: NotificationService;
}

/** UUID v7 (horodatage ms + aléa), généré côté application (QO-69). */
export function newId(clock: Clock): UUID {
  const ms = BigInt(clock.now().getTime());
  const b = randomBytes(16);
  for (let i = 0; i < 6; i++) b[i] = Number((ms >> BigInt(8 * (5 - i))) & 0xffn);
  b.writeUInt8((b.readUInt8(6) & 0x0f) | 0x70, 6);
  b.writeUInt8((b.readUInt8(8) & 0x3f) | 0x80, 8);
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` as UUID;
}

/** Instant courant ISO (UTC). */
export function nowIso(clock: Clock): string {
  return clock.now().toISOString();
}

/** Référence d'entité de M1. */
export function m1Ref(type: string, id: UUID): EntityRef {
  return { module: 'm1', type, id };
}

/** Lève une erreur normalisée de M1 (détails sans PII). */
export function fail(
  code: ConstructorParameters<typeof BiovigilError>[0],
  key: string,
  details?: Record<string, JsonValue>,
): never {
  throw new BiovigilError(code, `m1.errors.${key}`, details);
}

/**
 * Valide une entrée par son schéma Zod ; en cas d'échec, lève `VALIDATION` avec les seuls chemins
 * et codes (jamais la valeur refusée, qui peut être une PII).
 */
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
  p: M1Platform,
  ctx: RequestContext,
  permission: string | null,
  resource: AuthzResource | undefined,
  fn: (tctx: TxRequestContext) => Promise<T>,
): Promise<T> {
  if (permission) await p.authz.assert(ctx, permission, resource);
  return p.transactions.run(ctx, fn);
}

/** Audit d'une écriture (dans la transaction). */
export function audit(p: M1Platform, tctx: TxRequestContext, input: AuditRecordInput) {
  return p.audit.record(tctx, input);
}

/** Publication d'un événement `icsr.*` par l'outbox (dans la transaction). */
export function publish<T>(p: M1Platform, tctx: TxRequestContext, def: EventDef<T>, payload: T) {
  return p.events.publish(tctx, def, payload);
}
