/**
 * Stockage des clés de données (DEK) enveloppées : une clé par enregistrement (portée
 * `EntityRef`), table `encryption_keys` (M0 §5.2, modèle `EncryptionKey`). Détruire la clé
 * d'une portée rend illisibles toutes ses PII : c'est l'effacement cryptographique
 * (REQ-M0-061).
 *
 * @packageDocumentation
 */
import type { EntityRef, UUID } from '@biovigil/contracts';
import type { SqlClient } from './sql.js';

/** Clé de données stockée (jamais en clair). */
export interface DataKeyRecord {
  id: UUID;
  scope: EntityRef;
  /** Enveloppe de la DEK (vide après destruction). */
  wrappedKey: Uint8Array;
  kekId: string;
  destroyedAt: Date | null;
  destroyedByDisposalId: UUID | null;
}

/** Stockage des clés de données. `db` : client de transaction à utiliser (sinon le client par défaut). */
export interface DataKeyStore {
  findByScope(scope: EntityRef, db?: SqlClient): Promise<DataKeyRecord | null>;
  findById(id: UUID, db?: SqlClient): Promise<DataKeyRecord | null>;
  /** Insère la clé si la portée n'en a pas encore ; retourne la clé de la portée (gagnante en cas de course). */
  insertIfAbsent(
    record: Omit<DataKeyRecord, 'destroyedAt' | 'destroyedByDisposalId'>,
    db?: SqlClient,
  ): Promise<DataKeyRecord>;
  /** Détruit l'enveloppe de la clé (irréversible) ; retourne `false` si déjà détruite ou absente. */
  destroy(scope: EntityRef, disposalId: UUID, db?: SqlClient): Promise<boolean>;
  /** Clés actives enveloppées par une KEK donnée (rotation), par lots. */
  listByKek(kekId: string, limit: number, db?: SqlClient): Promise<DataKeyRecord[]>;
  /** Remplace l'enveloppe d'une clé active (rotation de KEK) ; `false` si elle a changé entre-temps. */
  rewrap(
    id: UUID,
    from: { kekId: string },
    to: { wrappedKey: Uint8Array; kekId: string },
    db?: SqlClient,
  ): Promise<boolean>;
}

function scopeKey(s: EntityRef): string {
  return `${s.module}\u0000${s.type}\u0000${s.id}`;
}

/** Stockage en mémoire (tests unitaires et outils hors base). */
export class InMemoryDataKeyStore implements DataKeyStore {
  private readonly byScope = new Map<string, DataKeyRecord>();

  async findByScope(scope: EntityRef): Promise<DataKeyRecord | null> {
    return this.byScope.get(scopeKey(scope)) ?? null;
  }

  async findById(id: UUID): Promise<DataKeyRecord | null> {
    for (const r of this.byScope.values()) if (r.id === id) return r;
    return null;
  }

  async insertIfAbsent(
    record: Omit<DataKeyRecord, 'destroyedAt' | 'destroyedByDisposalId'>,
  ): Promise<DataKeyRecord> {
    const k = scopeKey(record.scope);
    const existing = this.byScope.get(k);
    if (existing) return existing;
    const stored: DataKeyRecord = {
      ...record,
      wrappedKey: new Uint8Array(record.wrappedKey),
      destroyedAt: null,
      destroyedByDisposalId: null,
    };
    this.byScope.set(k, stored);
    return stored;
  }

  async destroy(scope: EntityRef, disposalId: UUID): Promise<boolean> {
    const r = this.byScope.get(scopeKey(scope));
    if (!r || r.destroyedAt) return false;
    r.wrappedKey.fill(0);
    this.byScope.set(scopeKey(scope), {
      ...r,
      wrappedKey: new Uint8Array(0),
      destroyedAt: new Date(),
      destroyedByDisposalId: disposalId,
    });
    return true;
  }

  async listByKek(kekId: string, limit: number): Promise<DataKeyRecord[]> {
    return [...this.byScope.values()]
      .filter((r) => r.kekId === kekId && !r.destroyedAt)
      .slice(0, limit);
  }

  async rewrap(
    id: UUID,
    from: { kekId: string },
    to: { wrappedKey: Uint8Array; kekId: string },
  ): Promise<boolean> {
    for (const [k, r] of this.byScope) {
      if (r.id === id && r.kekId === from.kekId && !r.destroyedAt) {
        this.byScope.set(k, { ...r, wrappedKey: new Uint8Array(to.wrappedKey), kekId: to.kekId });
        return true;
      }
    }
    return false;
  }
}

interface KeyRow {
  id: string;
  scope_module: string;
  scope_type: string;
  scope_id: string;
  wrapped_key: Uint8Array;
  kek_id: string;
  destroyed_at: Date | null;
  destroyed_by_disposal_id: string | null;
}

const COLUMNS =
  'id::text AS id, scope_module::text AS scope_module, scope_type, scope_id::text AS scope_id, wrapped_key, kek_id, destroyed_at, destroyed_by_disposal_id::text AS destroyed_by_disposal_id';

function toRecord(row: KeyRow): DataKeyRecord {
  return {
    id: row.id as UUID,
    scope: {
      module: row.scope_module as EntityRef['module'],
      type: row.scope_type,
      id: row.scope_id as UUID,
    },
    wrappedKey: new Uint8Array(row.wrapped_key),
    kekId: row.kek_id,
    destroyedAt: row.destroyed_at,
    destroyedByDisposalId: (row.destroyed_by_disposal_id as UUID | null) ?? null,
  };
}

/** Stockage PostgreSQL (table `encryption_keys` de la migration `0001_core`). */
export class SqlDataKeyStore implements DataKeyStore {
  constructor(private readonly client: SqlClient) {}

  private async one(db: SqlClient, where: string, values: unknown[]) {
    const rows = await db.$queryRawUnsafe<KeyRow[]>(
      `SELECT ${COLUMNS} FROM encryption_keys WHERE ${where}`,
      ...values,
    );
    return rows[0] ? toRecord(rows[0]) : null;
  }

  findByScope(scope: EntityRef, db: SqlClient = this.client): Promise<DataKeyRecord | null> {
    return this.one(
      db,
      'scope_module = $1::"ModuleCode" AND scope_type = $2 AND scope_id = $3::uuid',
      [scope.module, scope.type, scope.id],
    );
  }

  findById(id: UUID, db: SqlClient = this.client): Promise<DataKeyRecord | null> {
    return this.one(db, 'id = $1::uuid', [id]);
  }

  async insertIfAbsent(
    record: Omit<DataKeyRecord, 'destroyedAt' | 'destroyedByDisposalId'>,
    db: SqlClient = this.client,
  ): Promise<DataKeyRecord> {
    await db.$executeRawUnsafe(
      `INSERT INTO encryption_keys (id, scope_module, scope_type, scope_id, wrapped_key, kek_id)
       VALUES ($1::uuid, $2::"ModuleCode", $3, $4::uuid, $5, $6)
       ON CONFLICT (scope_module, scope_type, scope_id) DO NOTHING`,
      record.id,
      record.scope.module,
      record.scope.type,
      record.scope.id,
      Buffer.from(record.wrappedKey),
      record.kekId,
    );
    const stored = await this.findByScope(record.scope, db);
    if (!stored) throw new Error('clé de données introuvable après insertion');
    return stored;
  }

  async destroy(scope: EntityRef, disposalId: UUID, db: SqlClient = this.client): Promise<boolean> {
    const n = await db.$executeRawUnsafe(
      `UPDATE encryption_keys
          SET wrapped_key = ''::bytea, destroyed_at = clock_timestamp(), destroyed_by_disposal_id = $4::uuid
        WHERE scope_module = $1::"ModuleCode" AND scope_type = $2 AND scope_id = $3::uuid
          AND destroyed_at IS NULL`,
      scope.module,
      scope.type,
      scope.id,
      disposalId,
    );
    return n > 0;
  }

  async listByKek(
    kekId: string,
    limit: number,
    db: SqlClient = this.client,
  ): Promise<DataKeyRecord[]> {
    const rows = await db.$queryRawUnsafe<KeyRow[]>(
      `SELECT ${COLUMNS} FROM encryption_keys
        WHERE kek_id = $1 AND destroyed_at IS NULL ORDER BY id LIMIT $2::int`,
      kekId,
      limit,
    );
    return rows.map(toRecord);
  }

  async rewrap(
    id: UUID,
    from: { kekId: string },
    to: { wrappedKey: Uint8Array; kekId: string },
    db: SqlClient = this.client,
  ): Promise<boolean> {
    const n = await db.$executeRawUnsafe(
      `UPDATE encryption_keys SET wrapped_key = $3, kek_id = $4
        WHERE id = $1::uuid AND kek_id = $2 AND destroyed_at IS NULL`,
      id,
      from.kekId,
      Buffer.from(to.wrappedKey),
      to.kekId,
    );
    return n > 0;
  }
}
