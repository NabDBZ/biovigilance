/**
 * Services de plateforme dont dépend M4 (interfaces des contrats seulement) et outils communs :
 * identifiants UUID v7, erreurs typées (`M4_ERROR_REASONS`), contexte d'écriture (permission +
 * transaction), audit, publication `supply.*` par l'outbox, signature d'un instantané.
 *
 * En test : simulacres de `@biovigil/testing`. En production : services de M0 injectés par la
 * coquille `apps/api` (`apps/api/src/modules/m4.ts`).
 *
 * @packageDocumentation
 */
import { createHash, randomBytes } from 'node:crypto';
import {
  BiovigilError,
  type AuditRecordInput,
  type AuditService,
  type AuthzResource,
  type AuthzService,
  type Clock,
  type DeadlineService,
  type EntityRef,
  type EsignProof,
  type EsignService,
  type ObjectStore,
  type EventBus,
  type EventDef,
  type JsonValue,
  type PiiCrypto,
  type RequestContext,
  type SignatureMeaning,
  type SignatureView,
  type TaskService,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { M4_ERROR_REASONS, m4ErrorI18nKey, type M4ErrorReason } from '@biovigil/contracts/m4';
import type { M4Flags } from './flags.js';
import type { M4SubmissionPort } from './submissions.js';

/** Exécution d'une unité de travail transactionnelle (Prisma `$transaction` en production). */
export interface M4TransactionRunner {
  run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T>;
  /** Crochet d'annulation (les dépôts en mémoire s'y restaurent). */
  onRollback?(tx: TxClient, fn: () => void): void;
}

/** Options de M4 (paramètres d'installation ; jamais de secret). */
export interface M4Options {
  /**
   * Licence RSD d'installation par défaut (`RegulatoryAuthorization`, `rsd_dealer_licence`) :
   * rattachement d'un incident créé depuis une alerte de M1 (INT-05), qui n'en porte pas.
   */
  defaultFacilityLicenceId: UUID;
}

/** Dépendances de plateforme de M4. */
export interface M4Platform {
  clock: Clock;
  transactions: M4TransactionRunner;
  audit: AuditService;
  /** Vue « m4 » du bus (M4 ne publie que sous `supply.*`). */
  events: EventBus;
  authz: AuthzService;
  pii: PiiCrypto;
  esign: EsignService;
  /** Vue « m4 » du service d'échéances (M4 ne planifie et ne marque que ses règles, INT-03). */
  deadlines: DeadlineService;
  tasks: TaskService;
  flags: M4Flags;
  /** Soumissions à M6 (`POST /api/v1/m6/submissions`, INT-02). */
  submissions: M4SubmissionPort;
  options: M4Options;
  /**
   * Désignations réglementaires actives d'une personne (`PersonRegulatoryRole` de M0, lues par
   * son API) : `rp`, `qp`, `aqp`… Absent : aucune désignation (refus prudent).
   */
  persons?: { activeRegulatoryRoles(personId: UUID, at: string): Promise<string[]> };
  /**
   * Stockage objet de M0 (WORM) : lignes d'import en attente et fichiers sources (lot M4-28).
   * Absent : lignes gardées en mémoire du processus jusqu'à l'acceptation (bancs d'essai).
   */
  storage?: ObjectStore;
  /**
   * Substance désignée et teneur d'une présentation (référentiel de M0 : `units_per_pack`,
   * `substance_amount_per_unit_mg`), lue par son API. Absent : aucune conversion en mg.
   */
  products?: {
    designatedSubstanceOf(
      productPresentationId: UUID,
    ): Promise<{ substanceId: UUID; mgPerUnit: string } | undefined>;
  };
}

/** UUID v7 (horodatage ms + aléa), généré côté application (QO-69). */
export function newId(clock: Clock): UUID {
  const ms = BigInt(clock.now().getTime());
  const b = randomBytes(16);
  for (let i = 0; i < 6; i++) b[i] = Number((ms >> BigInt(8 * (5 - i))) & 0xffn);
  b.writeUInt8((b.readUInt8(6) & 0x0f) | 0x70, 6);
  b.writeUInt8((b.readUInt8(8) & 0x3f) | 0x80, 8);
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` as UUID;
}

/** Instant courant ISO (UTC). */
export function nowIso(clock: Clock): string {
  return clock.now().toISOString();
}

/** Instant ISO normalisé (UTC, millisecondes). */
export function iso(at: string): string {
  return new Date(at).toISOString();
}

/** Date locale (America/Toronto) d'un instant : `AAAA-MM-JJ`. */
export function torontoDate(at: string | Date): string {
  const d = typeof at === 'string' ? new Date(at) : at;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/** Année (America/Toronto) d'un instant. */
export function torontoYear(at: string | Date): number {
  return Number(torontoDate(at).slice(0, 4));
}

/** Référence d'entité de M4. */
export function m4Ref(type: string, id: UUID): EntityRef {
  return { module: 'm4', type, id };
}

/** Lève une erreur typée de M4 : code normalisé du motif, clé i18n, détails sans PII. */
export function m4Fail(reason: M4ErrorReason, details: Record<string, JsonValue> = {}): never {
  throw new BiovigilError(M4_ERROR_REASONS[reason], m4ErrorI18nKey(reason), {
    reason,
    ...details,
  });
}

/**
 * Valide une entrée par son schéma Zod ; en cas d'échec, lève `VALIDATION` avec les seuls
 * chemins et codes (jamais la valeur refusée, qui peut être une PII).
 */
export function parseM4Input<T>(
  schema: {
    safeParse(
      v: unknown,
    ):
      | { success: true; data: T }
      | { success: false; error: { issues: { path: (string | number)[]; code: string }[] } };
  },
  value: unknown,
): T {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  throw new BiovigilError('VALIDATION', 'm4.errors.invalid_input', {
    issues: r.error.issues.map((i) => `${i.path.join('.')}:${i.code}`),
  });
}

/** Contexte d'écriture : vérifie la permission puis exécute dans une transaction. */
export async function write<T>(
  p: M4Platform,
  ctx: RequestContext,
  permission: string | null,
  resource: AuthzResource | undefined,
  fn: (tctx: TxRequestContext) => Promise<T>,
): Promise<T> {
  if (permission) await p.authz.assert(ctx, permission, resource);
  return p.transactions.run(ctx, fn);
}

/** Audit d'une écriture (dans la transaction). */
export function audit(p: M4Platform, tctx: TxRequestContext, input: AuditRecordInput) {
  return p.audit.record(tctx, input);
}

/** Publication d'un événement `supply.*` par l'outbox (dans la transaction). */
export function publish<T>(p: M4Platform, tctx: TxRequestContext, def: EventDef<T>, payload: T) {
  return p.events.publish(tctx, def, payload);
}

/** JSON canonique (clés triées). */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/** SHA-256 hexadécimal. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Prépare le défi de signature d'un instantané d'entité M4 (calculé côté serveur ; `@biovigil/esign`).
 */
export function signatureChallenge(
  p: M4Platform,
  ctx: RequestContext,
  entity: EntityRef,
  snapshot: JsonValue,
  meaning: SignatureMeaning,
) {
  return p.esign.createChallenge(ctx, {
    target: { kind: 'entity_snapshot', entity, snapshot },
    meaning,
  });
}

/** Hachage signé d'un instantané d'entité (même canonicalisation que `@biovigil/esign`). */
export function signedTargetHash(entity: EntityRef, snapshot: JsonValue): string {
  return sha256Hex(canonicalJson({ entity: { ...entity }, snapshot }));
}

/**
 * Consomme une preuve de signature (jeton OIDC frais, MFA) et vérifie sa signification et, si la
 * cible est donnée, que la signature porte sur l'instantané **actuel** calculé côté serveur.
 */
export async function consumeSignature(
  p: M4Platform,
  tctx: TxRequestContext,
  proof: EsignProof,
  meaning: SignatureMeaning,
  target?: { entity: EntityRef; snapshot: JsonValue },
  reason?: string,
): Promise<SignatureView> {
  const signature = await p.esign.sign(tctx, {
    challengeId: proof.challengeId,
    idToken: proof.idToken,
    ...(reason ? { reason } : {}),
  });
  if (signature.meaning !== meaning) {
    m4Fail('M4_SIGNATURE_MISMATCH', { expected: meaning, got: signature.meaning });
  }
  if (target && signature.signedHash !== signedTargetHash(target.entity, target.snapshot)) {
    m4Fail('M4_SIGNATURE_MISMATCH', { target: target.entity.type });
  }
  return signature;
}
