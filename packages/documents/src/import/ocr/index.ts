/**
 * OCR et détection de la langue (lot M0-37 ; REQ-M0-038, REQ-M0-039).
 *
 * {@link OcrEngine} : Tesseract `fra+eng` / OCRmyPDF en production (rendu **dérivé** consultable ;
 * l'original reste intact). Doublure {@link FixedOcrEngine} pour les tests.
 * {@link detectLanguage} : heuristique par mots-outils FR/EN (déterministe, sans dépendance).
 *
 * @packageDocumentation
 */

/** Résultat d'une reconnaissance de caractères. */
export interface OcrResult {
  text: string;
  /** Confiance moyenne 0..1. */
  confidence: number;
  /** PDF consultable dérivé (facultatif). */
  derivedPdf?: Uint8Array;
}

/** Moteur d'OCR. */
export interface OcrEngine {
  recognize(bytes: Uint8Array, mime: string, languages: readonly string[]): Promise<OcrResult>;
}

/** Doublure : texte fixé par empreinte (ou texte par défaut). */
export class FixedOcrEngine implements OcrEngine {
  constructor(
    private readonly texts: Readonly<Record<string, OcrResult>> = {},
    private readonly fallback: OcrResult = { text: '', confidence: 0 },
  ) {}

  async recognize(bytes: Uint8Array): Promise<OcrResult> {
    const key = Buffer.from(bytes).toString('latin1').slice(0, 64);
    for (const [prefix, r] of Object.entries(this.texts)) if (key.startsWith(prefix)) return r;
    return this.fallback;
  }
}

const FR = [
  'le',
  'la',
  'les',
  'des',
  'et',
  'est',
  'une',
  'du',
  'pour',
  'dans',
  'que',
  'qui',
  'sur',
  'avec',
  'pas',
  'au',
  'aux',
  'ce',
  'ces',
];
const EN = [
  'the',
  'and',
  'of',
  'to',
  'is',
  'in',
  'for',
  'with',
  'that',
  'this',
  'are',
  'on',
  'by',
  'be',
  'an',
  'as',
  'from',
  'or',
];

/** Langue d'un texte : `fr`, `en`, `bilingual` (les deux nettement présents) ou `other`. */
export function detectLanguage(text: string): 'fr' | 'en' | 'bilingual' | 'other' {
  const words =
    text
      .toLowerCase()
      .normalize('NFC')
      .match(/\p{L}+/gu) ?? [];
  if (words.length < 5) return 'other';
  let fr = 0;
  let en = 0;
  for (const w of words) {
    if (FR.includes(w)) fr += 1;
    if (EN.includes(w)) en += 1;
  }
  const accents = (text.match(/[éèêàçùâîôû]/gi) ?? []).length;
  fr += accents / 4;
  const total = fr + en;
  if (total < 2) return 'other';
  if (fr / total > 0.75) return 'fr';
  if (en / total > 0.75) return 'en';
  return 'bilingual';
}
