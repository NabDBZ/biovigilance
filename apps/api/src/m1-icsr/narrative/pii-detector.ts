/**
 * Détecteur de PII dans le récit (lot M1-24 ; H.1 « sans nom ni coordonnées », spec §5) : motifs
 * génériques (courriel, téléphone nord-américain, code postal canadien, numéro d'assurance
 * maladie du Québec, numéro d'assurance sociale, mention d'une date de naissance) et valeurs PII
 * connues du cas (noms et coordonnées du déclarant, déchiffrés pour la seule comparaison).
 *
 * Les constats ne portent **jamais** la valeur trouvée : seulement sa nature et sa position.
 *
 * @packageDocumentation
 */

/** Nature d'une PII détectée. */
export type NarrativePiiKind =
  | 'email'
  | 'phone'
  | 'postal_code'
  | 'health_card'
  | 'social_insurance'
  | 'date_of_birth'
  | 'known_identifier';

/** Constat (sans la valeur). */
export interface NarrativePiiFinding {
  kind: NarrativePiiKind;
  start: number;
  end: number;
}

const PATTERNS: readonly [NarrativePiiKind, RegExp][] = [
  ['email', /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi],
  ['phone', /(?<!\d)(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?!\d)/g],
  ['phone', /(?<![\d-])\d{3}-\d{4}(?![\d-])/g],
  ['postal_code', /\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][ -]?\d[ABCEGHJ-NPRSTV-Z]\d\b/gi],
  ['health_card', /\b[A-Z]{4}[ -]?\d{4}[ -]?\d{4}\b/g],
  ['social_insurance', /(?<!\d)\d{3}[ -]\d{3}[ -]\d{3}(?!\d)/g],
  ['date_of_birth', /\b(?:born on|date of birth|d\.?o\.?b\.?|n[ée]e? le|date de naissance)\b/gi],
];

/** Valeur PII connue trop courte pour être cherchée sans faux positifs. */
export const KNOWN_IDENTIFIER_MIN_LENGTH = 3;

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Détecte les PII d'un texte : motifs génériques et valeurs connues du cas (insensible à la
 * casse et aux accents). Les constats sont triés par position.
 */
export function detectNarrativePii(
  text: string,
  known: readonly (string | undefined)[] = [],
): NarrativePiiFinding[] {
  const out: NarrativePiiFinding[] = [];
  for (const [kind, re] of PATTERNS) {
    for (const m of text.matchAll(re)) {
      out.push({ kind, start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
    }
  }
  const hay = norm(text);
  for (const value of known) {
    // Chaque mot d'un nom est cherché séparément (un prénom seul identifie aussi).
    for (const part of (value ?? '').split(/[\s,;]+/)) {
      const needle = norm(part.trim());
      if (needle.length < KNOWN_IDENTIFIER_MIN_LENGTH) continue;
      for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) {
        const before = hay[i - 1];
        const after = hay[i + needle.length];
        const boundary = (c: string | undefined) => c === undefined || !/[a-z0-9]/.test(c);
        if (boundary(before) && boundary(after)) {
          out.push({ kind: 'known_identifier', start: i, end: i + needle.length });
        }
      }
    }
  }
  // Un constat inclus dans un autre (ex. « 555-0100 » dans « (514) 555-0100 ») n'est gardé qu'une fois.
  const sorted = out.sort((a, b) => a.start - b.start || b.end - a.end);
  return sorted.filter(
    (f, i) => !sorted.some((g, j) => j < i && g.start <= f.start && g.end >= f.end),
  );
}

/** Forme sans PII d'un constat (`kind@start-end`), pour les détails d'erreur et l'audit. */
export const findingRef = (f: NarrativePiiFinding) => `${f.kind}@${f.start}-${f.end}`;
