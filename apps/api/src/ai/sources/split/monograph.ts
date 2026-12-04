/**
 * Découpe d'une monographie de produit canadienne en passages, par titres de section (IA-01 §5.2).
 *
 * Reconnaissance des titres, dans l'ordre (listes et motifs dans `config/sources.config.ts`) :
 * 1. parties (`PART I/II/III`, `PARTIE I/II/III`) → niveau 0 ;
 * 2. titres de section connus, avec numéro facultatif (format numéroté 1 à 16), ou titre numéroté
 *    générique en majuscules → niveau 1 ;
 * 3. sous-titres numérotés (`7.1`, `7.1.1`) → niveau 2 ou 3 ;
 * 4. sous-titres connus, puis, si l'option `styledHeadings.enabled` est active (désactivée par
 *    défaut), sous-titres « mis en forme » (police différente du corps ou plus grande, ligne
 *    courte) → niveau 2, seulement sous un titre de niveau 1.
 *
 * Repli : si moins de `tocFallbackMinSections` titres de niveau 1 sont reconnus, les entrées de la
 * table des matières (titre, points de conduite, page) deviennent des titres de niveau 1.
 *
 * Fonction pure : aucune E/S.
 *
 * @packageDocumentation
 */
import type { MonographConfig } from '../config/sources.config.js';
import type { PdfLine, PdfPage } from '../extract/pdf-text.js';
import { chunkLines, type ChunkLimits, type LocatedLine, type PassageDraft } from './passages.js';

/** Titre reconnu. */
export interface DetectedHeading {
  page: number;
  lineIndex: number;
  level: 0 | 1 | 2 | 3;
  label: string;
}

/** Résultat de la découpe. */
export interface MonographSplit {
  passages: PassageDraft[];
  headings: DetectedHeading[];
  /** Vrai si les titres de niveau 1 viennent de la table des matières (repli). */
  usedTocFallback: boolean;
}

/** Normalise un titre pour comparaison (espaces, apostrophes, deux-points final, casse). */
export function normalizeHeading(s: string): string {
  return s
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s*:$/, '')
    .toLocaleUpperCase('fr-CA');
}

function cleanLabel(s: string): string {
  return s.replace(/\s+/g, ' ').trim().replace(/\s*:$/, '');
}

interface Classifier {
  classify(
    line: PdfLine,
    inLevel1: boolean,
    onTocPage: boolean,
  ): Omit<DetectedHeading, 'page' | 'lineIndex'> | null;
}

function buildClassifier(
  config: MonographConfig,
  extraSections: readonly string[],
  body: { font: string; size: number },
): Classifier {
  const parts = config.parts.map((p) => ({ re: new RegExp(p.pattern, 'iu'), label: p.label }));
  const sections = new Set([...config.sections, ...extraSections].map(normalizeHeading));
  const subsections = new Set(config.subsections.map(normalizeHeading));
  const numberPrefix = new RegExp(config.sectionNumberPattern, 'u');
  const numbered = new RegExp(config.numberedSectionPattern, 'u');
  const numberedSub = new RegExp(config.numberedSubsectionPattern, 'u');
  const tocHeadings = new Set(config.tocHeadings.map(normalizeHeading));
  return {
    classify(line, inLevel1, onTocPage) {
      const raw = cleanLabel(line.text);
      if (raw.length === 0 || raw.length > config.maxHeadingChars) return null;
      const norm = normalizeHeading(raw);
      // Sur une page de table des matières, seul le titre « TABLE OF CONTENTS » est un titre.
      if (onTocPage && !tocHeadings.has(norm)) return null;
      for (const p of parts) {
        const m = p.re.exec(raw);
        if (m) return { level: 0, label: p.label.replace('$1', m[1] ?? '') };
      }
      const withoutNumber = normalizeHeading(raw.replace(numberPrefix, ''));
      if (sections.has(norm) || sections.has(withoutNumber)) return { level: 1, label: raw };
      if (numbered.test(raw)) return { level: 1, label: raw };
      const sub = numberedSub.exec(raw);
      if (sub && !/[.;,]$/.test(raw)) {
        return { level: (sub[1] ?? '').split('.').length >= 3 ? 3 : 2, label: raw };
      }
      if (!inLevel1) return null;
      if (subsections.has(norm)) return { level: 2, label: raw };
      const styled = config.styledHeadings;
      if (
        styled.enabled &&
        raw.length <= styled.maxChars &&
        /^[A-ZÀ-Ÿ]/u.test(raw) &&
        !/[.;,]$/.test(raw) &&
        line.font !== 'mixed' &&
        (line.font !== body.font || line.size >= body.size * styled.minSizeRatio)
      ) {
        return { level: 2, label: raw };
      }
      return null;
    },
  };
}

/** Police et taille dominantes du corps du texte (par nombre de caractères). */
function bodyStyle(pages: readonly PdfPage[]): { font: string; size: number } {
  const fonts = new Map<string, number>();
  for (const p of pages) {
    for (const l of p.lines) fonts.set(l.font, (fonts.get(l.font) ?? 0) + l.text.length);
  }
  const font = [...fonts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  const sizes = pages
    .flatMap((p) => p.lines)
    .filter((l) => l.font === font)
    .map((l) => l.size)
    .sort((a, b) => a - b);
  return { font, size: sizes[Math.floor(sizes.length / 2)] ?? 0 };
}

/** Pages qui portent un titre de table des matières. */
function tocPages(pages: readonly PdfPage[], config: MonographConfig): Set<number> {
  const toc = new Set(config.tocHeadings.map(normalizeHeading));
  return new Set(
    pages
      .filter((p) => p.lines.some((l) => toc.has(normalizeHeading(l.text))))
      .map((p) => p.pageNumber),
  );
}

/** Titres listés par la table des matières (repli). */
export function tocEntries(pages: readonly PdfPage[], config: MonographConfig): string[] {
  const entry = new RegExp(config.tocEntryPattern, 'u');
  const onToc = tocPages(pages, config);
  const out: string[] = [];
  for (const p of pages) {
    if (!onToc.has(p.pageNumber)) continue;
    for (const l of p.lines) {
      const m = entry.exec(l.text.trim());
      if (m?.[1]) out.push(cleanLabel(m[1]));
    }
  }
  return out;
}

function detect(
  pages: readonly PdfPage[],
  config: MonographConfig,
  extraSections: readonly string[],
): DetectedHeading[] {
  const classifier = buildClassifier(config, extraSections, bodyStyle(pages));
  const onToc = tocPages(pages, config);
  const out: DetectedHeading[] = [];
  let inLevel1 = false;
  for (const p of pages) {
    p.lines.forEach((line, lineIndex) => {
      const h = classifier.classify(line, inLevel1, onToc.has(p.pageNumber));
      if (!h) return;
      if (h.level === 0) inLevel1 = false;
      if (h.level >= 1) inLevel1 = true;
      out.push({ page: p.pageNumber, lineIndex, ...h });
    });
  }
  return out;
}

/** Découpe une monographie extraite en passages. */
export function splitMonograph(
  pages: readonly PdfPage[],
  config: MonographConfig,
  limits: ChunkLimits,
): MonographSplit {
  let headings = detect(pages, config, []);
  let usedTocFallback = false;
  const toc = new Set(config.tocHeadings.map(normalizeHeading));
  const level1 = (hs: DetectedHeading[]) =>
    hs.filter((h) => h.level === 1 && !toc.has(normalizeHeading(h.label))).length;
  if (level1(headings) < config.tocFallbackMinSections) {
    const entries = tocEntries(pages, config);
    if (entries.length > 0) {
      const withToc = detect(pages, config, entries);
      if (level1(withToc) > level1(headings)) {
        headings = withToc;
        usedTocFallback = true;
      }
    }
  }
  const byLine = new Map(headings.map((h) => [`${h.page}:${h.lineIndex}`, h]));
  const ignored = config.ignoredLinePatterns.map((p) => new RegExp(p, 'iu'));
  const pageTexts = new Map(pages.map((p) => [p.pageNumber, p.text]));
  const passages: PassageDraft[] = [];
  // Pile des titres : index = niveau (0 = partie, 1 = section, 2 et 3 = sous-sections).
  const stack: (string | undefined)[] = [];
  let run: LocatedLine[] = [];
  const path = () => {
    const p = stack.filter((s): s is string => Boolean(s));
    return p.length > 0 ? p : [config.frontMatterLabel];
  };
  const flush = () => {
    passages.push(...chunkLines(run, path(), pageTexts, limits));
    run = [];
  };
  for (const p of pages) {
    flush();
    p.lines.forEach((line, lineIndex) => {
      const h = byLine.get(`${p.pageNumber}:${lineIndex}`);
      if (h) {
        flush();
        stack.length = h.level;
        stack[h.level] = h.label;
        return;
      }
      if (ignored.some((re) => re.test(line.text.trim()))) {
        flush();
        return;
      }
      run.push({ page: p.pageNumber, start: line.start, end: line.end, text: line.text });
    });
  }
  flush();
  return { passages, headings, usedTocFallback };
}
