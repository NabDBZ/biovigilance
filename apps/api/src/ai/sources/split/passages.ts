/**
 * Brouillons de passages et regroupement de lignes en passages (commun aux découpeurs).
 *
 * Un passage est toujours une **tranche contiguë** du texte d'une page : son texte est, par
 * construction, `pageText.slice(charStart, charEnd)` (IA-01 §6). Les découpeurs PDF ne font pas
 * franchir de page à un passage (en-têtes et pieds de page courants exclus, surlignage exact).
 *
 * @packageDocumentation
 */

/** Passage à enregistrer. */
export interface PassageDraft {
  sectionPath: string[];
  pageStart: number;
  pageEnd: number;
  charStart: number;
  charEnd: number;
  text: string;
}

/** Ligne localisée dans une page. */
export interface LocatedLine {
  page: number;
  start: number;
  end: number;
  text: string;
}

/** Bornes des passages. */
export interface ChunkLimits {
  /** Au-delà, coupe à la prochaine fin de phrase. */
  target: number;
  /** Au-delà, coupe à la fin de ligne. */
  max: number;
}

const SENTENCE_END = /[.!?;:)\]»”"]\s*$/;

/** Rogne les blancs de tête et de queue d'une tranche `[start, end)` d'un texte. */
export function trimRange(text: string, start: number, end: number): [number, number] {
  let s = start;
  let e = end;
  while (s < e && /\s/.test(text.charAt(s))) s += 1;
  while (e > s && /\s/.test(text.charAt(e - 1))) e -= 1;
  return [s, e];
}

/**
 * Regroupe des lignes consécutives d'une même section en passages : coupe aux changements de
 * page, au-delà de `target` caractères en fin de phrase et au-delà de `max` en fin de ligne.
 */
export function chunkLines(
  lines: readonly LocatedLine[],
  sectionPath: readonly string[],
  pageTexts: ReadonlyMap<number, string>,
  limits: ChunkLimits,
): PassageDraft[] {
  const out: PassageDraft[] = [];
  let group: LocatedLine[] = [];
  const flush = () => {
    const first = group[0];
    const last = group[group.length - 1];
    if (!first || !last) return;
    const pageText = pageTexts.get(first.page) ?? '';
    const [s, e] = trimRange(pageText, first.start, last.end);
    if (e > s) {
      out.push({
        sectionPath: [...sectionPath],
        pageStart: first.page,
        pageEnd: first.page,
        charStart: s,
        charEnd: e,
        text: pageText.slice(s, e),
      });
    }
    group = [];
  };
  for (const line of lines) {
    const current = group[0];
    if (current && current.page !== line.page) flush();
    group.push(line);
    const length = line.end - (group[0] ?? line).start;
    if (length >= limits.max || (length >= limits.target && SENTENCE_END.test(line.text))) flush();
  }
  flush();
  return out;
}
