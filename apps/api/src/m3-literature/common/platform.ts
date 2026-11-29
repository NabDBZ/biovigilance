/**
 * Services de plateforme dont dépend M3 (interfaces des contrats seulement) et outils communs :
 * identifiants UUID v7, erreurs typées (`m3.errors.*`), contexte d'écriture (permission +
 * transaction), audit, publication `literature.*` par l'outbox, dates HE.
 *
 * En test : simulacres de `@biovigil/testing`. En production : services de M0 injectés par la
 * coquille (`CORE_SERVICE_TOKENS`) ; voir `M3LiteratureModule.forRoot`.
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
  type BiovigilErrorCode,
  type Clock,
  type DeadlineService,
  type EntityRef,
  type EsignService,
  type EventBus,
  type EventDef,
  type IsoDate,
  type IsoInstant,
  type JsonValue,
  type ObjectStore,
  type PiiCrypto,
  type RequestContext,
  type SearchRecordService,
  type SettingsService,
  type TaskService,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { torontoDateOf } from '@biovigil/contracts/m3';
import type { M3M1Port } from '../adapters/m1/m1.port.js';
import type { PubmedConnector } from '../connectors/pubmed/connector.js';
import type { M3Watermarker } from '../copies/watermark.js';

/** Exécution d'une unité de travail transactionnelle (Prisma `$transaction` en production). */
export interface M3TransactionRunner {
  run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T>;
  /** Crochet d'annulation (les dépôts en mémoire s'y restaurent). */
  onRollback?(tx: TxClient, fn: () => void): void;
}

/**
 * Publication d'un document généré par M3 (`TPL-M3-*`) dans le dépôt documentaire de M0 : renvoie
 * la version créée. Le rendu PDF/A et les signatures suivent le cycle de vie de M0.
 */
export interface M3DocumentPort {
  publish(
    ctx: TxRequestContext,
    input: {
      template: string;
      title: string;
      language: 'fr' | 'en';
      /** Contenu fusionné (sans PII). */
      content: Record<string, JsonValue>;
      entity: EntityRef;
    },
  ): Promise<{ documentId: UUID; versionId: UUID }>;
}

/** Recherche du produit concerné par un signal M2 (pour `safety.signal.validated`). */
export interface M3SignalLookup {
  substanceOf(signalId: UUID): Promise<UUID | undefined>;
}

/** Dépendances de plateforme de M3. */
export interface M3Platform {
  clock: Clock;
  transactions: M3TransactionRunner;
  audit: AuditService;
  /** Vue « m3 » du bus (M3 ne publie que sous `literature.*`). */
  events: EventBus;
  authz: AuthzService;
  esign: EsignService;
  tasks: TaskService;
  deadlines: DeadlineService;
  /** Trace des recherches (DC-M3-03). */
  searchRecords: SearchRecordService;
  storage: ObjectStore;
  pii: Pick<PiiCrypto, 'encrypt' | 'decrypt' | 'mask'>;
  settings: Pick<SettingsService, 'flag' | 'value'>;
  /** API de M1 (DC-M3-01, DC-M3-02). */
  m1: M3M1Port;
  /** Connecteur PubMed (désactivé par défaut : aucune clé, aucun appel réseau). */
  pubmed: PubmedConnector;
  documents: M3DocumentPort;
  signals?: M3SignalLookup;
  /** Filigrane des textes intégraux (absent : refus d'afficher, valeur prudente). */
  watermarker?: M3Watermarker;
  /** Nom affiché d'un utilisateur (filigrane) ; absent : identifiant. */
  userName?: (id: UUID) => Promise<string | undefined>;
}

/** UUID v7 (horodatage ms + aléa), généré côté application. */
export function newId(clock: Clock): UUID {
  const ms = BigInt(clock.now().getTime());
  const b = randomBytes(16);
  for (let i = 0; i < 6; i++) b[i] = Number((ms >> BigInt(8 * (5 - i))) & 0xffn);
  b.writeUInt8((b.readUInt8(6) & 0x0f) | 0x70, 6);
  b.writeUInt8((b.readUInt8(8) & 0x3f) | 0x80, 8);
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` as UUID;
}

/** Référence d'entité de M3. */
export function m3Ref(type: string, id: UUID): EntityRef {
  return { module: 'm3', type, id };
}

/** Lève une erreur typée de M3 (clé i18n `m3.errors.<key>`, détails sans PII). */
export function m3Fail(
  code: BiovigilErrorCode,
  key: string,
  details: Record<string, JsonValue> = {},
): never {
  throw new BiovigilError(code, `m3.errors.${key}`, details);
}

/** Valide une entrée par son schéma Zod ; échec : `VALIDATION` avec chemins et codes seulement. */
export function parseM3Input<T>(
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
  const issues = r.error.issues.map((i) => `${i.path.join('.')}:${i.code}`);
  throw new BiovigilError('VALIDATION', 'm3.errors.invalid_input', { issues });
}

/** Contexte d'écriture : vérifie la permission puis exécute dans une transaction. */
export async function write<T>(
  p: M3Platform,
  ctx: RequestContext,
  permission: string | null,
  resource: AuthzResource | undefined,
  fn: (tctx: TxRequestContext) => Promise<T>,
): Promise<T> {
  if (permission) await p.authz.assert(ctx, permission, resource);
  return p.transactions.run(ctx, fn);
}

/** Audit d'une écriture (dans la transaction). */
export function audit(p: M3Platform, tctx: TxRequestContext, input: AuditRecordInput) {
  return p.audit.record(tctx, input);
}

/** Publication d'un événement `literature.*` par l'outbox (dans la transaction). */
export function publish<T>(p: M3Platform, tctx: TxRequestContext, def: EventDef<T>, payload: T) {
  return p.events.publish(tctx, def, payload);
}

/** SHA-256 hexadécimal. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Instant courant ISO. */
export const nowIso = (p: { clock: Clock }): IsoInstant =>
  p.clock.now().toISOString() as IsoInstant;

/** Date civile HE courante. */
export const todayHe = (p: { clock: Clock }): IsoDate => torontoDateOf(nowIso(p));

/** Instant `HH:MM` heure de l'Est d'une date civile (gère l'heure d'été). */
export function torontoInstant(date: IsoDate, hh: number, mm = 0): IsoInstant {
  // Essais −4 h puis −5 h : retient l'instant dont la date et l'heure HE correspondent.
  for (const offset of [4, 5]) {
    const t = Date.parse(`${date}T00:00:00Z`) + (hh + offset) * 3_600_000 + mm * 60_000;
    const iso = new Date(t).toISOString() as IsoInstant;
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(t));
    if (torontoDateOf(iso) === date && Number(parts) === hh) return iso;
  }
  return new Date(
    Date.parse(`${date}T00:00:00Z`) + (hh + 5) * 3_600_000,
  ).toISOString() as IsoInstant;
}

/** JSON sûr (dates → chaînes) pour l'audit. */
export function json(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

/** Objet JSON sûr (contenu fusionné d'un document). */
export function jsonObject(value: object): Record<string, JsonValue> {
  return JSON.parse(JSON.stringify(value)) as Record<string, JsonValue>;
}
