/**
 * Valeurs par défaut **prudentes** des paramètres et des flags (`CLAUDE.md` §7 ; M0 §4.1, §6.1,
 * Q-06). Données synthétiques seulement.
 *
 * @packageDocumentation
 */
import {
  DEADLINE_FLAG_PREFIXES,
  type ModuleCode,
  type SettingsRegistry,
  type UUID,
} from '@biovigil/contracts';

/** Paramètres par défaut (valeurs prudentes ; à confirmer par Biomed lorsque la spec le dit). */
export const DEFAULT_SETTINGS: Readonly<SettingsRegistry> = Object.freeze({
  // REQ-M0-014 : 15 min par défaut (à confirmer).
  'session.idle_timeout_minutes': 15,
  'esign.challenge_ttl_seconds': 300,
  // M0 §3.1 : `auth_time` de moins de 120 s.
  'esign.max_auth_age_seconds': 120,
  'privacy.officer': {
    personId: '0190a000-0000-7000-8000-00000000c001' as UUID,
    publicContact: 'responsable-rp@exemple.test',
  },
  'escalation.level3.recipients': [],
  // Rappels par défaut J-5, J-2, J0 (M0 §6.1).
  'deadlines.default_reminders': ['P-5D', 'P-2D', 'P0D'],
});

/** Définition d'un flag connu des simulacres. */
export interface FlagDef {
  key: string;
  prudentDefault: boolean;
  ownerModule: ModuleCode;
  descriptionKey: string;
}

/** Flags connus et leur valeur prudente. */
export const KNOWN_FLAGS: readonly FlagDef[] = [
  // Séparation des tâches : activée par défaut (M0 §4.1).
  {
    key: 'sod.author_cannot_review',
    prudentDefault: true,
    ownerModule: 'm0',
    descriptionKey: 'flags.sod.author_cannot_review',
  },
  {
    key: 'sod.author_cannot_approve',
    prudentDefault: true,
    ownerModule: 'm0',
    descriptionKey: 'flags.sod.author_cannot_approve',
  },
  {
    key: 'sod.admin_cannot_sign',
    prudentDefault: true,
    ownerModule: 'm0',
    descriptionKey: 'flags.sod.admin_cannot_sign',
  },
  {
    key: 'sod.requester_cannot_approve',
    prudentDefault: true,
    ownerModule: 'm0',
    descriptionKey: 'flags.sod.requester_cannot_approve',
  },
  // Q-06 : aucun courriel tant que la résidence d'Exchange Online n'est pas confirmée.
  {
    key: 'notifications.email_enabled',
    prudentDefault: false,
    ownerModule: 'm0',
    descriptionKey: 'flags.notifications.email_enabled',
  },
];

/**
 * Valeur prudente d'un flag absent : `true` pour les flags de séparation des tâches (`sod.*`),
 * `false` pour tout autre flag (jours ouvrables, report après un jour férié, courriel…).
 */
export function prudentFlagDefault(key: string): boolean {
  const known = KNOWN_FLAGS.find((f) => f.key === key);
  if (known) return known.prudentDefault;
  if (key.startsWith('sod.')) return true;
  if (key.startsWith(DEADLINE_FLAG_PREFIXES.businessDays)) return false;
  if (key.startsWith(DEADLINE_FLAG_PREFIXES.holidayExtension)) return false;
  return false;
}
