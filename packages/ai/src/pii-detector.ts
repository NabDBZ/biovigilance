/**
 * Détection **prudente** de renseignements personnels dans un texte destiné au modèle (IA-01 §8 ;
 * QO-IA-03 : l'âge ou les initiales d'un patient dans un article sont traités comme PII).
 *
 * Heuristiques FR et EN, orientées vers le **patient individuel** (« a 45-year-old woman »,
 * « patiente de 45 ans », « patient J.D. », « initiales : JD ») plutôt que vers les populations
 * (« patients 65 years of age and older ») ; un faux positif bloque l'envoi (valeur prudente), un
 * relecteur peut alors décocher la source. S'y ajoutent les motifs du journal sans PII de
 * `@biovigil/security` (courriel, téléphone, NAS).
 *
 * Les constats ne contiennent **jamais** la valeur trouvée : seulement le champ et la nature.
 *
 * @packageDocumentation
 */
import { scrubText } from '@biovigil/security';

/** Nature d'un renseignement personnel détecté. */
export const PII_FINDING_KINDS = [
  'age',
  'initials',
  'name_title',
  'birth_date',
  'health_number',
  'contact',
] as const;
/** Nature d'un renseignement personnel détecté. */
export type PiiFindingKind = (typeof PII_FINDING_KINDS)[number];

/** Constat (sans la valeur). */
export interface PiiFinding {
  /** Chemin du champ (ex. `items[2].text`). */
  path: string;
  kind: PiiFindingKind;
}

/** Après « âgé de N », ce qui marque une population (plage, comparaison) plutôt qu'un patient. */
const POPULATION_TAIL = String.raw`(?!\s*(?:to|-|–|à|and|or|et|ou|\+|<|>|years?\s+(?:and|or)\s+(?:older|over|above|younger|under)|ans\s+(?:et|ou)\s+(?:plus|moins)))`;

/** Hors lettre (y compris accentuée) : `\b` ne connaît pas les lettres accentuées. */
const NL_BEFORE = String.raw`(?<![A-Za-zÀ-ÿ])`;
const NL_AFTER = String.raw`(?![A-Za-zÀ-ÿ])`;
/**
 * Personne **au singulier** (FR) : les pluriels (« patients de 65 ans et plus », « adultes de 18
 * à 64 ans ») désignent une population et ne sont pas visés.
 */
const FR_PERSON = String.raw`(?:patiente?|homme|femme|enfant|nourrisson|b[ée]b[ée]|adolescente?|gar[çc]on|fillette|fille|sujet|individu)`;

const PATTERNS: readonly { kind: PiiFindingKind; re: RegExp }[] = [
  // « 45-year-old », « 3-month-old », « 45 year old », « 60-yr-old »
  {
    kind: 'age',
    re: /\b\d{1,3}[- ](?:years?|months?|weeks?|days?|yrs?|mos?|wks?)[- ]old\b/i,
  },
  // « aged 45 », « âgée de 45 ans », « agee de 45 ans » (hors plages « aged 18 to 65 »)
  {
    kind: 'age',
    re: new RegExp(
      String.raw`${NL_BEFORE}(?:aged|[âa]g[ée]e?s?\s+de)\s+\d{1,3}(?!\d)${POPULATION_TAIL}`,
      'iu',
    ),
  },
  // « la patiente de 45 ans », « un patient âgé de 72 ans », « nourrisson de 3 mois »,
  // « garcon de 12 ans » : personne au singulier, avec ou sans article, avec ou sans accent.
  {
    kind: 'age',
    re: new RegExp(
      String.raw`${NL_BEFORE}${FR_PERSON}${NL_AFTER}\s*,?\s+(?:[âa]g[ée]e?\s+)?de\s+\d{1,3}\s+(?:ans?|mois|semaines?|jours?)${NL_AFTER}(?!\s+(?:et|ou)\s+(?:plus|moins))`,
      'iu',
    ),
  },
  // « age: 45 », « âge = 45 »
  { kind: 'age', re: /\b(?:age|âge)\s*[:=]\s*\d{1,3}\b/i },
  // « 45 y/o », « 45yo », « 45 y.o. », « M/45 », « 45/F »
  { kind: 'age', re: /\b\d{1,3}\s?(?:y\/o|y\.\s?o\.?|yo)(?![A-Za-z])/i },
  { kind: 'age', re: /\b[MF]\s?\/\s?\d{1,3}\b|\b\d{1,3}\s?\/\s?[MF]\b/ },
  // « patient J.D. », « Patient JD », « case A.B. », « sujet K.L. »
  {
    kind: 'initials',
    re: /\b(?:[Pp]atiente?|[Pp]t|[Cc]ase|[Cc]as|[Ss]ubject|[Ss]ujet)\s*[:#]?\s*[A-Z]\.?\s?[A-Z]\.?(?:\s?[A-Z]\.)?(?=[\s,;:)]|$)/,
  },
  // « initials: JD », « initiales J.D. »
  { kind: 'initials', re: /\b(?:[Ii]nitials?|[Ii]nitiales?)\s*[:=]?\s*[A-Z]\.?\s?[A-Z]?\.?/ },
  // Initiales pointées isolées « J.D. » (hors sigles courants)
  {
    kind: 'initials',
    re: /(?<![\w.])(?!(?:U\.S\.(?:A\.|P\.)?|U\.K\.|E\.U\.|N\.B\.|P\.S\.|A\.D\.|B\.C\.)(?![A-Z]))[A-Z]\.\s?[A-Z]\.(?:\s?[A-Z]\.)?(?![\w])/,
  },
  // « Mr. Smith », « Mme Tremblay »
  { kind: 'name_title', re: /\b(?:Mr|Mrs|Ms|Mme|Mlle)\.?\s+[A-Z]/ },
  { kind: 'birth_date', re: /\b(?:DOB|date of birth|born on|date de naissance|née?\s+le)\b/i },
  // Numéro d'assurance maladie du Québec (4 lettres, 8 chiffres)
  { kind: 'health_number', re: /\b[A-Z]{4}\s?\d{4}\s?\d{4}\b/ },
];

/** Natures de PII trouvées dans un texte (sans les valeurs). */
export function detectPiiKinds(text: string): PiiFindingKind[] {
  const kinds = new Set<PiiFindingKind>();
  for (const { kind, re } of PATTERNS) if (re.test(text)) kinds.add(kind);
  if (scrubText(text) !== text) kinds.add('contact');
  return [...kinds];
}

/** Détecteur de PII injectable (pour remplacer ou compléter les heuristiques). */
export interface PiiDetector {
  detect(fields: readonly { path: string; text: string }[]): PiiFinding[];
}

/** Détecteur par défaut (heuristiques FR/EN ci-dessus). */
export const heuristicPiiDetector: PiiDetector = {
  detect(fields) {
    return fields.flatMap((f) => detectPiiKinds(f.text).map((kind) => ({ path: f.path, kind })));
  },
};
