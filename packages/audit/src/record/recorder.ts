/**
 * Écriture chaînée de la piste d'audit (M0-17 ; M0 §5.1, §7.1.4 ; REQ-M0-017 à REQ-M0-022,
 * REQ-M0-060).
 *
 * `record(ctx, input)` s'exécute **dans la transaction de l'écriture métier** (`ctx.tx`, client
 * de transaction Prisma) : si la transaction est annulée, l'événement l'est aussi, et une
 * écriture métier validée a toujours sa trace.
 *
 * Étapes :
 * 1. validation : action connue, type d'entité déclaré, motif obligatoire (entité réglementée et
 *    action ∈ `REASON_REQUIRED_ACTIONS`), JSON valide, métadonnées sans champ PII ;
 * 2. `changed_paths` calculés sur les états en clair (chemins seulement, aucune valeur) ;
 * 3. PII de `before`/`after` chiffrées en enveloppe `{$enc, kid}` (clé de données de l'entité)
 *    **avant** le hachage, hors du verrou ;
 * 4. `pg_advisory_xact_lock(AUDIT_CHAIN_LOCK_KEY)` : sérialise la chaîne jusqu'au commit ;
 * 5. lecture du dernier `(seq, hash)` et de l'horloge du serveur de base (`clock_timestamp()` à la
 *    milliseconde) ; `seq = dernier + 1` (pas de trou après une annulation, contrairement à une
 *    séquence), `prev_hash = dernier hash` (64 zéros pour le premier) ;
 * 6. hachage JCS + SHA-256 puis INSERT ; le déclencheur `audit_events_chain_guard` revérifie le
 *    chaînage sous le même verrou.
 *
 * Les métadonnées (sans PII) n'ont pas de colonne propre dans `audit_events` (M0 §5.2) : elles
 * sont rangées sous la clé réservée `$metadata` de `after`, donc couvertes par le hachage
 * (demande de contrat `2026-11-28-m0-audit-metadata`).
 *
 * @packageDocumentation
 */
import {
  AUDIT_ACTIONS,
  AUDIT_GENESIS_HASH,
  BiovigilError,
  REASON_REQUIRED_ACTIONS,
  entityRefSchema,
  isForbiddenPayloadField,
  isJsonValue,
  type AuditEventRef,
  type AuditRecordInput,
  type EntityRef,
  type JsonValue,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import { AUDIT_CHAIN_LOCK_KEY } from '@biovigil/db';
import {
  changedPaths as diffPaths,
  isSqlClient,
  uuidv7,
  type PiiJsonSealer,
  type SqlClient,
} from '@biovigil/security';
import { computeAuditHash, type AuditHashMaterial } from './canonical.js';
import { withAuditInternalTypes, type EntityTypeResolver } from './entity-types.js';

/** Clé réservée de `after` qui porte les métadonnées de l'événement. */
export const AUDIT_METADATA_KEY = '$metadata';

/** Longueur maximale d'un motif (`reasonSchema`). */
export const MAX_REASON_LENGTH = 2000;

/** Dépendances de l'écriture. */
export interface AuditRecorderDeps {
  entityTypes: EntityTypeResolver;
  /** Chiffrement des PII en enveloppe (`EnvelopePiiJsonSealer` de `@biovigil/security`). */
  sealer: PiiJsonSealer;
}

function forbiddenKeys(value: JsonValue, path = '$'): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => forbiddenKeys(v, `${path}[${i}]`));
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => [
      ...(isForbiddenPayloadField(k) ? [`${path}.${k}`] : []),
      ...forbiddenKeys(v, `${path}.${k}`),
    ]);
  }
  return [];
}

interface HeadRow {
  seq: string | null;
  hash: string | null;
  at: string;
}

/** Écriture des événements d'audit dans `audit_events`. */
export class AuditRecorder {
  private readonly entityTypes: EntityTypeResolver;

  constructor(private readonly deps: AuditRecorderDeps) {
    this.entityTypes = withAuditInternalTypes(deps.entityTypes);
  }

  /** Enregistre un événement dans la transaction `ctx.tx` (obligatoire). */
  async record(
    ctx: RequestContext & { tx: TxClient },
    input: AuditRecordInput,
  ): Promise<AuditEventRef> {
    const tx: unknown = ctx?.tx;
    // Un client Prisma racine (qui expose `$transaction`) n'est pas une transaction.
    if (!isSqlClient(tx) || typeof (tx as { $transaction?: unknown }).$transaction === 'function') {
      throw new BiovigilError('INVALID_STATE', 'errors.audit.transaction_required');
    }
    const db: SqlClient = tx;
    if (!(AUDIT_ACTIONS as readonly string[]).includes(input.action)) {
      throw new BiovigilError('VALIDATION', 'errors.audit.unknown_action');
    }
    const parsed = entityRefSchema.safeParse(input.entity);
    if (!parsed.success) throw new BiovigilError('VALIDATION', 'errors.audit.bad_entity');
    const entity = parsed.data as EntityRef;
    const def = this.entityTypes.resolve(entity);

    const reason = input.reason?.trim() ? input.reason.trim() : null;
    if (def.regulated && REASON_REQUIRED_ACTIONS.includes(input.action) && !reason) {
      throw new BiovigilError('REASON_REQUIRED', 'errors.audit.reason_required', {
        action: input.action,
        entityType: entity.type,
      });
    }
    if (reason && reason.length > MAX_REASON_LENGTH) {
      throw new BiovigilError('VALIDATION', 'errors.audit.reason_too_long');
    }
    for (const v of [input.before, input.after]) {
      if (v !== undefined && v !== null && !isJsonValue(v)) {
        throw new BiovigilError('VALIDATION', 'errors.audit.not_json');
      }
    }
    const afterIsObject =
      input.after !== null &&
      input.after !== undefined &&
      typeof input.after === 'object' &&
      !Array.isArray(input.after);
    if (afterIsObject && AUDIT_METADATA_KEY in (input.after as object)) {
      throw new BiovigilError('VALIDATION', 'errors.audit.reserved_key', {
        key: AUDIT_METADATA_KEY,
      });
    }
    let metadata: Record<string, JsonValue> | null = null;
    if (input.metadata !== undefined) {
      if (!isJsonValue(input.metadata) || Array.isArray(input.metadata)) {
        throw new BiovigilError('VALIDATION', 'errors.audit.not_json');
      }
      const bad = forbiddenKeys(input.metadata);
      if (bad.length > 0) {
        // Seuls les chemins sont renvoyés, jamais les valeurs.
        throw new BiovigilError('VALIDATION', 'errors.audit.metadata_pii', { paths: bad });
      }
      if (input.after !== undefined && input.after !== null && !afterIsObject) {
        throw new BiovigilError('VALIDATION', 'errors.audit.metadata_requires_object');
      }
      metadata = input.metadata;
    }

    // Chemins modifiés sur les états en clair ; aucune valeur n'est conservée ici.
    const changed = diffPaths(input.before ?? null, input.after ?? null);
    // PII chiffrées avant le hachage, hors du verrou (le chiffrement peut créer la clé de données).
    const before = await this.deps.sealer.seal(entity, input.before, def.piiPaths, db);
    let after = await this.deps.sealer.seal(entity, input.after, def.piiPaths, db);
    if (metadata) {
      after = {
        ...((after as Record<string, JsonValue> | null) ?? {}),
        [AUDIT_METADATA_KEY]: metadata,
      };
    }

    await db.$executeRawUnsafe('SELECT pg_advisory_xact_lock($1::bigint)', AUDIT_CHAIN_LOCK_KEY);
    const rows = await db.$queryRawUnsafe<HeadRow[]>(
      `SELECT e.seq::text AS seq, e.hash::text AS hash,
              to_char(date_trunc('milliseconds', clock_timestamp()) AT TIME ZONE 'UTC',
                      'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at
         FROM (SELECT 1) AS one
         LEFT JOIN LATERAL (SELECT seq, hash FROM audit_events ORDER BY seq DESC LIMIT 1) AS e ON true`,
    );
    const head = rows[0];
    if (!head) throw new Error('lecture de la tête de chaîne impossible');

    const material: AuditHashMaterial = {
      seq: (head.seq === null ? 0n : BigInt(head.seq)) + 1n,
      at: head.at,
      actorType: ctx.actor.kind,
      actorId: ctx.actor.id,
      onBehalfOfId: ctx.actor.onBehalfOf ?? null,
      action: input.action,
      module: entity.module,
      entityType: entity.type,
      entityId: entity.id,
      before,
      after,
      changedPaths: changed,
      reason,
      approvedBy: input.approvedBy ?? null,
      correlationId: ctx.correlationId,
      prevHash: head.hash ?? AUDIT_GENESIS_HASH,
    };
    const hash = computeAuditHash(material);
    const id: UUID = uuidv7();
    await db.$executeRawUnsafe(
      `INSERT INTO audit_events
         (id, seq, at, actor_type, actor_id, on_behalf_of_id, action, module, entity_type, entity_id,
          before, after, changed_paths, reason, approved_by, correlation_id, session_id,
          prev_hash, hash, schema_version)
       VALUES ($1::uuid, $2::bigint, $3::timestamptz, $4::"ActorType", $5::uuid, $6::uuid, $7,
               $8::"ModuleCode", $9, $10::uuid, $11::jsonb, $12::jsonb,
               ARRAY(SELECT jsonb_array_elements_text($13::jsonb)), $14, $15::uuid, $16, $17,
               $18, $19, 1)`,
      id,
      material.seq.toString(),
      material.at,
      material.actorType,
      material.actorId,
      material.onBehalfOfId,
      material.action,
      material.module,
      material.entityType,
      material.entityId,
      before === null ? null : JSON.stringify(before),
      after === null ? null : JSON.stringify(after),
      JSON.stringify(changed),
      reason,
      material.approvedBy,
      material.correlationId,
      ctx.actor.sessionId ?? null,
      material.prevHash,
      hash,
    );
    return { id, seq: material.seq, hash, at: material.at };
  }
}
