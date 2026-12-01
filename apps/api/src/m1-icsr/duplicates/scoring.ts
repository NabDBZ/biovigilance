/**
 * Détection de doublons (lot M1-18, REQ-M1-016) : faits comparables extraits d'un cas (index
 * aveugles HMAC pour les champs à PII, jamais de PII en clair), blocage, score pondéré et règles
 * déclenchées. Fonctions pures : la précision et le rappel se mesurent sur des paires synthétiques.
 *
 * @packageDocumentation
 */
import type { CaseRecord, VersionSections } from '../store/model.js';

/** Identifiant externe comparable (numéro AER, numéro de cas partenaire, DOI…). */
export interface DuplicateIdentifier {
  kind: 'aer' | 'worldwide' | 'partner' | 'doi';
  value: string;
}

/** Faits comparables d'un cas (aucune PII en clair). */
export interface DuplicateFacts {
  initialsHmac?: string;
  birthDateHmac?: string;
  reporterHmac?: string;
  sex?: string;
  ageYears?: number;
  productIds: string[];
  ptCodes: number[];
  /** Premier début de réaction (AAAA-MM-JJ). */
  onsetDate?: string;
  identifiers: DuplicateIdentifier[];
}

/** Règles et poids (somme plafonnée à 100). */
export const DUPLICATE_RULES = {
  id_aer: 100,
  id_worldwide: 100,
  id_partner: 90,
  id_doi: 35,
  patient_initials: 20,
  patient_birthdate: 25,
  reporter: 5,
  sex: 5,
  age: 5,
  product: 15,
  pt: 15,
  onset: 15,
} as const;
/** Code de règle. */
export type DuplicateRule = keyof typeof DUPLICATE_RULES;

/** Seuil de mise en revue (valeur prudente : un candidat à revoir vaut mieux qu'un doublon manqué). */
export const DUPLICATE_REVIEW_THRESHOLD = 50;

/** Résultat d'une comparaison. */
export interface DuplicateScore {
  score: number;
  ruleHits: DuplicateRule[];
}

const common = <T>(a: readonly T[], b: readonly T[]) => a.some((x) => b.includes(x));

/**
 * Blocage : deux cas ne se comparent que s'ils partagent un identifiant, un index aveugle du
 * patient ou (produit et réaction). Évite les comparaisons sans signification.
 */
export function blocks(a: DuplicateFacts, b: DuplicateFacts): boolean {
  if (
    a.identifiers.some((x) => b.identifiers.some((y) => y.kind === x.kind && y.value === x.value))
  )
    return true;
  if (a.initialsHmac && a.initialsHmac === b.initialsHmac) return true;
  if (a.birthDateHmac && a.birthDateHmac === b.birthDateHmac) return true;
  return common(a.productIds, b.productIds) && common(a.ptCodes, b.ptCodes);
}

/** Score de similitude (0 à 100) et règles déclenchées. */
export function scoreFacts(a: DuplicateFacts, b: DuplicateFacts): DuplicateScore {
  const hits: DuplicateRule[] = [];
  const id = (kind: DuplicateIdentifier['kind']) =>
    a.identifiers.some(
      (x) => x.kind === kind && b.identifiers.some((y) => y.kind === kind && y.value === x.value),
    );
  if (id('aer')) hits.push('id_aer');
  if (id('worldwide')) hits.push('id_worldwide');
  if (id('partner')) hits.push('id_partner');
  if (id('doi')) hits.push('id_doi');
  if (a.initialsHmac && a.initialsHmac === b.initialsHmac) hits.push('patient_initials');
  if (a.birthDateHmac && a.birthDateHmac === b.birthDateHmac) hits.push('patient_birthdate');
  if (a.reporterHmac && a.reporterHmac === b.reporterHmac) hits.push('reporter');
  if (a.sex && a.sex !== 'unknown' && a.sex === b.sex) hits.push('sex');
  if (
    a.ageYears !== undefined &&
    b.ageYears !== undefined &&
    Math.abs(a.ageYears - b.ageYears) <= 1
  )
    hits.push('age');
  if (common(a.productIds, b.productIds)) hits.push('product');
  if (common(a.ptCodes, b.ptCodes)) hits.push('pt');
  if (a.onsetDate && a.onsetDate === b.onsetDate) hits.push('onset');
  const score = Math.min(
    100,
    hits.reduce((n, r) => n + DUPLICATE_RULES[r], 0),
  );
  return { score, ruleHits: hits };
}

/** Faits d'un cas (version courante). */
export function factsOfCase(c: CaseRecord, s: VersionSections): DuplicateFacts {
  const years = (() => {
    const a = s.patient?.ageAtOnset;
    if (!a) return undefined;
    const f: Record<string, number> = {
      year: 1,
      month: 1 / 12,
      week: 1 / 52,
      day: 1 / 365,
      decade: 10,
    };
    return Math.round(a.value * (f[a.unit] ?? 1));
  })();
  const onset = s.reactions
    .map((r) => r.startDate)
    .filter((d): d is string => Boolean(d))
    .sort()[0];
  const identifiers: DuplicateIdentifier[] = [];
  if (c.cvAerNumber) identifiers.push({ kind: 'aer', value: c.cvAerNumber });
  if (c.worldwideUid !== c.safetyReportId)
    identifiers.push({ kind: 'worldwide', value: c.worldwideUid });
  for (const l of s.literatureRefs)
    if (l.doi) identifiers.push({ kind: 'doi', value: l.doi.toLowerCase() });
  const primary = s.reporters.find((r) => r.isPrimaryForRegulatory) ?? s.reporters[0];
  return {
    ...(s.patient?.initialsHmac ? { initialsHmac: s.patient.initialsHmac } : {}),
    ...(s.patient?.birthDateHmac ? { birthDateHmac: s.patient.birthDateHmac } : {}),
    ...(primary?.nameHmac ? { reporterHmac: primary.nameHmac } : {}),
    ...(s.patient?.sex ? { sex: s.patient.sex } : {}),
    ...(years !== undefined ? { ageYears: years } : {}),
    productIds: s.products
      .map((p) => p.productId)
      .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    ptCodes: [...new Set(s.reactions.map((r) => r.ptCode))],
    ...(onset ? { onsetDate: onset } : {}),
    identifiers,
  };
}
