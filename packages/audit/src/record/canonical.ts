/**
 * Forme canonique et hachage d'un événement d'audit (M0 §7.1.4) :
 * `hash = SHA-256(prev_hash ‖ JCS({seq, at, actorType, actorId, onBehalfOfId, action, module,
 * entityType, entityId, before, after, changedPaths, reason, approvedBy, correlationId}))`.
 *
 * - JCS = canonicalisation JSON RFC 8785 : clés triées par unités UTF-16, aucun espace, nombres
 *   sérialisés selon ECMAScript ;
 * - `seq` est sérialisé en chaîne décimale ; `at` en ISO 8601 UTC à la milliseconde
 *   (`YYYY-MM-DDTHH:MM:SS.mmmZ`) ; un champ absent vaut `null` ;
 * - **version 2** (`schema_version = 2`, contrats 0.3.0) : la forme canonique ajoute
 *   `schemaVersion: 2` et `metadata` (colonne `audit_events.metadata`, `null` si absente) ; un
 *   événement de version 1 (métadonnées sous `after.$metadata`) reste vérifié par la forme 1 ;
 * - les PII de `before`/`after` sont déjà chiffrées (enveloppes `{$enc, kid}`) : le hachage ne
 *   dépend jamais d'une valeur en clair, et l'effacement cryptographique ne rompt pas la chaîne.
 *
 * Même algorithme que le simulacre `@biovigil/testing` (M0-07) : un test le vérifie.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type { AuditAction, JsonValue, ModuleCode } from '@biovigil/contracts';

/** Canonicalisation JSON RFC 8785 (JCS). */
export function canonicalize(value: JsonValue | undefined): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('JCS : nombre non fini');
    return JSON.stringify(value);
  }
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalize(v)).join(',')}]`;
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(value[k])}`).join(',')}}`;
}

/** SHA-256 hexadécimal minuscule. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Champs d'un événement couverts par le hachage. */
export interface AuditHashMaterial {
  seq: bigint;
  at: string;
  actorType: 'user' | 'service' | 'system';
  actorId: string;
  onBehalfOfId: string | null;
  action: AuditAction;
  module: ModuleCode;
  entityType: string;
  entityId: string;
  before: JsonValue | null;
  after: JsonValue | null;
  changedPaths: string[];
  reason: string | null;
  approvedBy: string | null;
  correlationId: string;
  prevHash: string;
  /** Version de la forme canonique (défaut : 1, forme d'origine). */
  schemaVersion?: number;
  /** Métadonnées sans PII (forme 2 seulement). */
  metadata?: Record<string, JsonValue> | null;
}

/** Forme canonique (JCS) d'un événement, sans `prev_hash`. */
export function canonicalAuditEvent(e: AuditHashMaterial): string {
  const v2 = (e.schemaVersion ?? 1) >= 2;
  return canonicalize({
    ...(v2 ? { schemaVersion: 2, metadata: e.metadata ?? null } : {}),
    seq: e.seq.toString(),
    at: e.at,
    actorType: e.actorType,
    actorId: e.actorId,
    onBehalfOfId: e.onBehalfOfId,
    action: e.action,
    module: e.module,
    entityType: e.entityType,
    entityId: e.entityId,
    before: e.before,
    after: e.after,
    changedPaths: e.changedPaths,
    reason: e.reason,
    approvedBy: e.approvedBy,
    correlationId: e.correlationId,
  });
}

/** Hachage chaîné d'un événement. */
export function computeAuditHash(e: AuditHashMaterial): string {
  return sha256Hex(e.prevHash + canonicalAuditEvent(e));
}
