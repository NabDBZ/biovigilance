/**
 * Outils de test de `@biovigil/audit` (données synthétiques seulement).
 */
import { randomBytes, randomUUID } from 'node:crypto';
import type pg from 'pg';
import type {
  Actor,
  EntityRef,
  EntityTypeDef,
  RequestContext,
  RoleCode,
  UUID,
} from '@biovigil/contracts';
import {
  EnvelopeEncryption,
  EnvelopePiiJsonSealer,
  LocalKeyProvider,
  SqlDataKeyStore,
  type SqlClient,
} from '@biovigil/security';
import { computeAuditHash } from '../src/record/canonical.js';
import { StaticEntityTypeRegistry } from '../src/record/entity-types.js';
import { AuditRecorder } from '../src/record/recorder.js';

/** Valeur « canari » synthétique. */
export const CANARY = 'CANARI-PII-0001';

const def = (
  module: EntityTypeDef['module'],
  type: string,
  opts: { regulated?: boolean; piiPaths?: string[] } = {},
): EntityTypeDef => ({
  module,
  type,
  labelKey: `entities.${module}.${type}`,
  regulated: opts.regulated ?? true,
  piiPaths: opts.piiPaths ?? [],
  retentionClass: 'SYNTHETIC',
  urlPath: (id) => `/${module}/${type}/${id}`,
  searchable: false,
});

/** Types d'entités synthétiques des tests. */
export const TEST_ENTITY_TYPES: EntityTypeDef[] = [
  def('m0', 'presentation'),
  def('m0', 'note', { regulated: false }),
  def('m1', 'synthetic_case', { piiPaths: ['$.patient.initials', 'reporter'] }),
];

export function entity(type = 'presentation', module: EntityRef['module'] = 'm0'): EntityRef {
  return { module, type, id: randomUUID() as UUID };
}

export function actor(roles: RoleCode[] = ['pv_head'], permissions: string[] = []): Actor {
  return {
    kind: 'user',
    id: randomUUID() as UUID,
    sessionId: 'sess-synthetic',
    roles,
    permissions: new Set(permissions),
  };
}

export function context(a: Actor = actor()): RequestContext {
  return { actor: a, locale: 'fr', correlationId: `corr-${randomUUID()}` };
}

export function securityFor(client: SqlClient) {
  const keys = new LocalKeyProvider({ 'kek-test': new Uint8Array(randomBytes(32)) }, 'kek-test');
  const encryption = new EnvelopeEncryption({ keys, store: new SqlDataKeyStore(client) });
  return { keys, encryption, sealer: new EnvelopePiiJsonSealer(encryption) };
}

export function recorderFor(client: SqlClient) {
  const sec = securityFor(client);
  const entityTypes = new StaticEntityTypeRegistry(TEST_ENTITY_TYPES);
  return { ...sec, entityTypes, recorder: new AuditRecorder({ entityTypes, sealer: sec.sealer }) };
}

export interface StoredRow {
  seq: string;
  at: string;
  actor_type: 'user' | 'service' | 'system';
  actor_id: string;
  on_behalf_of_id: string | null;
  action: string;
  module: string;
  entity_type: string;
  entity_id: string;
  before: unknown;
  after: unknown;
  changed_paths: string[] | null;
  reason: string | null;
  approved_by: string | null;
  correlation_id: string;
  session_id: string | null;
  prev_hash: string;
  hash: string;
  schema_version: number;
  metadata: unknown;
}

/** Lit toute la chaîne (connexion `pg` du propriétaire du schéma). */
export async function readChain(client: pg.Client): Promise<StoredRow[]> {
  const { rows } = await client.query<StoredRow>(
    `SELECT seq::text AS seq,
            to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at,
            actor_type::text AS actor_type, actor_id::text AS actor_id,
            on_behalf_of_id::text AS on_behalf_of_id, action, module::text AS module, entity_type,
            entity_id::text AS entity_id, before, after, changed_paths, reason,
            approved_by::text AS approved_by, correlation_id, session_id, prev_hash, hash,
            schema_version, metadata
       FROM audit_events ORDER BY audit_events.seq`,
  );
  return rows;
}

/** Recalcule la chaîne dans le test (indépendamment du module de vérification). */
export function firstBrokenSeq(rows: StoredRow[]): string | undefined {
  let prev = '0'.repeat(64);
  let expected = 1n;
  for (const r of rows) {
    const hash = computeAuditHash({
      seq: BigInt(r.seq),
      at: r.at,
      actorType: r.actor_type,
      actorId: r.actor_id,
      onBehalfOfId: r.on_behalf_of_id,
      action: r.action as never,
      module: r.module as never,
      entityType: r.entity_type,
      entityId: r.entity_id,
      before: r.before as never,
      after: r.after as never,
      changedPaths: r.changed_paths ?? [],
      reason: r.reason,
      approvedBy: r.approved_by,
      correlationId: r.correlation_id,
      prevHash: r.prev_hash,
      schemaVersion: r.schema_version,
      metadata: (r.metadata ?? null) as never,
    });
    if (BigInt(r.seq) !== expected || r.prev_hash !== prev || hash !== r.hash) return r.seq;
    prev = r.hash;
    expected++;
  }
  return undefined;
}
