/**
 * Dépôt de M2 : interface commune et implémentation en mémoire (tests, banc d'essai). La version
 * PostgreSQL ({@link PrismaM2Store}) écrit dans les tables `m2_*` par la transaction `ctx.tx`.
 *
 * Les lectures excluent les enregistrements supprimés logiquement (`deletedAt`), sauf demande.
 *
 * @packageDocumentation
 */
import type { TxClient, TxRequestContext, UUID } from '@biovigil/contracts';
import { fail } from '../common/platform.js';
import type { M2Kind, M2Rec } from './model.js';

/** Filtre d'égalité sur des champs scalaires. */
export type M2Where<K extends M2Kind> = Partial<M2Rec<K>>;

/** Dépôt de M2. */
export interface M2Store {
  get<K extends M2Kind>(kind: K, id: string): Promise<M2Rec<K> | undefined>;
  find<K extends M2Kind>(
    kind: K,
    where?: M2Where<K>,
    opts?: { includeDeleted?: boolean },
  ): Promise<M2Rec<K>[]>;
  insert<K extends M2Kind>(tctx: TxRequestContext, kind: K, rec: M2Rec<K>): Promise<M2Rec<K>>;
  update<K extends M2Kind>(tctx: TxRequestContext, kind: K, rec: M2Rec<K>): Promise<M2Rec<K>>;
  /** Numéro lisible `BIO-<prefix>-<year>-NNNN` (sans trou en cas d'annulation). */
  nextNumber(tctx: TxRequestContext, prefix: string, year: number): Promise<string>;
}

const clone = <T>(v: T): T => structuredClone(v);

function matches(rec: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([k, v]) => v === undefined || rec[k] === v);
}

/** Dépôt en mémoire, transactionnel par le crochet d'annulation du simulacre. */
export class InMemoryM2Store implements M2Store {
  private readonly data = new Map<M2Kind, Map<UUID, Record<string, unknown>>>();
  private readonly counters = new Map<string, number>();

  constructor(private readonly onRollback?: (tx: TxClient, fn: () => void) => void) {}

  private table(kind: M2Kind): Map<UUID, Record<string, unknown>> {
    let t = this.data.get(kind);
    if (!t) this.data.set(kind, (t = new Map()));
    return t;
  }

  async get<K extends M2Kind>(kind: K, id: string): Promise<M2Rec<K> | undefined> {
    const r = this.table(kind).get(id as UUID);
    return r ? (clone(r) as M2Rec<K>) : undefined;
  }

  async find<K extends M2Kind>(
    kind: K,
    where: M2Where<K> = {},
    opts: { includeDeleted?: boolean } = {},
  ): Promise<M2Rec<K>[]> {
    return [...this.table(kind).values()]
      .filter((r) => (opts.includeDeleted || !r['deletedAt']) && matches(r, where))
      .map((r) => clone(r) as M2Rec<K>);
  }

  async insert<K extends M2Kind>(
    tctx: TxRequestContext,
    kind: K,
    rec: M2Rec<K>,
  ): Promise<M2Rec<K>> {
    const id = (rec as { id: UUID }).id;
    const t = this.table(kind);
    if (t.has(id)) fail('CONFLICT', 'duplicate_id', { kind, id });
    this.assertUnique(kind, rec as Record<string, unknown>);
    t.set(id, clone(rec) as Record<string, unknown>);
    this.onRollback?.(tctx.tx, () => t.delete(id));
    return clone(rec);
  }

  async update<K extends M2Kind>(
    tctx: TxRequestContext,
    kind: K,
    rec: M2Rec<K>,
  ): Promise<M2Rec<K>> {
    const id = (rec as { id: UUID }).id;
    const t = this.table(kind);
    const before = t.get(id);
    if (!before) fail('NOT_FOUND', 'not_found', { kind, id });
    if (kind === 'snapshot' || kind === 'foreignWatchRun') {
      fail('INVALID_STATE', 'append_only', { kind, id });
    }
    t.set(id, clone(rec) as Record<string, unknown>);
    this.onRollback?.(tctx.tx, () => t.set(id, before));
    return clone(rec);
  }

  async nextNumber(tctx: TxRequestContext, prefix: string, year: number): Promise<string> {
    const key = `${prefix}-${year}`;
    const n = (this.counters.get(key) ?? 0) + 1;
    this.counters.set(key, n);
    this.onRollback?.(tctx.tx, () => this.counters.set(key, n - 1));
    return `BIO-${prefix}-${year}-${String(n).padStart(4, '0')}`;
  }

  /** Contraintes d'unicité et de chevauchement portées par la base (M2-01). */
  private assertUnique(kind: M2Kind, rec: Record<string, unknown>): void {
    const rows = [...this.table(kind).values()];
    if ('number' in rec && rows.some((r) => r['number'] === rec['number'])) {
      fail('CONFLICT', 'duplicate_number', { kind });
    }
    if (kind === 'referenceDate' && rows.some((r) => r['substanceId'] === rec['substanceId'])) {
      fail('CONFLICT', 'duplicate_reference_date', {});
    }
    if (kind === 'report' && rec['scheduleId']) {
      const overlap = rows.some(
        (r) =>
          r['scheduleId'] === rec['scheduleId'] &&
          !r['deletedAt'] &&
          r['status'] !== 'cancelled' &&
          (r['periodStart'] as string) <= (rec['periodEnd'] as string) &&
          (rec['periodStart'] as string) <= (r['periodEnd'] as string),
      );
      if (overlap) fail('CONFLICT', 'period_overlap', {});
    }
  }
}
