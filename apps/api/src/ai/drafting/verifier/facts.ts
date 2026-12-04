/**
 * Extraction **déterministe** des faits vérifiables d'un texte (IA-01 §5.3 point 4) : dates,
 * doses, nombres (en chiffres ou en lettres, FR et EN) et identifiants alphanumériques (`CYP3A4`,
 * `COVID-19`). Le vérificateur exige que chaque fait d'une phrase proposée par le modèle figure
 * dans les passages qu'elle cite ou dans les agrégats fournis.
 *
 * Principes (valeur prudente) :
 * - un fait ambigu reçoit **toutes** ses lectures possibles (`1,234` = 1234 ou 1,234 ; `03/04/2025`
 *   = 3 avril ou 4 mars) ; il est justifié si l'une d'elles l'est, et les sources sont lues avec
 *   la même règle (symétrie) ;
 * - une date au mois près (`January 2025`) est justifiée par une date complète du même mois ; une
 *   date au jour près n'est jamais justifiée par un mois seul ;
 * - une dose n'est justifiée que par la **même valeur dans la même unité** ;
 * - les mots « one », « un », « une » ne sont pas lus comme des nombres (articles et pronoms).
 *
 * @packageDocumentation
 */

/** Fait vérifiable d'un texte. */
export type Fact =
  | { kind: 'date'; raw: string; candidates: string[] }
  | { kind: 'dose'; raw: string; values: string[]; unit: string }
  | { kind: 'number'; raw: string; values: string[] }
  | { kind: 'code'; raw: string; value: string };

// ───────────────────────────── Lexique ─────────────────────────────

/** Mois (FR, EN, abréviations) → numéro. */
export const MONTHS: Readonly<Record<string, number>> = {
  january: 1,
  jan: 1,
  janvier: 1,
  janv: 1,
  february: 2,
  feb: 2,
  février: 2,
  fevrier: 2,
  févr: 2,
  fevr: 2,
  march: 3,
  mar: 3,
  mars: 3,
  april: 4,
  apr: 4,
  avril: 4,
  avr: 4,
  may: 5,
  mai: 5,
  june: 6,
  jun: 6,
  juin: 6,
  july: 7,
  jul: 7,
  juillet: 7,
  juil: 7,
  august: 8,
  aug: 8,
  août: 8,
  aout: 8,
  september: 9,
  sep: 9,
  sept: 9,
  septembre: 9,
  october: 10,
  oct: 10,
  octobre: 10,
  november: 11,
  nov: 11,
  novembre: 11,
  december: 12,
  dec: 12,
  décembre: 12,
  decembre: 12,
  déc: 12,
};

/** Nombres en lettres (FR, EN) ; « one », « un », « une » exclus. */
export const NUMBER_WORDS: Readonly<Record<string, number>> = {
  zero: 0,
  zéro: 0,
  two: 2,
  deux: 2,
  three: 3,
  trois: 3,
  four: 4,
  quatre: 4,
  five: 5,
  cinq: 5,
  six: 6,
  seven: 7,
  sept: 7,
  eight: 8,
  huit: 8,
  nine: 9,
  neuf: 9,
  ten: 10,
  dix: 10,
  eleven: 11,
  onze: 11,
  twelve: 12,
  douze: 12,
  dozen: 12,
  douzaine: 12,
  thirteen: 13,
  treize: 13,
  fourteen: 14,
  quatorze: 14,
  fifteen: 15,
  quinze: 15,
  sixteen: 16,
  seize: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  vingt: 20,
  thirty: 30,
  trente: 30,
  forty: 40,
  quarante: 40,
  fifty: 50,
  cinquante: 50,
  sixty: 60,
  soixante: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
  cent: 100,
  thousand: 1000,
  mille: 1000,
  million: 1_000_000,
  twice: 2,
  double: 2,
  triple: 3,
  half: 0.5,
  moitié: 0.5,
};

/** Unités de dose → forme canonique (les plus longues d'abord dans le motif). */
export const DOSE_UNITS: Readonly<Record<string, string>> = {
  'mg/kg/day': 'mg/kg/day',
  'mg/kg/d': 'mg/kg/day',
  'mg/kg/jour': 'mg/kg/day',
  'mg/kg/j': 'mg/kg/day',
  'mg/kg': 'mg/kg',
  'mg/m2': 'mg/m2',
  'mg/m²': 'mg/m2',
  'mg/day': 'mg/day',
  'mg/d': 'mg/day',
  'mg/jour': 'mg/day',
  'mg/j': 'mg/day',
  'mg/ml': 'mg/ml',
  'mcg/kg': 'mcg/kg',
  'µg/kg': 'mcg/kg',
  'μg/kg': 'mcg/kg',
  mcg: 'mcg',
  µg: 'mcg',
  μg: 'mcg',
  ug: 'mcg',
  mg: 'mg',
  g: 'g',
  kg: 'kg',
  ml: 'ml',
  l: 'l',
  iu: 'iu',
  ui: 'iu',
  units: 'units',
  unités: 'units',
  unites: 'units',
  mmol: 'mmol',
  meq: 'meq',
};

// ───────────────────────────── Outils ─────────────────────────────

const L = String.raw`\p{L}`;
const LN = String.raw`[\p{L}\p{N}]`;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const alt = (keys: readonly string[]) =>
  [...keys]
    .sort((a, b) => b.length - a.length)
    .map(esc)
    .join('|');

const MONTH_ALT = alt(Object.keys(MONTHS));
const UNIT_ALT = alt(Object.keys(DOSE_UNITS));
const WORD_ALT = alt(Object.keys(NUMBER_WORDS));

/** Nombre écrit en chiffres (groupes de milliers par espace, virgule ou point ; décimales). */
const NUM = String.raw`\d{1,3}(?:[ ,.]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?`;

/** Espaces typographiques ramenés à l'espace simple (avant toute extraction). */
export function normalizeSpaces(text: string): string {
  return text.replace(/[\u00A0\u202F\u2007\u2009\u200A]/g, ' ');
}

/** Nombre canonique (`0.10` → `0.1`), ou `undefined`. */
function canon(s: string): string | undefined {
  const n = Number(s);
  return Number.isFinite(n) ? String(n) : undefined;
}

/** Lectures possibles d'un nombre écrit en chiffres. */
export function numberCandidates(raw: string): string[] {
  const s = raw.trim();
  const out = new Set<string>();
  const add = (v: string | undefined) => v !== undefined && out.add(v);
  if (/^\d+$/.test(s)) {
    add(canon(s));
  } else if (/^\d{1,3}(?: \d{3})+(?:[.,]\d+)?$/.test(s)) {
    // Milliers séparés par des espaces (usage français) ; décimale par virgule ou point.
    add(canon(s.replace(/ /g, '').replace(',', '.')));
  } else if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(s)) {
    // `1,234` (milliers EN) ou `1,234` (décimale FR) si un seul groupe sans partie décimale.
    add(canon(s.replace(/,/g, '')));
    if (/^\d{1,3},\d{3}$/.test(s)) add(canon(s.replace(',', '.')));
  } else if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(s)) {
    // `1.234` (décimale EN) ou `1.234` (milliers, usage européen).
    add(canon(s.replace(/\./g, '').replace(',', '.')));
    if (/^\d{1,3}\.\d{3}$/.test(s)) add(canon(s));
  } else if (/^\d+[.,]\d+$/.test(s)) {
    add(canon(s.replace(',', '.')));
  }
  return [...out];
}

const pad = (n: number) => String(n).padStart(2, '0');
const validDay = (y: number, m: number, d: number) =>
  m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();

function dayDate(y: number, m: number, d: number): string | undefined {
  return validDay(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : undefined;
}
function monthDate(y: number, m: number): string | undefined {
  return m >= 1 && m <= 12 ? `${y}-${pad(m)}` : undefined;
}
const month = (name: string) => MONTHS[name.toLowerCase().replace(/\.$/, '')] ?? 0;

interface Span {
  start: number;
  end: number;
}

/** Extracteur : motif et transformation d'une correspondance en fait. */
interface Rule {
  re: RegExp;
  fact(m: RegExpExecArray): Fact | undefined;
}

const DATE_RULES: readonly Rule[] = [
  {
    // 2025-01-31
    re: new RegExp(String.raw`(?<!${LN})(\d{4})-(\d{1,2})-(\d{1,2})(?!${LN})`, 'gu'),
    fact: (m) => {
      const v = dayDate(Number(m[1]), Number(m[2]), Number(m[3]));
      return v ? { kind: 'date', raw: m[0], candidates: [v] } : undefined;
    },
  },
  {
    // 31/01/2025, 01.31.2025 (deux lectures : jour/mois et mois/jour)
    re: new RegExp(String.raw`(?<!${LN})(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?!${LN})`, 'gu'),
    fact: (m) => {
      const [a, b, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
      const c = [dayDate(y, b, a), dayDate(y, a, b)].filter((x): x is string => Boolean(x));
      return c.length ? { kind: 'date', raw: m[0], candidates: [...new Set(c)] } : undefined;
    },
  },
  {
    // 31 January 2025, 1er janvier 2025, 31 Jan. 2025
    re: new RegExp(
      String.raw`(?<!${LN})(\d{1,2})(?:er|re|st|nd|rd|th)?\s+(${MONTH_ALT})\.?,?\s+(\d{4})(?!${LN})`,
      'giu',
    ),
    fact: (m) => {
      const v = dayDate(Number(m[3]), month(m[2] ?? ''), Number(m[1]));
      return v ? { kind: 'date', raw: m[0], candidates: [v] } : undefined;
    },
  },
  {
    // January 31, 2025
    re: new RegExp(
      String.raw`(?<!${LN})(${MONTH_ALT})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?!${LN})`,
      'giu',
    ),
    fact: (m) => {
      const v = dayDate(Number(m[3]), month(m[1] ?? ''), Number(m[2]));
      return v ? { kind: 'date', raw: m[0], candidates: [v] } : undefined;
    },
  },
  {
    // January 2025, janvier 2025
    re: new RegExp(String.raw`(?<!${LN})(${MONTH_ALT})\.?,?\s+(\d{4})(?!${LN})`, 'giu'),
    fact: (m) => {
      const v = monthDate(Number(m[2]), month(m[1] ?? ''));
      return v ? { kind: 'date', raw: m[0], candidates: [v] } : undefined;
    },
  },
  {
    // 2025-01
    re: new RegExp(String.raw`(?<!${LN})(\d{4})-(\d{1,2})(?![\p{L}\p{N}-])`, 'gu'),
    fact: (m) => {
      const v = monthDate(Number(m[1]), Number(m[2]));
      return v ? { kind: 'date', raw: m[0], candidates: [v] } : undefined;
    },
  },
];

const DOSE_RULE: Rule = {
  re: new RegExp(String.raw`(?<![\p{L}\p{N}.,])(${NUM})\s?(${UNIT_ALT})(?![\p{L}\p{N}/²])`, 'giu'),
  fact: (m) => {
    const unit = DOSE_UNITS[(m[2] ?? '').toLowerCase()];
    const values = numberCandidates(m[1] ?? '');
    return unit && values.length ? { kind: 'dose', raw: m[0], values, unit } : undefined;
  },
};

/** Identifiant mêlant lettres et chiffres (`CYP3A4`, `COVID-19`, `BIO-ASR-2027-0001`). */
const CODE_RULE: Rule = {
  re: new RegExp(String.raw`(?<!${LN})${LN}+(?:[-_/]${LN}+)*(?!${LN})`, 'gu'),
  fact: (m) => {
    const t = m[0];
    if (!/\p{L}/u.test(t) || !/\p{N}/u.test(t)) return undefined;
    // Ordinal (`2nd`, `3e`, `1er`) : un nombre, pas un identifiant.
    const ord = /^(\d+)(?:st|nd|rd|th|er|re|e|ème|eme)$/iu.exec(t);
    if (ord) return { kind: 'number', raw: t, values: numberCandidates(ord[1] ?? '') };
    return { kind: 'code', raw: t, value: t.toLowerCase() };
  },
};

const NUMBER_RULE: Rule = {
  re: new RegExp(String.raw`(?<![\p{L}\p{N}.,])(?:${NUM})(?![\p{L}\p{N}])`, 'gu'),
  fact: (m) => {
    const values = numberCandidates(m[0]);
    return values.length ? { kind: 'number', raw: m[0], values } : undefined;
  },
};

const TENS: Readonly<Record<string, number>> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  vingt: 20,
  trente: 30,
  quarante: 40,
  cinquante: 50,
  soixante: 60,
  dix: 10,
};

const WORD_RULE: Rule = {
  // Composés à trait d'union (`twenty-three`, `vingt-trois`, `dix-sept`) ou mot isolé.
  re: new RegExp(String.raw`(?<!${L})(${WORD_ALT})(?:-(${WORD_ALT}))?(?!${L})`, 'giu'),
  fact: (m) => {
    const a = (m[1] ?? '').toLowerCase();
    const b = (m[2] ?? '').toLowerCase();
    const va = NUMBER_WORDS[a];
    if (va === undefined) return undefined;
    const vb = b ? NUMBER_WORDS[b] : undefined;
    const value = vb !== undefined && TENS[a] !== undefined && vb < 10 ? va + vb : va;
    return { kind: 'number', raw: m[0], values: [String(value)] };
  },
};

/** Expressions où un mot-nombre n'en est pas un (« pour cent », « per cent »). */
const NOT_NUMBERS = /\b(?:pour|per)\s+cent\b/giu;

/** Applique une règle au texte restant ; les correspondances sont masquées ensuite. */
function apply(text: string, rule: Rule, out: Fact[], taken: Span[]): string {
  let masked = text;
  for (const m of text.matchAll(rule.re)) {
    const start = m.index;
    const end = start + m[0].length;
    if (taken.some((s) => start < s.end && end > s.start)) continue;
    const fact = rule.fact(m as RegExpExecArray);
    if (!fact) continue;
    out.push(fact);
    taken.push({ start, end });
    masked = masked.slice(0, start) + ' '.repeat(end - start) + masked.slice(end);
  }
  return masked;
}

/**
 * Faits vérifiables d'un texte, dans l'ordre de priorité : dates, doses, identifiants
 * alphanumériques, nombres en chiffres, nombres en lettres.
 */
export function extractFacts(input: string): Fact[] {
  let text = normalizeSpaces(input).replace(NOT_NUMBERS, (s) => ' '.repeat(s.length));
  const out: Fact[] = [];
  const taken: Span[] = [];
  for (const rule of DATE_RULES) text = apply(text, rule, out, taken);
  text = apply(text, DOSE_RULE, out, taken);
  text = apply(text, CODE_RULE, out, taken);
  text = apply(text, NUMBER_RULE, out, taken);
  apply(text, WORD_RULE, out, taken);
  return out;
}

/** Ensemble des faits qui justifient une phrase (passages cités et agrégats). */
export interface FactSupport {
  numbers: Set<string>;
  dates: Set<string>;
  doses: Set<string>;
  codes: Set<string>;
}

/** Ensemble vide. */
export function emptySupport(): FactSupport {
  return { numbers: new Set(), dates: new Set(), doses: new Set(), codes: new Set() };
}

/** Ajoute les faits d'un texte à un ensemble de justification. */
export function addSupport(support: FactSupport, text: string): FactSupport {
  for (const f of extractFacts(text)) {
    switch (f.kind) {
      case 'date':
        for (const c of f.candidates) {
          support.dates.add(c);
          support.numbers.add(String(Number(c.slice(0, 4))));
        }
        break;
      case 'dose':
        for (const v of f.values) {
          support.doses.add(`${v}|${f.unit}`);
          support.numbers.add(v);
        }
        break;
      case 'number':
        for (const v of f.values) support.numbers.add(v);
        break;
      case 'code':
        support.codes.add(f.value);
        break;
    }
  }
  return support;
}

/** Vrai si un fait est justifié. */
export function isSupported(fact: Fact, support: FactSupport): boolean {
  switch (fact.kind) {
    case 'date':
      return fact.candidates.some(
        (c) =>
          support.dates.has(c) ||
          (c.length === 7 && [...support.dates].some((d) => d.startsWith(`${c}-`))),
      );
    case 'dose':
      return fact.values.some((v) => support.doses.has(`${v}|${fact.unit}`));
    case 'number':
      return fact.values.some((v) => support.numbers.has(v));
    case 'code':
      return support.codes.has(fact.value);
  }
}
