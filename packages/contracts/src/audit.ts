/**
 * Piste d'audit (M0 §7.1.4 ; implémentation `packages/audit`).
 *
 * Toute création, modification, suppression logique, signature, export ou soumission d'un
 * enregistrement réglementé passe par `audit.record(...)`, **dans la transaction** de l'écriture
 * métier (`CLAUDE.md` §2).
 *
 * Chaînage : `hash = SHA-256(prev_hash ‖ JCS({seq, at, actorType, actorId, onBehalfOfId, action,
 * module, entityType, entityId, before, after, changedPaths, reason, approvedBy, correlationId}))`,
 * JCS = RFC 8785, PII chiffrées avant le hachage, premier `prev_hash` = 64 zéros.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  actorKindSchema,
  entityRefSchema,
  isoInstantSchema,
  jsonValueSchema,
  moduleCodeSchema,
  uuidSchema,
  type Actor,
  type EntityRef,
  type IsoInstant,
  type JsonValue,
  type ModuleCode,
  type Page,
  type PageRequest,
  type RequestContext,
  type TxClient,
  type UUID,
} from './common.js';

/** Actions auditées. */
export const AUDIT_ACTIONS = [
  'create',
  'update',
  'soft_delete',
  'restore',
  'status_change',
  'sign',
  'signature_invalidated',
  'export',
  'submit',
  'view_pii',
  'grant',
  'revoke',
  'config_change',
  'dispose',
  'import',
  'link',
  'unlink',
  'legal_hold',
  'login',
  'reauth',
  'verify_second_person',
  /**
   * Vérification de la chaîne d'audit (M0 §12.1 ; contrats 0.3.0) : entité
   * `{module: 'm0', type: 'audit_chain', id: <identifiant de la vérification>}`, métadonnées
   * `{fromSeq, toSeq, ok, firstBrokenSeq?}`.
   */
  'verify_chain',
] as const;
/** Action auditée. */
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
/** Schéma d'une {@link AuditAction}. */
export const auditActionSchema = z.enum(AUDIT_ACTIONS);

/** Actions pour lesquelles un motif est obligatoire sur une entité réglementée. */
export const REASON_REQUIRED_ACTIONS: readonly AuditAction[] = [
  'update',
  'soft_delete',
  'restore',
  'dispose',
];

/**
 * Version courante de la forme canonique d'un événement d'audit : `2` couvre `metadata`
 * (colonne `audit_events.metadata`) ; `1` = forme d'origine (métadonnées sous `after.$metadata`).
 */
export const AUDIT_SCHEMA_VERSION = 2;

/** Entité d'audit d'une vérification de chaîne (action `verify_chain`). */
export const AUDIT_CHAIN_ENTITY_TYPE = 'audit_chain';

/** Valeur de premier `prev_hash` de la chaîne d'audit (64 zéros). */
export const AUDIT_GENESIS_HASH = '0'.repeat(64);

/** Entrée de `AuditService.record`. */
export interface AuditRecordInput {
  action: AuditAction;
  entity: EntityRef;
  /** État complet ou partiel ; PII chiffrées automatiquement selon `EntityTypeDef.piiPaths`. */
  before?: JsonValue | null;
  after?: JsonValue | null;
  /** OBLIGATOIRE si l'entité est réglementée et l'action ∈ {update, soft_delete, restore, dispose}. */
  reason?: string;
  approvedBy?: UUID;
  /** Métadonnées sans PII (validées). */
  metadata?: Record<string, JsonValue>;
}

/** Référence vers un événement d'audit écrit. */
export interface AuditEventRef {
  id: UUID;
  seq: bigint;
  hash: string;
  at: IsoInstant;
}

/** Filtre de consultation de la piste d'audit. */
export interface AuditQuery {
  entity?: EntityRef;
  module?: ModuleCode;
  actorId?: UUID;
  actions?: AuditAction[];
  from?: IsoInstant;
  to?: IsoInstant;
}

/** Schéma d'un {@link AuditQuery}. */
export const auditQuerySchema = z
  .object({
    entity: entityRefSchema.optional(),
    module: moduleCodeSchema.optional(),
    actorId: uuidSchema.optional(),
    actions: z.array(auditActionSchema).optional(),
    from: isoInstantSchema.optional(),
    to: isoInstantSchema.optional(),
  })
  .strict();

/** Valeur affichée à la place d'une PII masquée. */
export const MASKED_VALUE = '«masqué»' as const;

/** Vue d'un événement d'audit (PII masquées). */
export interface AuditEventView {
  id: UUID;
  /** Numéro de séquence (bigint sérialisé). */
  seq: string;
  at: IsoInstant;
  actor: { id: UUID; displayName: string; kind: Actor['kind'] };
  action: AuditAction;
  entity: EntityRef;
  changes: {
    path: string;
    before: JsonValue | typeof MASKED_VALUE;
    after: JsonValue | typeof MASKED_VALUE;
  }[];
  reason?: string;
  approvedBy?: UUID;
  /** Métadonnées sans PII (colonne `audit_events.metadata`, contrats 0.3.0). */
  metadata?: Record<string, JsonValue>;
  hash: string;
  prevHash: string;
}

const seqSchema = z.string().regex(/^\d+$/, 'numéro de séquence attendu');

/** Schéma d'une {@link AuditEventView}. */
export const auditEventViewSchema = z
  .object({
    id: uuidSchema,
    seq: seqSchema,
    at: isoInstantSchema,
    actor: z.object({ id: uuidSchema, displayName: z.string(), kind: actorKindSchema }).strict(),
    action: auditActionSchema,
    entity: entityRefSchema,
    changes: z.array(
      z
        .object({
          path: z.string(),
          before: z.union([z.literal(MASKED_VALUE), jsonValueSchema]),
          after: z.union([z.literal(MASKED_VALUE), jsonValueSchema]),
        })
        .strict(),
    ),
    reason: z.string().optional(),
    approvedBy: uuidSchema.optional(),
    metadata: z.record(z.string(), jsonValueSchema).optional(),
    hash: z.string().regex(/^[0-9a-f]{64}$/),
    prevHash: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();

/** Résultat d'une vérification de la chaîne d'audit. */
export interface ChainVerificationResult {
  ok: boolean;
  checkedFrom: string;
  checkedTo: string;
  firstBrokenSeq?: string;
  anchorsMatched: number;
}

/** Schéma d'un {@link ChainVerificationResult}. */
export const chainVerificationResultSchema = z
  .object({
    ok: z.boolean(),
    checkedFrom: seqSchema,
    checkedTo: seqSchema,
    firstBrokenSeq: seqSchema.optional(),
    anchorsMatched: z.number().int().nonnegative(),
  })
  .strict();

/** Format d'export de la piste d'audit pour une inspection. */
export const AUDIT_EXPORT_FORMATS = ['pdf', 'csv', 'jsonl'] as const;
/** Format d'export de la piste d'audit. */
export type AuditExportFormat = (typeof AUDIT_EXPORT_FORMATS)[number];

/** Service de piste d'audit. */
export interface AuditService {
  /** Doit être appelé DANS la transaction de l'écriture métier (`ctx.tx` obligatoire) ; sinon erreur. */
  record(ctx: RequestContext & { tx: TxClient }, input: AuditRecordInput): Promise<AuditEventRef>;
  query(ctx: RequestContext, filter: AuditQuery, page: PageRequest): Promise<Page<AuditEventView>>;
  /** Reconstitution de l'historique d'une entité (REQ-M0-021). */
  history(ctx: RequestContext, entity: EntityRef): Promise<AuditEventView[]>;
  verifyChain(range?: { fromSeq?: bigint; toSeq?: bigint }): Promise<ChainVerificationResult>;
  exportForInspection(
    ctx: RequestContext,
    filter: AuditQuery,
    format: AuditExportFormat,
  ): Promise<{ exportId: UUID }>;
}
