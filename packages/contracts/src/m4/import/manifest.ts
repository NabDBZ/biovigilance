/**
 * Contrat d'import de M4 : manifeste de lot et nom de fichier (`M4_rappels_penuries_rsd.md`
 * §11.3). Partagé par l'API (`POST /api/v1/m4/imports`), la relève SFTP et le travailleur.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoDateSchema, sha256HexSchema } from '../../common.js';
import { m4ImportKindSchema, type M4ImportKind } from '../enums.js';

/** Version du contrat d'import (champ `schemaVersion` du manifeste). */
export const M4_IMPORT_SCHEMA_VERSION = 'm4-import/1.0';

/** Horodatage ISO 8601 avec décalage (ex. `2027-01-31T23:59:00-05:00`), tel qu'importé. */
export const m4ImportTimestampSchema = z.string().datetime({ offset: true });

/** Date ISO 8601 (`AAAA-MM-JJ`) ou horodatage avec décalage. */
export const m4ImportDateOrTimestampSchema = z.union([isoDateSchema, m4ImportTimestampSchema]);

/** Numéro de licence RSD d'une installation (tel qu'il figure sur la licence ; sans PII). */
export const m4FacilityLicenceNumberSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9 ./-]{0,39}$/, 'numéro de licence invalide');

/** Valeur comparable d'une date ou d'un horodatage (date = début du jour UTC). */
function instantOf(value: string): number {
  return Date.parse(value.length === 10 ? `${value}T00:00:00Z` : value);
}

/** Manifeste d'un lot d'import (`<nom du fichier>.manifest.json`). */
export const m4ImportManifestSchema = z
  .object({
    schemaVersion: z.literal(M4_IMPORT_SCHEMA_VERSION),
    kind: m4ImportKindSchema,
    periodStart: m4ImportDateOrTimestampSchema,
    periodEnd: m4ImportDateOrTimestampSchema,
    /** Fichier de clôture du mois (`stock_movements` + `inventory_snapshot` du dernier jour). */
    periodClosed: z.boolean(),
    facilityLicenceNumber: m4FacilityLicenceNumberSchema.optional(),
    rowCount: z.number().int().nonnegative(),
    /** SHA-256 du fichier de données ; unique par lot (idempotence). */
    sha256: sha256HexSchema,
    /** Lot remplacé (avant l'acceptation d'un rapport mensuel signé de la période). */
    supersedes: sha256HexSchema.optional(),
  })
  .strict()
  .refine((m) => instantOf(m.periodStart) <= instantOf(m.periodEnd), {
    message: 'periodStart doit précéder periodEnd',
    path: ['periodEnd'],
  })
  .refine(
    (m) => !m.periodClosed || m.kind === 'stock_movements' || m.kind === 'inventory_snapshot',
    {
      message: 'periodClosed ne vaut que pour stock_movements et inventory_snapshot',
      path: ['periodClosed'],
    },
  );
/** Manifeste d'un lot d'import. */
export type M4ImportManifest = z.infer<typeof m4ImportManifestSchema>;

/** Format d'un fichier de données. */
export const M4_IMPORT_FILE_FORMATS = ['csv', 'jsonl'] as const;
/** Format d'un fichier de données. */
export type M4ImportFileFormat = (typeof M4_IMPORT_FILE_FORMATS)[number];

/** Nom d'un fichier de données : `<kind>_<AAAAMMJJ>_<seq>.csv` (ou `.jsonl`). */
export const M4_IMPORT_FILE_NAME_PATTERN =
  /^(inventory_snapshot|stock_movements|sales|customers|licensor_supply|demand_forecast|backorders)_(\d{8})_(\d{1,6})\.(csv|jsonl)$/;

/** Nom de fichier d'import décomposé. */
export interface M4ImportFileName {
  kind: M4ImportKind;
  /** Date du fichier, `AAAA-MM-JJ`. */
  date: string;
  seq: number;
  format: M4ImportFileFormat;
  /** Nom du manifeste attendu (`<même nom>.manifest.json`). */
  manifestName: string;
}

/** Décompose un nom de fichier d'import ; `undefined` si le nom n'est pas conforme. */
export function parseM4ImportFileName(fileName: string): M4ImportFileName | undefined {
  const m = M4_IMPORT_FILE_NAME_PATTERN.exec(fileName);
  if (!m) return undefined;
  const [, kind, ymd, seq, format] = m as unknown as [
    string,
    M4ImportKind,
    string,
    string,
    M4ImportFileFormat,
  ];
  const date = `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;
  if (!isoDateSchema.safeParse(date).success) return undefined;
  return { kind, date, seq: Number(seq), format, manifestName: `${fileName}.manifest.json` };
}

/** Répertoire SFTP de dépôt d'un type de fichier (`/inbound/m4/<kind>/`). */
export function m4SftpInboundDir(kind: M4ImportKind): string {
  return `/inbound/m4/${kind}/`;
}

/**
 * Codes d'erreur et d'avertissement de validation d'un lot (M4 §11.3). Une erreur `E_*` est
 * bloquante (le lot est rejeté en entier) ; un `W_*` est un avertissement. Messages sans PII.
 */
export const M4_IMPORT_ERROR_CODES = {
  E_HEADER_INVALID: 'blocking',
  E_TYPE_INVALID: 'blocking',
  E_UNKNOWN_DIN: 'blocking',
  E_UNKNOWN_LOT_NO_EXPIRY: 'blocking',
  E_ZERO_QTY: 'blocking',
  E_OUT_OF_PERIOD: 'blocking',
  E_DUPLICATE: 'blocking',
  E_NEGATIVE_BALANCE: 'blocking',
  E_MANIFEST_MISMATCH: 'blocking',
  E_HASH_MISMATCH: 'blocking',
  E_SUPERSEDE_AFTER_SIGNED_REPORT: 'blocking',
  /** Code du concédant sans partenaire correspondant (`licensor_supply`, lot M4-28). */
  E_UNKNOWN_LICENSOR: 'blocking',
  /** Client inconnu (`backorders` : importer `customers` d'abord ; lot M4-28). */
  E_UNKNOWN_CUSTOMER: 'blocking',
  W_MISSING_WRITTEN_ORDER: 'warning',
  W_CUSTOMER_TYPE_NOT_PERMITTED: 'warning',
  W_DISTRIBUTOR_LICENCE_UNVERIFIED: 'warning',
  W_RSD_RECEIPT_COUNTED_LATE: 'warning',
} as const;
/** Code d'erreur de validation d'un lot. */
export type M4ImportErrorCode = keyof typeof M4_IMPORT_ERROR_CODES;
/** Schéma d'un {@link M4ImportErrorCode}. */
export const m4ImportErrorCodeSchema = z.enum(
  Object.keys(M4_IMPORT_ERROR_CODES) as [M4ImportErrorCode, ...M4ImportErrorCode[]],
);
