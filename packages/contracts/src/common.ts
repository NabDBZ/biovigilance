/**
 * Types communs de BioVigil (M0 §7.1.1).
 *
 * Chaque type est accompagné de son schéma Zod (suffixe `Schema`) pour valider les entrées et
 * les sorties REST et les charges utiles des événements. Aucun schéma ne doit transporter de PII
 * hors des champs explicitement marqués comme tels dans le modèle de données.
 *
 * @packageDocumentation
 */
import { z } from 'zod';

/** Identifiant UUID (v7 recommandé, `CLAUDE.md` §3), typé nominalement. */
export type UUID = string & { readonly __brand: 'UUID' };

/**
 * Schéma d'un {@link UUID}. Accepte toute version d'UUID au format canonique ; le type de sortie
 * est la marque nominale `UUID`.
 */
export const uuidSchema = z.string().uuid() as unknown as z.ZodType<UUID, string>;

/** Convertit une chaîne déjà validée en {@link UUID} (lève une erreur Zod si le format est invalide). */
export function asUuid(value: string): UUID {
  return uuidSchema.parse(value);
}

/** Codes des modules BioVigil (M0 = socle). */
export const MODULE_CODES = ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'] as const;
/** Code d'un module BioVigil. */
export type ModuleCode = (typeof MODULE_CODES)[number];
/** Schéma d'un {@link ModuleCode}. */
export const moduleCodeSchema = z.enum(MODULE_CODES);

/** Langues de l'interface (français par défaut). */
export const LOCALES = ['fr', 'en'] as const;
/** Langue de l'interface ou d'un document de sortie. */
export type Locale = (typeof LOCALES)[number];
/** Schéma d'une {@link Locale}. */
export const localeSchema = z.enum(LOCALES);

/** Date locale `YYYY-MM-DD` (fuseau America/Toronto), ex. le jour 0 d'une échéance. */
export type IsoDate = string;
/** Instant ISO 8601 en UTC (suffixe `Z`), ex. `2026-11-28T14:05:00Z`. */
export type IsoInstant = string;

/** Vrai si la chaîne `YYYY-MM-DD` désigne une date calendaire existante (ex. refuse le 30 février). */
function isRealDate(value: string): boolean {
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Schéma d'une {@link IsoDate} : format `YYYY-MM-DD` et date existante. */
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'format YYYY-MM-DD attendu')
  .refine(isRealDate, 'date inexistante');

/** Schéma d'un {@link IsoInstant} : ISO 8601 en UTC (suffixe `Z`, fractions de seconde permises). */
export const isoInstantSchema = z.string().datetime({ offset: false });

/** Valeur JSON arbitraire (sérialisable). */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };

/** Vrai si la valeur est une {@link JsonValue} (objets simples, tableaux, scalaires finis). */
export function isJsonValue(value: unknown, depth = 0): value is JsonValue {
  if (depth > 64) return false;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((v) => isJsonValue(v, depth + 1));
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value) as unknown;
    if (proto !== Object.prototype && proto !== null) return false;
    return Object.values(value as Record<string, unknown>).every((v) => isJsonValue(v, depth + 1));
  }
  return false;
}

/**
 * Schéma d'une {@link JsonValue}. Implémenté par un raffinement (et non `z.lazy`) pour rester
 * exprimable en OpenAPI (valeur libre).
 */
export const jsonValueSchema = z
  .unknown()
  .refine((v) => isJsonValue(v), 'valeur JSON attendue') as unknown as z.ZodType<
  JsonValue,
  JsonValue
>;

/** Type d'entité en `snake_case` (ex. `icsr_case`, `document_version`). */
export const entityTypeSchema = z.string().regex(/^[a-z][a-z0-9_]*$/, 'snake_case attendu');

/** Référence polymorphe vers une entité d'un module (ex. `{module:'m1', type:'icsr_case', id}`). */
export interface EntityRef {
  module: ModuleCode;
  type: string;
  id: UUID;
}

/** Schéma strict d'une {@link EntityRef}. */
export const entityRefSchema = z
  .object({ module: moduleCodeSchema, type: entityTypeSchema, id: uuidSchema })
  .strict();

/** Nature d'un acteur (utilisateur, compte de service, système). */
export const ACTOR_KINDS = ['user', 'service', 'system'] as const;
/** Nature d'un acteur. */
export type ActorKind = (typeof ACTOR_KINDS)[number];
/** Schéma d'un {@link ActorKind}. */
export const actorKindSchema = z.enum(ACTOR_KINDS);

/** Acteur d'une requête : utilisateur authentifié, compte de service ou système. */
export interface Actor {
  kind: ActorKind;
  id: UUID;
  /** Compte de service agissant pour un utilisateur. */
  onBehalfOf?: UUID;
  sessionId?: string;
  roles: string[];
  permissions: ReadonlySet<string>;
}

/** Client de transaction Prisma (type opaque côté contrats). */
export interface TxClient {
  readonly __tx: unique symbol;
}

/** Contexte de toute opération de service (acteur, langue, corrélation, transaction). */
export interface RequestContext {
  actor: Actor;
  locale: Locale;
  correlationId: string;
  /** Obligatoire pour les écritures auditées (voir `AuditService`). */
  tx?: TxClient;
}

/** Contexte d'une écriture auditée : la transaction est obligatoire. */
export type TxRequestContext = RequestContext & { tx: TxClient };

/** Taille de page maximale acceptée par les API (`PageRequest.limit ≤ 200`). */
export const MAX_PAGE_LIMIT = 200;

/** Demande de page (pagination par curseur). */
export interface PageRequest {
  cursor?: string;
  /** ≤ 200. */
  limit?: number;
}

/** Schéma d'une {@link PageRequest} (corps JSON). */
export const pageRequestSchema = z
  .object({
    cursor: z.string().min(1).max(512).optional(),
    limit: z.number().int().min(1).max(MAX_PAGE_LIMIT).optional(),
  })
  .strict();

/** Schéma d'une {@link PageRequest} reçue en chaîne de requête (`limit` converti en nombre). */
export const pageRequestQuerySchema = z.object({
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_LIMIT).optional(),
});

/** Page de résultats. */
export interface Page<T> {
  items: T[];
  nextCursor?: string;
  total?: number;
}

/** Construit le schéma d'une {@link Page} pour un schéma d'élément donné. */
export function pageSchema<T extends z.ZodType>(item: T) {
  return z
    .object({
      items: z.array(item),
      nextCursor: z.string().optional(),
      total: z.number().int().nonnegative().optional(),
    })
    .strict();
}

/** Empreinte SHA-256 en hexadécimal minuscule (64 caractères). */
export const sha256HexSchema = z.string().regex(/^[0-9a-f]{64}$/, 'SHA-256 hexadécimal attendu');

/** Version sémantique (ex. `0.1.0`, `0.1.0-rc.1`). */
export const semverSchema = z
  .string()
  .regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/, 'semver attendu');

/** Motif d'une écriture réglementée (obligatoire selon le registre des entités). */
export const reasonSchema = z.string().trim().min(1).max(2000);

/** Libellé bilingue (français et anglais). */
export interface BilingualText {
  fr: string;
  en: string;
}

/** Schéma d'un {@link BilingualText}. */
export const bilingualTextSchema = z.object({ fr: z.string(), en: z.string() }).strict();

function stripDefaults(schema: z.ZodType): z.ZodType {
  const def = schema.def as unknown as { type: string; innerType?: z.ZodType };
  if (
    (def.type === 'default' || def.type === 'prefault' || def.type === 'optional') &&
    def.innerType
  ) {
    return stripDefaults(def.innerType);
  }
  return schema;
}

/**
 * Équivalent de `.partial()` de Zod 3 : rend chaque champ optionnel **sans** appliquer ses valeurs
 * par défaut (Zod 4 applique les `.default()` sous `.optional()`, ce qui écraserait, dans un
 * `PATCH`, les valeurs existantes par les défauts du schéma de création).
 */
export function partialNoDefaults<T extends z.ZodObject>(schema: T): ReturnType<T['partial']> {
  const shape: Record<string, z.ZodType> = {};
  for (const [key, field] of Object.entries(schema.shape as Record<string, z.ZodType>)) {
    shape[key] = stripDefaults(field).optional();
  }
  return schema.partial().extend(shape) as unknown as ReturnType<T['partial']>;
}
