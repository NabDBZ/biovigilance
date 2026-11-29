/**
 * Dépôt de M3 (port générique par table) et implémentation en mémoire. Les invariants de la
 * migration `m3_01_init` sont reproduits en mémoire : identifiants uniques (PMID, DOI, PUI),
 * une stratégie active par substance, unicité (stratégie, version), (stratégie, source),
 * (exécution, article), aucune suppression. Les écritures d'une transaction annulée sont
 * restaurées (crochet `onRollback`). L'implémentation PostgreSQL est `PrismaM3Store`.
 *
 * @packageDocumentation
 */
import type { TxClient, TxRequestContext, UUID } from '@biovigil/contracts';
import { m3Fail } from '../common/platform.js';
import type { M3Table, M3Tables } from './model.js';

/** Filtre d'égalité sur les champs d'une ligne. */
export type Where<T> = { [K in keyof T]?: T[K] };

/** Port du dépôt de M3. Les écritures reçoivent le contexte transactionnel. */
export interface M3Store {
  get<K extends M3Table>(table: K, id: UUID): Promise<M3Tables[K] | undefined>;
  list<K extends M3Table>(table: K, where?: Where<M3Tables[K]>): Promise<M3Tables[K][]>;
  insert<K extends M3Table>(tctx: TxRequestContext, table: K, row: M3Tables[K]): Promise<void>;
  update<K extends M3Table>(tctx: TxRequestContext, table: K, row: M3Tables[K]): Promise<void>;
}

const clone = <T>(v: T): T => structuredClone(v);

function matches<T>(row: T, where: Where<T> | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(
    ([k, v]) => v === undefined || (row as Record<string, unknown>)[k] === v,
  );
}

/** Contraintes d'unicité reproduites en mémoire (nom de la contrainte SQL → champs). */
const UNIQUE: {
  [K in M3Table]?: {
    name: string;
    fields: (keyof M3Tables[K])[];
    when?: (r: M3Tables[K]) => boolean;
  }[];
} = {
  sources: [{ name: 'm3_lit_source_code_name_key', fields: ['code', 'name'] }],
  strategies: [
    { name: 'm3_lit_strategy_substance_id_version_key', fields: ['substanceId', 'version'] },
    {
      name: 'm3_lit_strategy_one_active_per_substance',
      fields: ['substanceId'],
      when: (r) => r.status === 'active' && r.deletedAt === null,
    },
  ],
  queries: [
    { name: 'm3_lit_strategy_query_strategy_id_source_id_key', fields: ['strategyId', 'sourceId'] },
  ],
  articles: [
    { name: 'm3_article_pmid_key', fields: ['pmid'], when: (r) => r.pmid !== null },
    { name: 'm3_article_doi_key', fields: ['doi'], when: (r) => r.doi !== null },
    { name: 'm3_article_embase_pui_key', fields: ['embasePui'], when: (r) => r.embasePui !== null },
  ],
  hits: [{ name: 'm3_article_hit_run_id_article_id_key', fields: ['runId', 'articleId'] }],
};

/** Implémentation en mémoire (tests, banc d'essai, démonstration sans base). */
export class InMemoryM3Store implements M3Store {
  private readonly t = new Map<M3Table, Map<UUID, unknown>>();

  constructor(private readonly onRollback?: (tx: TxClient, fn: () => void) => void) {}

  private map(table: M3Table): Map<UUID, unknown> {
    let m = this.t.get(table);
    if (!m) this.t.set(table, (m = new Map()));
    return m;
  }

  async get<K extends M3Table>(table: K, id: UUID): Promise<M3Tables[K] | undefined> {
    const v = this.map(table).get(id) as M3Tables[K] | undefined;
    return v === undefined ? undefined : clone(v);
  }

  async list<K extends M3Table>(table: K, where?: Where<M3Tables[K]>): Promise<M3Tables[K][]> {
    return [...(this.map(table).values() as Iterable<M3Tables[K]>)]
      .filter((r) => matches(r, where))
      .map((r) => clone(r));
  }

  private checkUnique<K extends M3Table>(table: K, row: M3Tables[K] & { id: UUID }): void {
    for (const u of (UNIQUE[table] ?? []) as {
      name: string;
      fields: (keyof M3Tables[K])[];
      when?: (r: M3Tables[K]) => boolean;
    }[]) {
      if (u.when && !u.when(row)) continue;
      for (const other of this.map(table).values() as Iterable<M3Tables[K] & { id: UUID }>) {
        if (other.id === row.id || (u.when && !u.when(other))) continue;
        if (u.fields.every((f) => other[f] === row[f])) {
          m3Fail('CONFLICT', 'unique_violation', { constraint: u.name });
        }
      }
    }
  }

  private put<K extends M3Table>(tctx: TxRequestContext, table: K, row: M3Tables[K]): void {
    const r = row as M3Tables[K] & { id: UUID };
    this.checkUnique(table, r);
    const map = this.map(table);
    const before = map.get(r.id);
    map.set(r.id, clone(row));
    this.onRollback?.(tctx.tx, () => {
      if (before === undefined) map.delete(r.id);
      else map.set(r.id, before);
    });
  }

  async insert<K extends M3Table>(tctx: TxRequestContext, table: K, row: M3Tables[K]) {
    if (this.map(table).has((row as { id: UUID }).id)) {
      m3Fail('CONFLICT', 'unique_violation', { constraint: `${table}_pkey` });
    }
    this.put(tctx, table, row);
  }

  async update<K extends M3Table>(tctx: TxRequestContext, table: K, row: M3Tables[K]) {
    const id = (row as { id: UUID }).id;
    if (!this.map(table).has(id)) m3Fail('NOT_FOUND', 'not_found', { table, id });
    if (table === 'hits' || table === 'localReviews') {
      m3Fail('INVALID_STATE', 'append_only', { table });
    }
    this.put(tctx, table, row);
  }
}
