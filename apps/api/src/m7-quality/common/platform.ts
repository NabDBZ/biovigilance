/**
 * Services de plateforme dont dépend M7 (interfaces des contrats seulement) et outils communs :
 * identifiants UUID v7, erreurs typées, écriture (permission + transaction), audit et
 * publication des événements M7 par l'outbox.
 *
 * En test : simulacres de `@biovigil/testing`. En production : services de M0 injectés par la
 * coquille (`CORE_SERVICE_TOKENS`), voir `apps/api/src/modules/m7.ts`.
 *
 * @packageDocumentation
 */
import { randomBytes } from 'node:crypto';
import {
  BiovigilError,
  type AuditRecordInput,
  type AuditService,
  type AuthzService,
  type Clock,
  type DeadlineService,
  type EntityRef,
  type EsignService,
  type EventBus,
  type EventDef,
  type PiiCrypto,
  type JsonValue,
  type RequestContext,
  type SettingsService,
  type TxClient,
  type TxRequestContext,
  type UUID,
  type VersionView,
} from '@biovigil/contracts';

/** Exécution d'une unité de travail transactionnelle (Prisma `$transaction` en production). */
export interface M7TransactionRunner {
  run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T>;
  onRollback?(tx: TxClient, fn: () => void): void;
}

/** Lecture des versions de documents de M0 (API publique du dépôt documentaire). */
export interface M7DocumentPort {
  getVersion(ctx: RequestContext, versionId: UUID): Promise<VersionView | undefined>;
}

/**
 * Annuaire des utilisateurs actifs par rôle (attributions de formation). Production : rôles
 * attribués et en vigueur de M0 (`user_role_assignment`) ; demande de contrat
 * `2026-11-29-m7-annuaire-roles` pour un service de M0.
 */
export interface M7Directory {
  usersWithRole(role: string): Promise<UUID[]>;
}

/**
 * Sessions d'inspection tenues par M0 (`POST /api/v1/m0/inspection-sessions`, INT-08) : M0 tient
 * la session, la garde de périmètre, le masquage et le journal des consultations.
 */
export interface M7InspectionSessionPort {
  open(
    ctx: RequestContext,
    input: { authority: string; inspectorUserIds: UUID[]; startsAt: string; endsAt: string },
  ): Promise<{ id: UUID }>;
  close(ctx: RequestContext, sessionId: UUID): Promise<void>;
  /** Élément remis à l'inspecteur (journal de M0). */
  addItem(ctx: RequestContext, sessionId: UUID, documentVersionId: UUID): Promise<void>;
}

/** Services de plateforme de M7. */
export interface M7Platform {
  clock: Clock;
  transactions: M7TransactionRunner;
  audit: AuditService;
  events: EventBus;
  authz: AuthzService;
  esign: EsignService;
  settings: Pick<SettingsService, 'flag'>;
  documents: M7DocumentPort;
  /** Moteur d'échéances de M0 (`@biovigil/deadlines`) : M7 planifie et marque `met` ses règles. */
  deadlines: Pick<DeadlineService, 'schedule' | 'markMet' | 'listForEntity' | 'query'>;
  directory: M7Directory;
  /** Chiffrement des champs PII (registre Loi 25, inspecteurs). */
  pii: Pick<PiiCrypto, 'encrypt' | 'decrypt'>;
  inspectionSessions: M7InspectionSessionPort;
}

/** Codes d'erreur métier de M7 (clé i18n `m7.errors.<reason>`). */
export const M7_ERROR_CODES = {
  not_found: 'NOT_FOUND',
  release_exists: 'CONFLICT',
  release_not_candidate: 'CONFLICT',
  vsr_version_not_signed: 'INVALID_STATE',
  vsr_signature_mismatch: 'INVALID_STATE',
  matrix_missing: 'INVALID_STATE',
  connector_oq_missing: 'INVALID_STATE',
  connector_oq_failed: 'INVALID_STATE',
  connector_self_approval: 'INVALID_STATE',
  spec_malformed: 'VALIDATION',
  unknown_requirement: 'VALIDATION',
  requirement_disappeared: 'INVALID_STATE',
  invalid_input: 'VALIDATION',
  invalid_transition: 'INVALID_STATE',
  forbidden: 'FORBIDDEN',
  esign_required: 'VALIDATION',
  reason_required: 'VALIDATION',
  self_approval: 'INVALID_STATE',
  planned_deviation_not_approved: 'INVALID_STATE',
  root_cause_required: 'INVALID_STATE',
  capa_open: 'INVALID_STATE',
  effectiveness_not_verified: 'INVALID_STATE',
  sop_version_not_signed: 'INVALID_STATE',
  training_required: 'FORBIDDEN',
  auditor_not_independent: 'INVALID_STATE',
  art17_efvp_required: 'INVALID_STATE',
  efvp_not_approved: 'INVALID_STATE',
  notices_required: 'INVALID_STATE',
  register_incomplete: 'INVALID_STATE',
  retro_not_verified: 'INVALID_STATE',
  second_person_required: 'INVALID_STATE',
  activation_active: 'CONFLICT',
  activation_closed: 'INVALID_STATE',
  session_delegation_failed: 'INVALID_STATE',
  pii_in_free_text: 'VALIDATION',
  key_designation_missing: 'INVALID_STATE',
  signature_target_mismatch: 'HASH_MISMATCH',
} as const;

/** Raison d'une erreur M7. */
export type M7ErrorReason = keyof typeof M7_ERROR_CODES;

/** Lève une erreur M7 typée (aucune PII dans les détails). */
export function m7Fail(reason: M7ErrorReason, details: Record<string, JsonValue> = {}): never {
  throw new BiovigilError(M7_ERROR_CODES[reason], `m7.errors.${reason}`, { reason, ...details });
}

/** Identifiant UUID v7 (horloge injectée). */
export function newId(clock: Clock): UUID {
  const ms = BigInt(clock.now().getTime());
  const b = randomBytes(16);
  for (let i = 0; i < 6; i++) b[i] = Number((ms >> BigInt(8 * (5 - i))) & 0xffn);
  b.writeUInt8((b.readUInt8(6) & 0x0f) | 0x70, 6);
  b.writeUInt8((b.readUInt8(8) & 0x3f) | 0x80, 8);
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` as UUID;
}

/** Référence d'une entité M7. */
export function m7Ref(type: string, id: string): EntityRef {
  return { module: 'm7', type, id: id as UUID };
}

/** Valide une entrée avec un schéma Zod (erreur `VALIDATION` sans valeur saisie). */
export function parseM7Input<T>(
  schema: {
    safeParse(
      v: unknown,
    ):
      | { success: true; data: T }
      | { success: false; error: { issues: { path: PropertyKey[]; code: string }[] } };
  },
  value: unknown,
): T {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  throw new BiovigilError('VALIDATION', 'm7.errors.invalid_input', {
    issues: r.error.issues.map((i) => `${i.path.join('.')}:${i.code}`),
  });
}

/** Contrôle la permission puis exécute dans une transaction. */
export async function write<T>(
  p: M7Platform,
  ctx: RequestContext,
  permission: string | null,
  fn: (tctx: TxRequestContext) => Promise<T>,
): Promise<T> {
  if (permission) await p.authz.assert(ctx, permission);
  return p.transactions.run(ctx, fn);
}

/** Inscrit une entrée de piste d'audit. */
export function audit(p: M7Platform, tctx: TxRequestContext, input: AuditRecordInput) {
  return p.audit.record(tctx, input);
}

/** Publie un événement M7 (outbox, même transaction). */
export function publish<T>(p: M7Platform, tctx: TxRequestContext, def: EventDef<T>, payload: T) {
  return p.events.publish(tctx, def, payload);
}

/** Horodatage ISO 8601 UTC. */
export const iso = (d: Date): string => d.toISOString();
