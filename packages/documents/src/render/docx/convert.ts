/**
 * Conversion du JSON TipTap en éléments `docx` (paragraphes, tableaux, listes, marques).
 *
 * @packageDocumentation
 */
import { BiovigilError, type DocumentVersionStatus } from '@biovigil/contracts';
import {
  AlignmentType,
  BorderStyle,
  ExternalHyperlink,
  HeadingLevel,
  LevelFormat,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ILevelsOptions,
  type IRunOptions,
  type NumberingDefinition,
  type ParagraphChild,
} from 'docx';
import { citationAttrsSchema, isBibliographicSourceType } from '../../editor/core/citation.js';
import { BIOMED_MONO_FONT, BIOMED_TABLE_HEADER_FILL } from './biomed-styles.js';
import { resolveMergeValue, type MergeSnapshot } from './merge-values.js';
import { MARK_TYPES, type TiptapMark, type TiptapNode } from './tiptap-json.js';

/** Référence de la numérotation à puces. */
export const BULLET_REFERENCE = 'biovigil-bullet';
/** Référence de la numérotation décimale (départ à 1). */
export const ORDERED_REFERENCE = 'biovigil-ordered';

const BULLETS = ['•', '◦', '▪'];
const ORDERED_FORMATS = [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN];

function levels(kind: 'bullet' | 'ordered', start = 1): ILevelsOptions[] {
  return Array.from({ length: 9 }, (_, level) => ({
    level,
    format: kind === 'bullet' ? LevelFormat.BULLET : ORDERED_FORMATS[level % 3],
    text: kind === 'bullet' ? BULLETS[level % 3] : `%${level + 1}.`,
    alignment: AlignmentType.LEFT,
    ...(kind === 'ordered' ? { start: level === 0 ? start : 1 } : {}),
    style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
  }));
}

/** Forme des appels de citation dans le document final : `(1)` (RSA modèle) ou `[1]`. */
export type CitationStyle = 'parentheses' | 'brackets';

/** Rendu des appels de citation (IA-01 lot L5). */
export interface CitationRendering {
  style: CitationStyle;
  /** Numéro de chaque source d'article (`citationNumbering`, ordre de première citation). */
  numbers: ReadonlyMap<string, number>;
}

/** Contexte de conversion d'un document. */
export interface ConvertContext {
  /** Appels de citation : texte seulement, jamais les attributs internes. */
  citations: CitationRendering;
  status: DocumentVersionStatus;
  mergeSnapshot?: MergeSnapshot;
  /** Définitions de numérotation utilisées (puces, décimales, départs particuliers). */
  numbering: Map<string, NumberingDefinition>;
  /** Compteur des listes (chaque liste est une instance distincte, renumérotée). */
  nextListInstance: number;
  /** Champs fusionnés rencontrés (clé → nombre d'occurrences). */
  mergeFields: Map<string, number>;
}

/** Crée un contexte de conversion. */
export function createConvertContext(
  status: DocumentVersionStatus,
  mergeSnapshot?: MergeSnapshot,
  citations: CitationRendering = { style: 'parentheses', numbers: new Map() },
): ConvertContext {
  return {
    citations,
    status,
    ...(mergeSnapshot ? { mergeSnapshot } : {}),
    numbering: new Map([
      [BULLET_REFERENCE, { reference: BULLET_REFERENCE, levels: levels('bullet') }],
      [ORDERED_REFERENCE, { reference: ORDERED_REFERENCE, levels: levels('ordered') }],
    ]),
    nextListInstance: 1,
    mergeFields: new Map(),
  };
}

function unsupported(kind: 'node' | 'mark', type: string): never {
  throw new BiovigilError('VALIDATION', 'core.documents.errors.unsupportedNode', { kind, type });
}

type RunFormat = Omit<IRunOptions, 'text' | 'children' | 'break'>;

function formatFromMarks(marks: readonly TiptapMark[] | undefined): {
  format: RunFormat;
  href?: string;
} {
  const format: {
    -readonly [K in keyof RunFormat]?: RunFormat[K];
  } = {};
  let href: string | undefined;
  for (const mark of marks ?? []) {
    if (!(MARK_TYPES as readonly string[]).includes(mark.type)) unsupported('mark', mark.type);
    switch (mark.type) {
      case 'bold':
        format.bold = true;
        break;
      case 'italic':
        format.italics = true;
        break;
      case 'underline':
        format.underline = {};
        break;
      case 'strike':
        format.strike = true;
        break;
      case 'code':
        format.font = BIOMED_MONO_FONT;
        break;
      case 'subscript':
        format.subScript = true;
        break;
      case 'superscript':
        format.superScript = true;
        break;
      case 'link': {
        const candidate = mark.attrs?.['href'];
        // Seuls les liens web et courriel sont conservés comme hyperliens.
        if (typeof candidate === 'string' && /^(https?:|mailto:)/i.test(candidate)) {
          href = candidate;
        }
        break;
      }
      default:
        // commentAnchor : aucun effet ; citation : appel résolu par `resolveCitationCalls`.
        break;
    }
  }
  return href ? { format, href } : { format };
}

function wrapLink(runs: ParagraphChild[], href: string | undefined): ParagraphChild[] {
  if (!href) return runs;
  return [new ExternalHyperlink({ link: href, children: runs as TextRun[] })];
}

/**
 * Texte d'un appel de citation dans le rapport final (décision du 2026-12-04, IA-01 §5.3 point 5) :
 * `(n)` pour un article (`pubmed_abstract`, `pmc_oa_article`, numéro de l'annexe 7) ; `null` pour
 * toute autre source (monographie, avis de Santé Canada, données internes) ou une marque non
 * conforme, que le rendu **omet**. Les attributs (`passageId`, `quote`, `sha256`…) ne sortent jamais.
 */
export function citationCallText(mark: TiptapMark, citations: CitationRendering): string | null {
  const parsed = citationAttrsSchema.safeParse(mark.attrs ?? {});
  if (!parsed.success || !isBibliographicSourceType(parsed.data.sourceType)) return null;
  const id = parsed.data.sourceDocumentId;
  const number = id ? citations.numbers.get(id) : undefined;
  if (number === undefined) return null;
  const [open, close] = citations.style === 'brackets' ? ['[', ']'] : ['(', ')'];
  return `${open}${number}${close}`;
}

const citationMarkOf = (n: TiptapNode) => n.marks?.find((m) => m.type === 'citation');

/**
 * Nœuds en ligne du rendu final : appels de citation résolus en texte, appels omis retirés sans
 * laisser d'espace orphelin (l'espace qui les précède disparaît quand ils sont suivis d'une
 * ponctuation, d'un espace ou de la fin du bloc).
 */
export function resolveCitationCalls(
  nodes: readonly TiptapNode[],
  citations: CitationRendering,
): TiptapNode[] {
  const out: TiptapNode[] = [];
  let pendingTrim = false;
  const trimLast = () => {
    const last = out[out.length - 1];
    if (last?.type !== 'text') return;
    const text = (last.text ?? '').replace(/\s+$/, '');
    if (text) out[out.length - 1] = { ...last, text };
    else out.pop();
  };
  for (const node of nodes) {
    const mark = node.type === 'text' ? citationMarkOf(node) : undefined;
    if (mark) {
      const text = citationCallText(mark, citations);
      if (text === null) {
        pendingTrim = true;
        continue;
      }
      out.push({ ...node, text });
    } else {
      if (pendingTrim && (node.type !== 'text' || /^[\s.,;:!?…)\]]/.test(node.text ?? ''))) {
        trimLast();
      }
      out.push(node);
    }
    pendingTrim = false;
  }
  if (pendingTrim) trimLast();
  return out;
}

/** Convertit les nœuds en ligne d'un bloc. */
export function convertInline(
  nodes: readonly TiptapNode[] | undefined,
  ctx: ConvertContext,
  base: RunFormat = {},
): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  for (const node of resolveCitationCalls(nodes ?? [], ctx.citations)) {
    switch (node.type) {
      case 'text': {
        const { format, href } = formatFromMarks(node.marks);
        const text = node.text ?? '';
        out.push(
          ...wrapLink(
            [
              new TextRun({
                ...base,
                ...format,
                ...(href ? { style: 'Hyperlink' } : {}),
                text,
              }),
            ],
            href,
          ),
        );
        break;
      }
      case 'hardBreak':
        out.push(new TextRun({ ...base, break: 1 }));
        break;
      case 'mergeField': {
        const key = node.attrs?.['key'];
        if (typeof key !== 'string' || key.length === 0) unsupported('node', 'mergeField');
        const fallback = node.attrs?.['fallback'];
        const resolved = resolveMergeValue(
          key,
          typeof fallback === 'string' ? fallback : null,
          ctx.mergeSnapshot,
          ctx.status,
        );
        ctx.mergeFields.set(key, (ctx.mergeFields.get(key) ?? 0) + 1);
        const { format } = formatFromMarks(node.marks);
        out.push(
          new TextRun({
            ...base,
            ...format,
            text: resolved.text,
            ...(resolved.placeholder ? { highlight: 'yellow' as const } : {}),
          }),
        );
        break;
      }
      default:
        unsupported('node', node.type);
    }
  }
  return out;
}

const ALIGNMENTS = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
} as const;

function alignment(node: TiptapNode) {
  const value = node.attrs?.['textAlign'];
  return typeof value === 'string' && value in ALIGNMENTS
    ? { alignment: ALIGNMENTS[value as keyof typeof ALIGNMENTS] }
    : {};
}

const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
] as const;

interface ListState {
  kind: 'bullet' | 'ordered';
  reference: string;
  instance: number;
  level: number;
}

type Block = Paragraph | Table;

function listReference(node: TiptapNode, ctx: ConvertContext): string {
  if (node.type === 'bulletList') return BULLET_REFERENCE;
  const start = Number(node.attrs?.['start'] ?? 1);
  if (!Number.isInteger(start) || start <= 1) return ORDERED_REFERENCE;
  const reference = `${ORDERED_REFERENCE}-start-${start}`;
  if (!ctx.numbering.has(reference)) {
    ctx.numbering.set(reference, { reference, levels: levels('ordered', start) });
  }
  return reference;
}

function convertList(node: TiptapNode, ctx: ConvertContext, parent?: ListState): Block[] {
  const kind = node.type === 'bulletList' ? 'bullet' : 'ordered';
  const reference = listReference(node, ctx);
  const level = parent ? Math.min(parent.level + 1, 8) : 0;
  // Une sous-liste du même genre continue la numérotation hiérarchique de sa liste parente.
  const instance =
    parent && parent.reference === reference ? parent.instance : ctx.nextListInstance++;
  const state: ListState = { kind, reference, instance, level };
  const out: Block[] = [];
  for (const item of node.content ?? []) {
    if (item.type !== 'listItem') unsupported('node', item.type);
    let first = true;
    for (const child of item.content ?? []) {
      if (child.type === 'bulletList' || child.type === 'orderedList') {
        out.push(...convertList(child, ctx, state));
        continue;
      }
      if (child.type === 'paragraph' && first) {
        out.push(
          new Paragraph({
            ...alignment(child),
            numbering: { reference, level, instance },
            children: convertInline(child.content, ctx),
          }),
        );
      } else {
        // Paragraphes suivants d'un élément : alignés sur le texte de la puce, sans puce.
        for (const block of convertBlock(child, ctx)) {
          out.push(
            block instanceof Paragraph && child.type === 'paragraph'
              ? new Paragraph({
                  ...alignment(child),
                  indent: { left: 720 * (level + 1) },
                  children: convertInline(child.content, ctx),
                })
              : block,
          );
        }
      }
      first = false;
    }
  }
  return out;
}

function convertTable(node: TiptapNode, ctx: ConvertContext): Table {
  const rows = (node.content ?? []).map((row, index) => {
    if (row.type !== 'tableRow') unsupported('node', row.type);
    const cells = row.content ?? [];
    const headerRow = cells.length > 0 && cells.every((c) => c.type === 'tableHeader');
    return new TableRow({
      // Une première ligne d'en-têtes se répète en haut de chaque page.
      ...(headerRow && index === 0 ? { tableHeader: true } : {}),
      cantSplit: true,
      children: cells.map((cell) => {
        if (cell.type !== 'tableCell' && cell.type !== 'tableHeader') {
          unsupported('node', cell.type);
        }
        const colspan = Number(cell.attrs?.['colspan'] ?? 1);
        const rowspan = Number(cell.attrs?.['rowspan'] ?? 1);
        const children = (cell.content ?? []).flatMap((child) =>
          convertBlock(child, ctx, cell.type === 'tableHeader' ? { bold: true } : {}),
        );
        return new TableCell({
          children: children.length > 0 ? children : [new Paragraph({})],
          ...(colspan > 1 ? { columnSpan: colspan } : {}),
          ...(rowspan > 1 ? { rowSpan: rowspan } : {}),
          ...(cell.type === 'tableHeader'
            ? {
                shading: {
                  fill: BIOMED_TABLE_HEADER_FILL,
                  type: ShadingType.CLEAR,
                  color: 'auto',
                },
              }
            : {}),
        });
      }),
    });
  });
  return new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } });
}

/** Convertit un nœud de bloc en paragraphes ou tableaux DOCX. */
export function convertBlock(node: TiptapNode, ctx: ConvertContext, base: RunFormat = {}): Block[] {
  switch (node.type) {
    case 'paragraph':
      return [
        new Paragraph({ ...alignment(node), children: convertInline(node.content, ctx, base) }),
      ];
    case 'heading': {
      const level = Math.min(Math.max(Number(node.attrs?.['level'] ?? 1), 1), 6);
      return [
        new Paragraph({
          ...alignment(node),
          heading: HEADINGS[level - 1],
          children: convertInline(node.content, ctx, base),
        }),
      ];
    }
    case 'bulletList':
    case 'orderedList':
      return convertList(node, ctx);
    case 'table':
      return [convertTable(node, ctx)];
    case 'blockquote':
      return (node.content ?? []).flatMap((child) =>
        child.type === 'paragraph'
          ? [
              new Paragraph({
                style: 'BiomedQuote',
                children: convertInline(child.content, ctx, base),
              }),
            ]
          : convertBlock(child, ctx, base),
      );
    case 'codeBlock': {
      const text = (node.content ?? []).map((t) => t.text ?? '').join('');
      const lines = text.split('\n');
      return [
        new Paragraph({
          style: 'BiomedCode',
          children: lines.map(
            (line, i) => new TextRun({ text: line, ...(i > 0 ? { break: 1 } : {}) }),
          ),
        }),
      ];
    }
    case 'horizontalRule':
      return [
        new Paragraph({
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '808080', space: 1 } },
          children: [],
        }),
      ];
    case 'pageBreak':
      return [new Paragraph({ children: [new PageBreak()] })];
    default:
      return unsupported('node', node.type);
  }
}
