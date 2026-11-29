/**
 * Prévision des pénuries (lot M4-12 ; M4 §11.3 « Calcul de la couverture ») — fonction pure.
 *
 * Demande hebdomadaire `D` = prévision importée de la semaine si elle existe, sinon moyenne mobile
 * des ventes des 13 dernières semaines (hors échantillons), majorée des commandes en souffrance.
 * Solde projeté : `S(w) = S(w−1) + réceptions confirmées ou planifiées(w) − D(w)`, `S(0)` = stock
 * disponible (hors quarantaine et rappels). Rupture projetée = première semaine où
 * `S(w) < stock de sécurité` (0 par défaut). Signal si la rupture est à 26 semaines ou moins.
 *
 * @packageDocumentation
 */

/** Entrées du calcul (déjà filtrées pour un DIN). */
export interface ForecastInput {
  /** Lundi de la semaine courante (`AAAA-MM-JJ`). */
  weekStart: string;
  /** Stock disponible (unités). */
  available: number;
  /** Ventes des 13 dernières semaines, hors échantillons (unités, total). */
  sales13Weeks: number;
  /** Prévisions de demande par semaine (`AAAA-MM-JJ` → unités). */
  demandByWeek: Record<string, number>;
  /** Réceptions du concédant `planned`/`confirmed`/`shipped` par semaine. */
  receiptsByWeek: Record<string, number>;
  /** Commandes en souffrance (unités, ajoutées à la demande de la première semaine). */
  backordered: number;
  safetyStock?: number;
  horizonWeeks?: number;
}

/** Résultat du calcul. */
export interface ForecastResult {
  weeklyDemand: number;
  /** Couverture en semaines (2 décimales). */
  weeksOfCover: number;
  /** Lundi de la première semaine sous le stock de sécurité, ou `null`. */
  projectedStockoutDate: string | null;
  /** Vrai si la rupture est dans l'horizon (26 semaines par défaut). */
  signal: boolean;
  /** Solde projeté par semaine. */
  projection: { week: string; balance: number }[];
}

/** Ajoute `n` semaines à une date `AAAA-MM-JJ`. */
export function addWeeks(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 7 * n);
  return d.toISOString().slice(0, 10);
}

/** Calcule la couverture et la rupture projetée d'un DIN. */
export function computeCoverage(input: ForecastInput): ForecastResult {
  const horizon = input.horizonWeeks ?? 26;
  const safety = input.safetyStock ?? 0;
  const avg = input.sales13Weeks / 13;
  let balance = input.available;
  let stockout: string | null = null;
  let coverWeeks: number | null = null;
  const projection: { week: string; balance: number }[] = [];
  // Projection jusqu'à deux fois l'horizon (couverture au-delà de l'horizon comprise).
  for (let w = 1; w <= horizon * 2; w++) {
    const week = addWeeks(input.weekStart, w - 1);
    const demand = (input.demandByWeek[week] ?? avg) + (w === 1 ? input.backordered : 0);
    const start = balance + (input.receiptsByWeek[week] ?? 0);
    balance = start - demand;
    projection.push({ week, balance: Math.round(balance * 100) / 100 });
    if (balance < safety && stockout === null) {
      stockout = week;
      // Fraction de la semaine couverte par le solde de début.
      const frac = demand > 0 ? Math.max(0, Math.min(1, (start - safety) / demand)) : 0;
      coverWeeks = w - 1 + frac;
    }
  }
  return {
    weeklyDemand: Math.round(avg * 100) / 100,
    weeksOfCover: Math.round((coverWeeks ?? horizon * 2) * 100) / 100,
    projectedStockoutDate: stockout,
    signal: stockout !== null && stockout <= addWeeks(input.weekStart, horizon),
    projection,
  };
}
