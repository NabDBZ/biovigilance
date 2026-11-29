/**
 * Méthodes d'évaluation de la causalité (lot M1-23 ; spec §3.1 étape 9 : OMS-UMC par défaut,
 * Naranjo, introspection globale ; G.k.9.i.2.r) et règle **prudente** de « possibilité
 * raisonnable de lien causal » (REQ-M1-008, E2D(R1) §4.5-4.6) :
 * - OMS-UMC : « certain », « probable/likely » et « possible » ⇒ oui ; « unlikely » ⇒ non ;
 *   « conditional/unclassified » et « unassessable/unclassifiable » ⇒ **oui** (le lien ne peut
 *   pas être exclu : valeur prudente) ;
 * - Naranjo (10 questions, score −4 à 13) : ≥ 9 « definite », 5-8 « probable », 1-4 « possible »
 *   ⇒ oui ; ≤ 0 « doubtful » ⇒ non ;
 * - opinion du déclarant (`reporter_opinion`) : seul « not related » vaut non ; elle est
 *   respectée (REQ-M1-008) et une évaluation de Biomed ne peut pas l'annuler pour la
 *   déclarabilité ;
 * - introspection globale ou autre : la possibilité raisonnable est saisie ; à défaut, oui.
 *
 * Un évaluateur peut toujours retenir « oui » quand la méthode donne « non » (plus prudent),
 * jamais l'inverse.
 *
 * @packageDocumentation
 */

/** Catégories OMS-UMC (WHO-UMC causality assessment system). */
export const WHO_UMC_CATEGORIES = [
  'certain',
  'probable_likely',
  'possible',
  'unlikely',
  'conditional_unclassified',
  'unassessable_unclassifiable',
] as const;
/** Catégorie OMS-UMC. */
export type WhoUmcCategory = (typeof WHO_UMC_CATEGORIES)[number];

/** Possibilité raisonnable selon une catégorie OMS-UMC (prudente pour les non classables). */
export function whoUmcReasonablePossibility(c: WhoUmcCategory): boolean {
  return c !== 'unlikely';
}

/** Critères OMS-UMC renseignés par l'évaluateur (aide à la catégorie). */
export interface WhoUmcCriteria {
  /** Relation temporelle plausible avec la prise. */
  plausibleTimeRelationship: boolean | 'improbable';
  /** L'événement peut s'expliquer par la maladie ou d'autres médicaments. */
  alternativeExplanation: 'none' | 'unlikely' | 'possible' | 'plausible';
  dechallenge: 'positive' | 'negative' | 'unknown' | 'na';
  rechallenge: 'positive' | 'negative' | 'unknown' | 'na';
  /** Événement pharmacologiquement ou phénoménologiquement définitif. */
  definitive?: boolean;
  /** Données supplémentaires indispensables, en cours d'examen. */
  moreDataPending?: boolean;
  /** Informations insuffisantes ou contradictoires, non vérifiables. */
  insufficientInformation?: boolean;
}

/**
 * Catégorie OMS-UMC suggérée par les critères (aide à la décision ; l'évaluateur décide). En cas
 * de doute, la catégorie suggérée est la moins exclusive.
 */
export function suggestWhoUmc(c: WhoUmcCriteria): WhoUmcCategory {
  if (c.insufficientInformation) return 'unassessable_unclassifiable';
  if (c.moreDataPending) return 'conditional_unclassified';
  if (c.plausibleTimeRelationship === 'improbable' && c.alternativeExplanation === 'plausible') {
    return 'unlikely';
  }
  if (c.plausibleTimeRelationship !== true) return 'possible';
  const noOther = c.alternativeExplanation === 'none' || c.alternativeExplanation === 'unlikely';
  if (
    noOther &&
    c.alternativeExplanation === 'none' &&
    c.dechallenge === 'positive' &&
    (c.rechallenge === 'positive' || c.definitive)
  ) {
    return 'certain';
  }
  if (noOther && c.dechallenge === 'positive') return 'probable_likely';
  return 'possible';
}

/** Réponse à une question de Naranjo. */
export type NaranjoAnswer = 'yes' | 'no' | 'unknown';

/** Points de Naranjo par question : [oui, non, ne sait pas] (Naranjo et coll., 1981). */
export const NARANJO_POINTS: readonly (readonly [number, number, number])[] = [
  [1, 0, 0], // 1. Rapports concluants antérieurs sur cette réaction
  [2, -1, 0], // 2. Survenue après l'administration du médicament
  [1, 0, 0], // 3. Amélioration à l'arrêt ou avec un antagoniste
  [2, -1, 0], // 4. Réapparition à la réadministration
  [-1, 2, 0], // 5. Autres causes possibles
  [-1, 1, 0], // 6. Réapparition avec un placebo
  [1, 0, 0], // 7. Concentrations toxiques mesurées
  [1, 0, 0], // 8. Relation dose-effet
  [1, 0, 0], // 9. Réaction semblable antérieure au même médicament ou à un analogue
  [1, 0, 0], // 10. Confirmation par une preuve objective
];

/** Catégorie de Naranjo. */
export type NaranjoCategory = 'definite' | 'probable' | 'possible' | 'doubtful';

/** Score et catégorie de Naranjo (10 réponses exigées). */
export function naranjoScore(answers: readonly NaranjoAnswer[]): {
  score: number;
  category: NaranjoCategory;
} {
  if (answers.length !== NARANJO_POINTS.length) {
    throw new RangeError('Naranjo : 10 réponses attendues');
  }
  const score = answers.reduce((sum, a, i) => {
    const pts = NARANJO_POINTS[i] as readonly [number, number, number];
    return sum + (a === 'yes' ? pts[0] : a === 'no' ? pts[1] : pts[2]);
  }, 0);
  const category: NaranjoCategory =
    score >= 9 ? 'definite' : score >= 5 ? 'probable' : score >= 1 ? 'possible' : 'doubtful';
  return { score, category };
}

/** Possibilité raisonnable selon une catégorie de Naranjo. */
export const naranjoReasonablePossibility = (c: NaranjoCategory) => c !== 'doubtful';

/** Opinion du déclarant (G.k.9.i.2.r.3 lorsque la source est le déclarant). */
export const REPORTER_OPINIONS = ['related', 'not_related', 'unknown'] as const;
/** Opinion du déclarant. */
export type ReporterOpinion = (typeof REPORTER_OPINIONS)[number];
