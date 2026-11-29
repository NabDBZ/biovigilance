/**
 * Calcul indépendant en SQL des mouvements du rapport mensuel RSD (M4 §12-2, lot M4-28) : même
 * résultat attendu que `RsdMonthlyService.computeUnits` (TypeScript) sur le jeu de référence de
 * 12 mois ; les deux calculs sont comparés par un test sur base réelle et, en exploitation, par
 * `compareMonthlyUnits` avant la signature (écart ⇒ anomalie, jamais de correction silencieuse).
 *
 * Portée : ouverture déduite des mouvements (sans inventaire physique du mois précédent) et
 * colonnes de mouvements par présentation, dates locales HE (America/Toronto).
 *
 * @packageDocumentation
 */
import type { UUID } from '@biovigil/contracts';

/** Colonnes comparées (unités). */
export const M4_MONTHLY_SQL_COLUMNS = [
  'opening',
  'received',
  'imported',
  'sold',
  'exported',
  'destroyed',
  'used',
  'explainedLosses',
  'unexplainedOrTheft',
] as const;

/** Lignes par présentation. */
export type M4MonthlyUnits = Map<UUID, Record<(typeof M4_MONTHLY_SQL_COLUMNS)[number], number>>;

/** Client SQL minimal (`$queryRawUnsafe` de Prisma). */
export interface M4SqlRunner {
  $queryRawUnsafe<T = unknown>(sql: string, ...params: unknown[]): Promise<T>;
}

/** Requête : entrées comptées positivement, sorties négativement (même convention que le TS). */
const SQL = `
WITH m AS (
  SELECT l.product_presentation_id AS pp, s.type::text AS type, s.qty_units AS q,
         (s.occurred_at AT TIME ZONE 'America/Toronto')::date AS d
    FROM m4_stock_movement s JOIN m4_lot l ON l.id = s.lot_id
   WHERE s.facility_licence_id = $1::uuid
)
SELECT pp::text AS pp,
  COALESCE(SUM(q) FILTER (WHERE d < $2::date), 0)::int AS opening,
  COALESCE(SUM(q) FILTER (WHERE d BETWEEN $2::date AND $3::date
    AND type IN ('receipt','return_in','transfer_in')), 0)::int AS received,
  COALESCE(SUM(q) FILTER (WHERE d BETWEEN $2::date AND $3::date AND type = 'import'), 0)::int AS imported,
  COALESCE(-SUM(q) FILTER (WHERE d BETWEEN $2::date AND $3::date
    AND type IN ('sale','sample','return_out','transfer_out')), 0)::int AS sold,
  COALESCE(-SUM(q) FILTER (WHERE d BETWEEN $2::date AND $3::date AND type = 'export'), 0)::int AS exported,
  COALESCE(-SUM(q) FILTER (WHERE d BETWEEN $2::date AND $3::date AND type = 'destruction'), 0)::int AS destroyed,
  COALESCE(-SUM(q) FILTER (WHERE d BETWEEN $2::date AND $3::date AND type = 'adjustment'), 0)::int AS used,
  COALESCE(-SUM(q) FILTER (WHERE d BETWEEN $2::date AND $3::date AND type = 'loss_explained'), 0)::int AS "explainedLosses",
  COALESCE(-SUM(q) FILTER (WHERE d BETWEEN $2::date AND $3::date
    AND type IN ('loss_unexplained','theft')), 0)::int AS "unexplainedOrTheft"
  FROM m
 WHERE d <= $3::date
 GROUP BY pp`;

/** Bornes de la période `AAAA-MM` (dates HE). */
export function monthBounds(period: string): { first: string; last: string } {
  const [y, mo] = period.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
  return { first: `${period}-01`, last };
}

/** Calcul SQL des mouvements de la période par présentation. */
export async function monthlyUnitsSql(
  db: M4SqlRunner,
  facilityLicenceId: UUID,
  period: string,
): Promise<M4MonthlyUnits> {
  const { first, last } = monthBounds(period);
  const rows = await db.$queryRawUnsafe<Record<string, number | string>[]>(
    SQL,
    facilityLicenceId,
    first,
    last,
  );
  const out: M4MonthlyUnits = new Map();
  for (const r of rows) {
    const line = Object.fromEntries(
      M4_MONTHLY_SQL_COLUMNS.map((c) => [c, Number(r[c] ?? 0)]),
    ) as Record<(typeof M4_MONTHLY_SQL_COLUMNS)[number], number>;
    out.set(r.pp as UUID, line);
  }
  return out;
}

/** Écarts entre le calcul TS et le calcul SQL (vide : concordance). */
export function compareMonthlyUnits(
  ts: Map<UUID, Record<string, number>>,
  sql: M4MonthlyUnits,
): string[] {
  const diffs: string[] = [];
  for (const pp of new Set([...ts.keys(), ...sql.keys()])) {
    for (const c of M4_MONTHLY_SQL_COLUMNS) {
      const a = ts.get(pp)?.[c] ?? 0;
      const b = sql.get(pp)?.[c] ?? 0;
      if (a !== b) diffs.push(`${pp}:${c}:${a}≠${b}`);
    }
  }
  return diffs;
}
