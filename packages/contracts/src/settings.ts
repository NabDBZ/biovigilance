/**
 * Paramètres typés, indicateurs (flags) et demandes de changement de configuration
 * (M0 §7.1.12 ; REQ-M0-005 : deux personnes).
 *
 * Un flag absent vaut sa **valeur prudente** (`CLAUDE.md` §7) ; les flags de module sont gérés
 * par M0 (INT-15).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  jsonValueSchema,
  reasonSchema,
  type JsonValue,
  type RequestContext,
  type UUID,
} from './common.js';

/** Registre typé des paramètres de M0. */
export interface SettingsRegistry {
  'session.idle_timeout_minutes': number;
  'esign.challenge_ttl_seconds': number;
  'esign.max_auth_age_seconds': number;
  'privacy.officer': { personId: UUID; publicContact: string };
  'escalation.level3.recipients': UUID[];
  'deadlines.default_reminders': string[];
}

/** Nature de la cible d'une demande de changement de configuration. */
export const CONFIG_CHANGE_TARGET_KINDS = [
  'setting',
  'flag',
  'role',
  'retention_class',
  'holiday',
  'template_policy',
] as const;
/** Nature de la cible d'un changement de configuration. */
export type ConfigChangeTargetKind = (typeof CONFIG_CHANGE_TARGET_KINDS)[number];
/** Schéma d'un {@link ConfigChangeTargetKind}. */
export const configChangeTargetKindSchema = z.enum(CONFIG_CHANGE_TARGET_KINDS);

/** Clé de paramètre ou de flag (`a.b_c.d`). */
export const configKeySchema = z.string().regex(/^[a-z0-9_]+(\.[A-Za-z0-9_<>-]+)+$/);

/** Entrée d'une demande de changement de configuration. */
export const configChangeInputSchema = z
  .object({
    target: z.object({ kind: configChangeTargetKindSchema, key: configKeySchema }).strict(),
    proposed: jsonValueSchema,
    reason: reasonSchema,
  })
  .strict();
/** Entrée d'une demande de changement de configuration. */
export type ConfigChangeInput = z.infer<typeof configChangeInputSchema>;

/** Préfixes réservés des flags du moteur d'échéances (`04` §2, règles 3 et 4). */
export const DEADLINE_FLAG_PREFIXES = {
  businessDays: 'deadlines.business_days.',
  holidayExtension: 'deadlines.holiday_extension.',
} as const;

/** Clé du flag qui autorise le décompte en jours ouvrables pour une règle (défaut prudent : désactivé). */
export function businessDaysFlagKey(ruleCode: string): string {
  return `${DEADLINE_FLAG_PREFIXES.businessDays}${ruleCode}`;
}

/** Clé du flag qui autorise le report après un jour férié pour une règle (défaut prudent : désactivé). */
export function holidayExtensionFlagKey(ruleCode: string): string {
  return `${DEADLINE_FLAG_PREFIXES.holidayExtension}${ruleCode}`;
}

/** Service des paramètres et des flags. */
export interface SettingsService {
  get<K extends keyof SettingsRegistry>(key: K): Promise<SettingsRegistry[K]>;
  /** Retourne `prudentDefault` si la clé est absente. */
  flag(key: string): Promise<boolean>;
  /**
   * Valeur d'un paramètre de toute nature (nombre, chaîne, objet ou booléen) : valeur approuvée,
   * sinon valeur prudente déclarée au manifeste du module (demande 2026-11-29-m3-montage-api §8).
   */
  value(key: string): Promise<JsonValue>;
  proposeChange(
    ctx: RequestContext,
    target: { kind: ConfigChangeTargetKind; key: string },
    proposed: JsonValue,
    reason: string,
  ): Promise<{ changeRequestId: UUID }>;
}
