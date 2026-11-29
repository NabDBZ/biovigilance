/**
 * Valeurs par défaut **prudentes** des paramètres et des flags de M0 (`CLAUDE.md` §7 ; M0 §4.1,
 * §6.1 ; QO-52). Une clé absente de la base vaut sa valeur par défaut ; un flag absent vaut la
 * valeur prudente déclarée au manifeste de son module, sinon celle de M0 (INT-15).
 *
 * @packageDocumentation
 */
import {
  DEADLINE_FLAG_PREFIXES,
  type FeatureFlagDef,
  type JsonValue,
  type SettingsRegistry,
} from '@biovigil/contracts';
import { z } from 'zod';

/** Paramètres de M0 et leur validation (une valeur proposée doit respecter son schéma). */
export const SETTING_SCHEMAS: Readonly<Record<keyof SettingsRegistry, z.ZodTypeAny>> = {
  'session.idle_timeout_minutes': z.number().int().min(1).max(60),
  'esign.challenge_ttl_seconds': z.number().int().min(30).max(900),
  'esign.max_auth_age_seconds': z.number().int().min(30).max(300),
  'privacy.officer': z
    .object({ personId: z.string().uuid(), publicContact: z.string().trim().min(3).max(300) })
    .strict(),
  'escalation.level3.recipients': z.array(z.string().uuid()).max(50),
  'deadlines.default_reminders': z.array(z.string().regex(/^P-?\d+[DH]$/)).max(10),
};

/**
 * Paramètres par défaut. `privacy.officer` n'a **pas** de valeur par défaut : tant que Biomed ne
 * l'a pas fait approuver, la lecture échoue (`NOT_FOUND`) plutôt que d'afficher un contact fictif.
 */
export const DEFAULT_SETTINGS: Readonly<Partial<SettingsRegistry>> = Object.freeze({
  // REQ-M0-014 : 15 min (à confirmer par Biomed).
  'session.idle_timeout_minutes': 15,
  'esign.challenge_ttl_seconds': 300,
  // M0 §3.1 : `auth_time` de moins de 120 s.
  'esign.max_auth_age_seconds': 120,
  'escalation.level3.recipients': [],
  // Rappels par défaut J-5, J-2, J0 (M0 §6.1).
  'deadlines.default_reminders': ['P-5D', 'P-2D', 'P0D'],
});

/** Flags propres à M0 (déclarés ici : le manifeste de M0 ne porte pas encore de `featureFlags`). */
export const M0_FEATURE_FLAGS: readonly FeatureFlagDef[] = [
  {
    key: 'sod.author_cannot_review',
    prudentDefault: true,
    descriptionKey: 'core.flags.sod_author_cannot_review',
    approverRole: 'qa',
  },
  {
    key: 'sod.author_cannot_approve',
    prudentDefault: true,
    descriptionKey: 'core.flags.sod_author_cannot_approve',
    approverRole: 'qa',
  },
  {
    key: 'sod.admin_cannot_sign',
    prudentDefault: true,
    descriptionKey: 'core.flags.sod_admin_cannot_sign',
    approverRole: 'qa',
  },
  {
    key: 'sod.requester_cannot_approve',
    prudentDefault: true,
    descriptionKey: 'core.flags.sod_requester_cannot_approve',
    approverRole: 'qa',
  },
  {
    // QO-52 : aucun courriel tant que la résidence d'Exchange Online n'est pas confirmée.
    key: 'notifications.email_enabled',
    prudentDefault: false,
    descriptionKey: 'core.flags.notifications_email_enabled',
    approverRole: 'qa',
    openQuestion: 'QO-52',
  },
];

/**
 * Valeur prudente d'un flag inconnu : `true` pour la séparation des tâches (`sod.*`), `false`
 * pour tout autre flag (jours ouvrables, report après un jour férié, courriel…).
 */
export function prudentFlagDefault(key: string): JsonValue {
  const known = M0_FEATURE_FLAGS.find((f) => f.key === key);
  if (known) return known.prudentDefault;
  if (key.startsWith('sod.')) return true;
  if (key.startsWith(DEADLINE_FLAG_PREFIXES.businessDays)) return false;
  if (key.startsWith(DEADLINE_FLAG_PREFIXES.holidayExtension)) return false;
  return false;
}
