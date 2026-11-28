/**
 * Contrat d'import de M4 : colonnes des 7 fichiers (`M4_rappels_penuries_rsd.md` §11.3).
 *
 * Un schéma de ligne par `kind`, aux noms de colonnes du fichier (`snake_case`). Les schémas
 * acceptent une ligne CSV (toutes les valeurs en chaînes ; cellule vide = absente) comme une
 * ligne JSON Lines (valeurs typées). Ils sont stricts : une colonne inconnue est refusée
 * (`E_HEADER_INVALID`). Les contrôles qui exigent le référentiel ou l'état des stocks (DIN
 * connu, substance désignée, solde négatif, doublon, période) relèvent du travailleur (M4-03,
 * M4-04).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoDateSchema } from '../../common.js';
import { dinSchema } from '../../enums.js';
import {
  m4CustomerTypeSchema,
  m4MovementTypeSchema,
  m4StockLocationSchema,
  m4SupplyForecastStatusSchema,
  type M4ImportKind,
  type M4MovementType,
} from '../enums.js';
import { m4FacilityLicenceNumberSchema, m4ImportTimestampSchema } from './manifest.js';

/** Cellule vide (`''`) ou `null` ⇒ valeur absente. */
const blankToUndefined = (v: unknown) => (v === '' || v === null ? undefined : v);

/** Colonne facultative : vide ou absente ⇒ `undefined`. */
function opt<T extends z.ZodTypeAny>(schema: T) {
  return z.preprocess(blankToUndefined, schema.optional());
}

/** Entier signé (`"12"`, `"-3"` ou `12`). */
const int = z.preprocess(
  (v) => (typeof v === 'string' && /^[+-]?\d+$/.test(v.trim()) ? Number(v) : v),
  z.number().int(),
);
/** Décimal à point (`"12.50"` ou `12.5`). */
const decimal = z.preprocess(
  (v) => (typeof v === 'string' && /^[+-]?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : v),
  z.number().finite(),
);
/** Booléen `true`/`false` (CSV) ou booléen JSON. */
const bool = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean());
/** Texte obligatoire non vide. */
const text = (max = 200) => z.string().trim().min(1).max(max);
/** Identifiant externe (ERP) : pas d'espace, sans PII. */
const externalId = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,79}$/);
/** Numéro de lot. */
const lotNumber = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_./-]{0,39}$/);
/** Province canadienne (code à 2 lettres). */
const province = z.enum([
  'AB',
  'BC',
  'MB',
  'NB',
  'NL',
  'NS',
  'NT',
  'NU',
  'ON',
  'PE',
  'QC',
  'SK',
  'YT',
]);

/** Mouvements pour lesquels `customer_external_id` est obligatoire (vente, retour, exportation). */
export const M4_MOVEMENTS_REQUIRING_CUSTOMER: readonly M4MovementType[] = [
  'sale',
  'return_in',
  'return_out',
  'export',
];

/** Ligne `stock_movements` (`qty_units` signé : + entrée, − sortie ; jamais nul). */
export const m4StockMovementRowSchema = z
  .object({
    erp_movement_id: externalId,
    movement_type: m4MovementTypeSchema,
    occurred_at: m4ImportTimestampSchema,
    /** Obligatoire pour une substance désignée (contrôle du travailleur). */
    facility_licence_number: opt(m4FacilityLicenceNumberSchema),
    din: dinSchema,
    lot_number: lotNumber,
    expiry_date: isoDateSchema,
    qty_units: int.refine((q) => q !== 0, 'quantité nulle (E_ZERO_QTY)'),
    location_from: opt(m4StockLocationSchema),
    location_to: opt(m4StockLocationSchema),
    customer_external_id: opt(externalId),
    document_ref: opt(text(80)),
    /** Obligatoire pour la vente d'une substance désignée (avertissement W_MISSING_WRITTEN_ORDER). */
    written_order_ref: opt(text(80)),
    written_order_date: opt(isoDateSchema),
    carrier: opt(text(120)),
    tracking_number: opt(text(80)),
    reason_code: opt(
      z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9_.-]{1,40}$/),
    ),
    correction_of: opt(externalId),
  })
  .strict()
  .superRefine((row, ctx) => {
    if (M4_MOVEMENTS_REQUIRING_CUSTOMER.includes(row.movement_type) && !row.customer_external_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['customer_external_id'],
        message: 'obligatoire pour une vente, un retour ou une exportation',
      });
    }
    if (row.written_order_date && !row.written_order_ref) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['written_order_ref'],
        message: 'written_order_date sans written_order_ref',
      });
    }
  });

/** Ligne `sales` (si l'ERP sépare les ventes). */
export const m4SalesRowSchema = z
  .object({
    invoice_number: externalId,
    invoice_line: int.refine((n) => n > 0, 'numéro de ligne positif attendu'),
    invoice_date: isoDateSchema,
    ship_date: isoDateSchema,
    customer_external_id: externalId,
    din: dinSchema,
    lot_number: lotNumber,
    qty_units: int.refine((q) => q !== 0, 'quantité nulle (E_ZERO_QTY)'),
    unit_price_cad: opt(decimal.refine((p) => p >= 0, 'prix négatif')),
    is_sample: bool,
    written_order_ref: opt(text(80)),
    erp_movement_id: opt(externalId),
  })
  .strict();

/** Ligne `inventory_snapshot`. */
export const m4InventorySnapshotRowSchema = z
  .object({
    as_of: z.union([isoDateSchema, m4ImportTimestampSchema]),
    facility_licence_number: opt(m4FacilityLicenceNumberSchema),
    din: dinSchema,
    lot_number: lotNumber,
    location: m4StockLocationSchema,
    qty_units: int.refine((q) => q >= 0, 'quantité en stock négative'),
    is_physical_count: bool,
    /** Matricule seulement, jamais de nom. */
    counted_by_employee_id: opt(externalId),
  })
  .strict();

/** Ligne `backorders`. */
export const m4BackorderRowSchema = z
  .object({
    as_of: z.union([isoDateSchema, m4ImportTimestampSchema]),
    din: dinSchema,
    customer_external_id: externalId,
    qty_units_backordered: int.refine((q) => q > 0, 'quantité positive attendue'),
    order_date: isoDateSchema,
  })
  .strict();

/** Ligne `customers` (`contact_name` et `contact_email` sont des PII : chiffrés, masqués). */
export const m4CustomerRowSchema = z
  .object({
    customer_external_id: externalId,
    customer_type: m4CustomerTypeSchema,
    legal_name: text(200),
    address: text(400),
    province,
    rsd_licence_number: opt(m4FacilityLicenceNumberSchema),
    professional_licence_no: opt(text(40)),
    /** Boîte générique de l'établissement (avis de rappel). */
    recall_contact_email: z.string().trim().email(),
    contact_name: opt(text(200)),
    contact_email: opt(z.string().trim().email()),
    ramq_wholesaler: opt(bool),
    active: bool,
  })
  .strict();

/** Ligne `licensor_supply` (prévision d'approvisionnement du concédant). */
export const m4LicensorSupplyRowSchema = z
  .object({
    licensor_code: externalId,
    din: dinSchema,
    /** Lundi de la semaine de réception prévue. */
    expected_receipt_week: isoDateSchema,
    qty_units: int.refine((q) => q > 0, 'quantité positive attendue'),
    status: m4SupplyForecastStatusSchema,
    delay_reason: opt(text(500)),
    lot_number: opt(lotNumber),
  })
  .strict();

/** Ligne `demand_forecast`. */
export const m4DemandForecastRowSchema = z
  .object({
    din: dinSchema,
    week_start: isoDateSchema,
    qty_units: int.refine((q) => q >= 0, 'quantité négative'),
  })
  .strict();

/** Schéma de ligne par type de fichier. */
export const M4_IMPORT_ROW_SCHEMAS = {
  stock_movements: m4StockMovementRowSchema,
  sales: m4SalesRowSchema,
  inventory_snapshot: m4InventorySnapshotRowSchema,
  backorders: m4BackorderRowSchema,
  customers: m4CustomerRowSchema,
  licensor_supply: m4LicensorSupplyRowSchema,
  demand_forecast: m4DemandForecastRowSchema,
} as const satisfies Record<M4ImportKind, z.ZodTypeAny>;

/** Ligne validée d'un fichier, par type. */
export type M4ImportRow<K extends M4ImportKind> = z.infer<(typeof M4_IMPORT_ROW_SCHEMAS)[K]>;

/** Description d'une colonne d'un fichier d'import. */
export interface M4ImportColumnDef {
  name: string;
  /** Obligatoire (« O » au §11.3) sans condition. */
  required: boolean;
  /** Donnée personnelle (chiffrée au repos, masquée, exclue des journaux). */
  pii?: boolean;
}

/** Colonnes PII des fichiers d'import (fichier `customers`). */
export const M4_IMPORT_PII_COLUMNS: readonly string[] = ['contact_name', 'contact_email'];

/** Colonnes de chaque fichier, dans l'ordre du §11.3 (en-tête CSV attendu). */
export const M4_IMPORT_COLUMNS: Readonly<Record<M4ImportKind, readonly M4ImportColumnDef[]>> =
  Object.fromEntries(
    (Object.keys(M4_IMPORT_ROW_SCHEMAS) as M4ImportKind[]).map((kind) => {
      const schema = M4_IMPORT_ROW_SCHEMAS[kind];
      const object = (
        schema instanceof z.ZodEffects ? schema.innerType() : schema
      ) as z.AnyZodObject;
      const cols = Object.entries(object.shape as Record<string, z.ZodTypeAny>).map(
        ([name, s]) => ({
          name,
          required: !s.isOptional(),
          ...(M4_IMPORT_PII_COLUMNS.includes(name) ? { pii: true } : {}),
        }),
      );
      return [kind, cols];
    }),
  ) as Record<M4ImportKind, M4ImportColumnDef[]>;

/** Vérifie un en-tête CSV : colonnes inconnues et colonnes obligatoires manquantes. */
export function checkM4ImportHeader(
  kind: M4ImportKind,
  header: readonly string[],
): { unknown: string[]; missing: string[]; duplicated: string[] } {
  const cols = M4_IMPORT_COLUMNS[kind];
  const known = new Set(cols.map((c) => c.name));
  const seen = new Set<string>();
  const duplicated: string[] = [];
  for (const h of header) {
    if (seen.has(h)) duplicated.push(h);
    seen.add(h);
  }
  return {
    unknown: header.filter((h) => !known.has(h)),
    missing: cols.filter((c) => c.required && !seen.has(c.name)).map((c) => c.name),
    duplicated,
  };
}
