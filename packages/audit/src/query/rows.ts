/**
 * Lecture des lignes de `audit_events` et conversion vers la forme hachée (partagée par la
 * consultation et la vérification).
 *
 * @packageDocumentation
 */
import type { AuditAction, JsonValue, ModuleCode, UUID } from '@biovigil/contracts';
import type { AuditHashMaterial } from '../record/canonical.js';

/** Colonnes lues (horodatage reformaté à la milliseconde, comme au hachage). */
export const AUDIT_ROW_COLUMNS = `a.id::text AS id, a.seq::text AS seq,
  to_char(a.at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at,
  a.actor_type::text AS actor_type, a.actor_id::text AS actor_id,
  a.on_behalf_of_id::text AS on_behalf_of_id, a.action, a.module::text AS module, a.entity_type,
  a.entity_id::text AS entity_id, a.before, a.after, a.changed_paths, a.reason,
  a.approved_by::text AS approved_by, a.correlation_id, a.session_id,
  a.prev_hash::text AS prev_hash, a.hash::text AS hash, a.schema_version, a.metadata`;

/** Ligne brute de `audit_events`. */
export interface AuditRow {
  id: string;
  seq: string;
  at: string;
  actor_type: 'user' | 'service' | 'system';
  actor_id: string;
  on_behalf_of_id: string | null;
  action: string;
  module: string;
  entity_type: string;
  entity_id: string;
  before: JsonValue | null;
  after: JsonValue | null;
  changed_paths: string[] | null;
  reason: string | null;
  approved_by: string | null;
  correlation_id: string;
  session_id: string | null;
  prev_hash: string;
  hash: string;
  schema_version: number;
  metadata: Record<string, JsonValue> | null;
}

/** Événement d'audit lu (forme TypeScript). */
export interface StoredAuditEvent extends AuditHashMaterial {
  id: UUID;
  sessionId: string | null;
  hash: string;
}

/** Convertit une ligne en événement. */
export function fromRow(r: AuditRow): StoredAuditEvent {
  return {
    id: r.id as UUID,
    seq: BigInt(r.seq),
    at: r.at,
    actorType: r.actor_type,
    actorId: r.actor_id,
    onBehalfOfId: r.on_behalf_of_id,
    action: r.action as AuditAction,
    module: r.module as ModuleCode,
    entityType: r.entity_type,
    entityId: r.entity_id,
    before: r.before ?? null,
    after: r.after ?? null,
    changedPaths: r.changed_paths ?? [],
    reason: r.reason,
    approvedBy: r.approved_by,
    correlationId: r.correlation_id,
    sessionId: r.session_id,
    prevHash: r.prev_hash,
    hash: r.hash,
    schemaVersion: r.schema_version ?? 1,
    metadata: r.metadata ?? null,
  };
}
