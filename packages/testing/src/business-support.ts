/**
 * Outils communs aux simulacres métier (M0-08), adossés aux simulacres de plateforme de M0-07
 * (`createInMemoryCore`) : chaque écriture métier s'exécute dans une transaction simulée du cœur,
 * y est auditée (`core.audit`, chaîne vérifiable) et y publie ses événements (`core.events`,
 * outbox). En cas d'erreur, la transaction est annulée : audit, événements **et** état en mémoire
 * du simulacre (enregistrements « mis en scène » par {@link BusinessKit.stage}).
 *
 * @packageDocumentation
 */
import type { z } from 'zod';
import {
  BiovigilError,
  type AuditRecordInput,
  type BiovigilErrorCode,
  type EntityRef,
  type EntityTypeDef,
  type EventDef,
  type JsonValue,
  type Page,
  type RequestContext,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import type { FakeClock } from './core/clock.js';
import { createInMemoryCore, type InMemoryCore } from './core/create-core.js';
import { uuidv7 } from './core/ids.js';

/** Numéros métier lisibles (`BIO-DOC-2026-000001`, compatibles avec `SafeParam` `ref`). */
export class NumberSequence {
  private readonly counters = new Map<string, number>();

  constructor(private readonly clock: { now(): Date }) {}

  /** Prochain numéro du type `kind` (lettres majuscules) pour l'année courante (UTC). */
  next(kind: string): string {
    const year = this.clock.now().getUTCFullYear();
    const key = `${kind}-${year}`;
    const n = (this.counters.get(key) ?? 0) + 1;
    this.counters.set(key, n);
    return `BIO-${kind}-${year}-${String(n).padStart(6, '0')}`;
  }
}

const m0Business = (
  type: string,
  opts: { regulated?: boolean; retentionClass?: string; urlPath?: string } = {},
): EntityTypeDef => ({
  module: 'm0',
  type,
  labelKey: `entities.m0.${type}`,
  regulated: opts.regulated ?? true,
  piiPaths: [],
  retentionClass: opts.retentionClass ?? 'CORE_RECORDS_SYNTHETIC',
  urlPath: (id: UUID) => `${opts.urlPath ?? `/${type.replace(/_/g, '-')}s`}/${id}`,
  searchable: type === 'document',
});

/**
 * Types d'entités de M0 manipulés par les simulacres métier (enregistrés dans le registre du
 * cœur pour que l'audit les accepte en mode strict).
 */
export const BUSINESS_ENTITY_TYPES: readonly EntityTypeDef[] = [
  m0Business('document', { urlPath: '/documents' }),
  m0Business('document_version', { urlPath: '/document-versions' }),
  m0Business('signature', { urlPath: '/signatures' }),
  m0Business('signed_snapshot', { urlPath: '/signatures/snapshots' }),
  m0Business('legal_hold', { urlPath: '/admin/legal-holds' }),
  m0Business('export_package', { urlPath: '/exports' }),
  m0Business('import_batch', { urlPath: '/imports' }),
  m0Business('import_item', { urlPath: '/imports/items' }),
  m0Business('deadline', { urlPath: '/deadlines' }),
  m0Business('task', { urlPath: '/tasks' }),
  m0Business('saved_search', { regulated: false, urlPath: '/search/saved' }),
  m0Business('notification', { regulated: false, urlPath: '/notifications' }),
];

/** Enregistre les types d'entités métier de M0 dans un cœur (idempotent). */
export function registerBusinessEntityTypes(core: InMemoryCore): void {
  for (const def of BUSINESS_ENTITY_TYPES) {
    if (!core.entityTypes.get(def.module, def.type)) core.entityTypes.register(def);
  }
}

/** Options communes des simulacres métier. */
export interface BusinessMockOptions {
  /** Cœur de plateforme (M0-07) ; créé s'il est absent. */
  core?: InMemoryCore;
  /** Séquence de numéros partagée entre simulacres. */
  numbers?: NumberSequence;
}

/** Dépendances résolues d'un simulacre métier. */
export interface BusinessKit {
  core: InMemoryCore;
  clock: FakeClock;
  numbers: NumberSequence;
  /** Nouvel identifiant UUID v7 (horodaté par l'horloge factice). */
  id(): UUID;
  /** Instant courant ISO 8601 UTC. */
  now(): string;
  /** Exécute `fn` dans une transaction du cœur (jointe si `ctx.tx` est déjà ouverte). */
  run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T>;
  /** Enregistre un événement d'audit dans la transaction. */
  audit(ctx: TxRequestContext, input: AuditRecordInput): Promise<void>;
  /** Publie un événement `core.*` dans l'outbox de la transaction. */
  publish<T>(ctx: TxRequestContext, def: EventDef<T>, payload: T): Promise<void>;
  /** Mémorise l'état d'un enregistrement pour le restaurer si la transaction est annulée. */
  stage<T extends object>(ctx: TxRequestContext, record: T): T;
  /** Rappel exécuté si la transaction est annulée (ex. retirer un enregistrement créé). */
  onRollback(ctx: TxRequestContext, cb: () => void): void;
}

/** Résout les options : cœur (créé au besoin), types d'entités métier enregistrés. */
export function resolveKit(options: BusinessMockOptions = {}): BusinessKit {
  const core = options.core ?? createInMemoryCore();
  registerBusinessEntityTypes(core);
  const clock = core.clock;
  return {
    core,
    clock,
    numbers: options.numbers ?? new NumberSequence(clock),
    id: () => uuidv7(clock.now()),
    now: () => clock.nowIso(),
    run: (ctx, fn) => core.transaction(ctx, fn),
    audit: async (ctx, input) => {
      await core.audit.record(ctx, input);
    },
    publish: async (ctx, def, payload) => {
      await core.events.publish(ctx, def, payload);
    },
    stage: (ctx, record) => {
      const saved = structuredClone(record);
      core.transactions.onRollback(ctx.tx, () => {
        for (const k of Object.keys(record)) {
          if (!(k in saved)) Reflect.deleteProperty(record, k);
        }
        Object.assign(record, saved);
      });
      return record;
    },
    onRollback: (ctx, cb) => core.transactions.onRollback(ctx.tx, cb),
  };
}

/** Lève une erreur normalisée (message = code, aucune PII). */
export function fail(
  code: BiovigilErrorCode,
  i18nKey: string,
  details?: Record<string, JsonValue>,
): never {
  throw new BiovigilError(code, i18nKey, details);
}

/** Exige une permission de l'acteur (`FORBIDDEN` sinon). */
export function requirePermission(ctx: RequestContext, permission: string): void {
  if (!ctx.actor.permissions.has(permission)) {
    fail('FORBIDDEN', 'errors.forbidden', { permission });
  }
}

/** Exige un motif non vide (`REASON_REQUIRED` sinon) ; renvoie le motif épuré. */
export function requireReason(reason: string | undefined, field = 'reason'): string {
  if (typeof reason !== 'string' || reason.trim().length === 0) {
    fail('REASON_REQUIRED', 'errors.reason_required', { field });
  }
  return reason.trim();
}

/** Valide une entrée avec un schéma Zod (`VALIDATION` sinon ; chemins seulement, jamais de valeur). */
export function parseOrFail<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) {
    fail('VALIDATION', 'errors.validation', {
      paths: r.error.issues.map((i) => i.path.join('.')),
    });
  }
  return r.data;
}

/** Pagination par curseur (le curseur est la position, en texte). */
export function paginate<T>(items: T[], page: { cursor?: string; limit?: number } = {}): Page<T> {
  const start = page.cursor ? Number.parseInt(page.cursor, 10) || 0 : 0;
  const limit = Math.min(Math.max(page.limit ?? 50, 1), 200);
  const slice = items.slice(start, start + limit);
  const next = start + limit;
  return {
    items: slice,
    ...(next < items.length ? { nextCursor: String(next) } : {}),
    total: items.length,
  };
}

/** Égalité de deux références d'entité. */
export function sameEntity(a: EntityRef, b: EntityRef): boolean {
  return a.module === b.module && a.type === b.type && a.id === b.id;
}

/** Référence d'une entité de M0. */
export function m0Ref(type: string, id: UUID): EntityRef {
  return { module: 'm0', type, id };
}
