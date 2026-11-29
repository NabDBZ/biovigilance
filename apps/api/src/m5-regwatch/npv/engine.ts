/**
 * Moteur de VAN de M5 (lot M5-30 ; spec §3.6, P6), derrière l'interface {@link NpvEngine}.
 *
 * **Provenance.** La spec demande un port exact de `roi2/model_d.py` validé par les valeurs de
 * contrôle de `roi2/model_d.json`. Ces fichiers de Biomed **ne sont pas dans le dépôt** : le moteur
 * {@link ModelDEngine} est écrit à partir de la description du §3.6 et testé sur des valeurs
 * **synthétiques calculées à la main**. Les **valeurs de contrôle de Biomed sont à importer**
 * (`model_d.json`, lot M5-29/M5-30) : tant qu'elles manquent, le moteur ne porte pas la mention
 * « port validé » ({@link ModelDEngine.validated} = `false`). Aucun paramètre financier de Biomed
 * n'est codé ici : revenus, lancements et paramètres de scénario viennent de la configuration.
 *
 * Algorithme (§3.6) — pour chaque produit et chaque mois `mi` = 0…119 (`M` = mi + 1,
 * année = 2027 + ⌊mi/12⌋, `k` = M − mois de lancement) :
 * `niveau = rev × share_f × price_f × (1 − érosion)^((k/12) − 4,5) / 12` ; revenu = niveau ×
 * rampe(k), rampe = interpolation linéaire de (0 ; 0), (12 ; 2/3), (18 ; 0,85), (30 ; 1), 1 au-delà,
 * 0 si k < 0. Par année : coût = revenu × supply ; vente = revenu × selling ; frais fixes si
 * année ≥ fixed_start ; investissement = plateforme + upfront (1re année) + dev ;
 * BAIIA = revenu − coût − vente − fixes ; flux = BAIIA − investissement ;
 * VAN = Σ flux / (1 + disc)^(année − 2027 + 0,5) ; creux = minimum du cumul ;
 * récupération = 1re année > 2028 où le cumul est positif.
 *
 * Défaut connu du modèle (R2 §2) : l'érosion est comptée depuis le lancement, si bien qu'un
 * retard sous-estime son coût. La variante {@link R2VariantEngine} (érosion au calendrier, impôts,
 * fonds de roulement) est derrière `M5_NPV_R2_VARIANT` (défaut : désactivée, QO-67).
 *
 * @packageDocumentation
 */

/** Première année du modèle (M1 = janvier 2027). */
export const MODEL_START_YEAR = 2027;
/** Horizon : 120 mois. */
export const MODEL_MONTHS = 120;

/** Produit modélisé. */
export interface NpvProduct {
  key: string;
  /** Revenu à maturité (M$). */
  revMaturity: number;
  /** Mois de lancement (M1 = janvier 2027). */
  launchMonth: number;
  /** Mois de lancement de référence (variante R2 : érosion au calendrier). */
  referenceLaunchMonth?: number;
}

/** Paramètres d'un scénario (noms de `model_d.py`). */
export interface NpvScenarioParams {
  share_f: number;
  supply: number;
  selling: number;
  fixed: number;
  upfront: number;
  platform: Record<number, number>;
  dev: Record<number, number>;
  erosion: number;
  price_f: number;
  disc: number;
  fixed_start: number;
}

/** Ligne annuelle. */
export interface NpvYearRow {
  year: number;
  revenue: number;
  cost: number;
  selling: number;
  fixed: number;
  investment: number;
  ebitda: number;
  flow: number;
  cumulative: number;
}

/** Résultat d'une exécution. */
export interface NpvResult {
  rows: NpvYearRow[];
  npv: number;
  trough: number;
  paybackYear: number | null;
  ebitdaByYear: Record<number, number>;
}

/** Moteur de VAN. */
export interface NpvEngine {
  /** Version du moteur (consignée dans chaque `M5NpvRun`). */
  readonly version: string;
  /** Vrai si les valeurs de contrôle de Biomed ont été reproduites. */
  readonly validated: boolean;
  run(products: readonly NpvProduct[], params: NpvScenarioParams): NpvResult;
}

/** Rampe de montée en charge (§3.6). */
export function ramp(k: number): number {
  if (k < 0) return 0;
  const pts: [number, number][] = [
    [0, 0],
    [12, 2 / 3],
    [18, 0.85],
    [30, 1],
  ];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1] as [number, number];
    const [x1, y1] = pts[i] as [number, number];
    if (k <= x1) return y0 + ((y1 - y0) * (k - x0)) / (x1 - x0);
  }
  return 1;
}

/** Arrondi au demi pair (comme `round()` de Python), à `digits` décimales. */
export function roundHalfEven(x: number, digits = 1): number {
  const f = 10 ** digits;
  const v = x * f;
  const r = Math.round(v);
  const diff = Math.abs(v - Math.trunc(v));
  if (Math.abs(diff - 0.5) < 1e-9) {
    const floor = Math.floor(v);
    return (floor % 2 === 0 ? floor : floor + 1) / f;
  }
  return r / f;
}

function aggregate(
  monthly: (mi: number) => number,
  params: NpvScenarioParams,
  yearly?: (year: number, revenue: number, ebitda: number) => number,
): NpvResult {
  const years = MODEL_MONTHS / 12;
  const rows: NpvYearRow[] = [];
  let cumulative = 0;
  let npv = 0;
  let trough = 0;
  let paybackYear: number | null = null;
  const ebitdaByYear: Record<number, number> = {};
  for (let y = 0; y < years; y++) {
    const year = MODEL_START_YEAR + y;
    let revenue = 0;
    for (let m = 0; m < 12; m++) revenue += monthly(y * 12 + m);
    const cost = revenue * params.supply;
    const selling = revenue * params.selling;
    const fixed = year >= params.fixed_start ? params.fixed : 0;
    const investment =
      (params.platform[year] ?? 0) +
      (year === MODEL_START_YEAR ? params.upfront : 0) +
      (params.dev[year] ?? 0);
    const ebitda = revenue - cost - selling - fixed;
    const flow = yearly ? yearly(year, revenue, ebitda) - investment : ebitda - investment;
    cumulative += flow;
    trough = Math.min(trough, cumulative);
    if (paybackYear === null && year > MODEL_START_YEAR + 1 && cumulative > 0) paybackYear = year;
    npv += flow / (1 + params.disc) ** (year - MODEL_START_YEAR + 0.5);
    ebitdaByYear[year] = ebitda;
    rows.push({ year, revenue, cost, selling, fixed, investment, ebitda, flow, cumulative });
  }
  return { rows, npv, trough, paybackYear, ebitdaByYear };
}

/** Moteur `model_d` (description du §3.6 ; port non encore validé contre `model_d.json`). */
export class ModelDEngine implements NpvEngine {
  readonly version = 'model_d.ts@spec-3.6';
  /** Les valeurs de contrôle de Biomed (`model_d.json`) sont à importer. */
  readonly validated = false;

  run(products: readonly NpvProduct[], p: NpvScenarioParams): NpvResult {
    return aggregate((mi) => {
      const M = mi + 1;
      let rev = 0;
      for (const prod of products) {
        const k = M - prod.launchMonth;
        const level =
          (prod.revMaturity * p.share_f * p.price_f * (1 - p.erosion) ** (k / 12 - 4.5)) / 12;
        rev += level * ramp(k);
      }
      return rev;
    }, p);
  }
}

/** Paramètres propres à la variante R2 (à fournir par la direction financière, QO-67). */
export interface R2VariantParams {
  taxRate: number;
  /** Fonds de roulement : part du revenu de l'année immobilisée (variation annuelle). */
  workingCapitalPct: number;
}

/**
 * Variante R2 (flag `M5_NPV_R2_VARIANT`) : érosion au calendrier (depuis le lancement **de
 * référence**), impôt sur le BAIIA positif, variation du fonds de roulement. Paramètres requis ;
 * aucune valeur par défaut (à confirmer par la direction financière).
 */
export class R2VariantEngine implements NpvEngine {
  readonly version = 'r2_variant.ts@spec-3.6';
  readonly validated = false;

  constructor(private readonly r2: R2VariantParams) {}

  run(products: readonly NpvProduct[], p: NpvScenarioParams): NpvResult {
    let prevRevenue = 0;
    return aggregate(
      (mi) => {
        const M = mi + 1;
        let rev = 0;
        for (const prod of products) {
          const k = M - prod.launchMonth;
          const kCal = M - (prod.referenceLaunchMonth ?? prod.launchMonth);
          const level =
            (prod.revMaturity * p.share_f * p.price_f * (1 - p.erosion) ** (kCal / 12 - 4.5)) / 12;
          rev += level * ramp(k);
        }
        return rev;
      },
      p,
      (_year, revenue, ebitda) => {
        const tax = Math.max(0, ebitda) * this.r2.taxRate;
        const wc = (revenue - prevRevenue) * this.r2.workingCapitalPct;
        prevRevenue = revenue;
        return ebitda - tax - wc;
      },
    );
  }
}
