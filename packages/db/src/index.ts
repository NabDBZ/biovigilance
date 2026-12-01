/**
 * @biovigil/db — constantes partagées avec la migration 0001_core (lot M0-04).
 * Le client Prisma s'importe de `@prisma/client` après `pnpm --filter @biovigil/db generate`.
 */

/** Clé de `pg_advisory_xact_lock` qui sérialise l'écriture de la chaîne d'audit (M0 §7.1.4). */
export const AUDIT_CHAIN_LOCK_KEY = 2026112804;

/** `prev_hash` du premier événement d'audit : 64 zéros (M0 §7.1.4). */
export const AUDIT_CHAIN_GENESIS_HASH = '0'.repeat(64);

/** Format du DIN contrôlé en base (`product_presentations_din_format_chk`). */
export const DIN_PATTERN = /^[0-9]{8}$/;

/** Numéro lisible produit par `biovigil_number(prefix, year, width)`. */
export const BUSINESS_NUMBER_PATTERN = /^BIO-[A-Z]{2,10}-\d{4}-\d{4,9}$/;

/** Tables protégées par un déclencheur d'ajout seulement (M0 §5.1). */
export const APPEND_ONLY_TABLES = [
  'audit_events',
  'auth_events',
  'signatures',
  'deadline_reminders',
  'event_outbox',
] as const;
export type AppendOnlyTable = (typeof APPEND_ONLY_TABLES)[number];

/** Rôle PostgreSQL de l'application, distinct du propriétaire du schéma (M0 §5.2). */
export const APP_DB_ROLE = 'biovigil_app';

/** Préfixe des messages d'erreur levés par les déclencheurs d'ajout seulement. */
export const APPEND_ONLY_ERROR = 'BIOVIGIL_APPEND_ONLY';

/** Vérifie un DIN (8 chiffres) avant l'écriture ; la base applique le même contrôle. */
export function isValidDin(din: string): boolean {
  return DIN_PATTERN.test(din);
}
