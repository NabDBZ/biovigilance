/**
 * Rendu DOCX d'une version de document (M0 §10.4, lot M0-26).
 *
 * Fonction pure : JSON TipTap + métadonnées + instantané des champs fusionnés → octets DOCX,
 * SHA-256, nom de fichier sans PII. L'écriture dans le stockage, l'audit `export` et l'événement
 * `core.export.generated` relèvent de `ExportService.renderDocx` (lots M0-18, M0-23, M0-27).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import {
  BiovigilError,
  type DocLanguage,
  type DocumentVersionStatus,
  type Locale,
} from '@biovigil/contracts';
import {
  Document,
  Footer,
  Header,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TabStopType,
  TextRun,
} from 'docx';
import { TextWatermark } from 'docx/watermarks';
import { BIOMED_WATERMARK_COLOR, biomedStyles } from './biomed-styles.js';
import { citationNumbering } from '../../editor/ai-draft/bibliography.js';
import { convertBlock, createConvertContext, type CitationStyle } from './convert.js';
import { docxFileName } from './file-name.js';
import { docxLabels, LANGUAGE_TAGS } from './labels.js';
import type { MergeSnapshot } from './merge-values.js';
import { tiptapDocSchema, type TiptapDoc } from './tiptap-json.js';

/** Version du générateur (inventaire, REQ-M0-003 ; `document_renditions.generator_version`). */
export const DOCX_GENERATOR_VERSION = 'biovigil-docx/0.1.0 (docx 9.15.3)';

/** États d'une version non signée : le rendu porte le filigrane « brouillon ». */
export const WATERMARKED_STATUSES: readonly DocumentVersionStatus[] = [
  'draft',
  'in_review',
  'approved',
];

/** Métadonnées de la version rendue. */
export interface DocxVersionMeta {
  /** Numéro lisible, ex. `BIO-SOP-PV-001`. */
  number: string;
  /** `major.minor`, ex. `1.0`. */
  version: string;
  status: DocumentVersionStatus;
  /** Titre du document (propriétés du fichier, jamais dans le nom du fichier). */
  title: string;
  language: DocLanguage;
}

/** Entrée du rendu DOCX. */
export interface RenderDocxInput {
  /** `frozen_content` d'une version figée, sinon `content_ref` du brouillon. */
  content: unknown;
  meta: DocxVersionMeta;
  /** `merge_snapshot` de la version (obligatoire pour une version figée qui a des champs). */
  mergeSnapshot?: MergeSnapshot;
  /** Langue du rendu ; par défaut celle du document (`bilingual` et `other` → `fr`). */
  language?: Locale;
  /** Forme des appels de citation : `(1)` par défaut (RSA modèle), ou `[1]`. */
  citationStyle?: CitationStyle;
}

/** Résultat du rendu. */
export interface RenderDocxResult {
  bytes: Uint8Array;
  sha256: string;
  fileName: string;
  language: Locale;
  generatorVersion: string;
  /** Clés des champs fusionnés rendus. */
  mergeFieldKeys: string[];
}

/** Langue du rendu (le document sort dans la langue choisie, CLAUDE.md §2). */
export function renderLocale(meta: Pick<DocxVersionMeta, 'language'>, requested?: Locale): Locale {
  if (requested) return requested;
  return meta.language === 'en' ? 'en' : 'fr';
}

function parseContent(content: unknown): TiptapDoc {
  const parsed = tiptapDocSchema.safeParse(content);
  if (!parsed.success) {
    throw new BiovigilError('VALIDATION', 'core.documents.errors.invalidContent', {
      issues: parsed.error.issues.length,
    });
  }
  return parsed.data;
}

/**
 * Le corps d'un document Word se termine toujours par un paragraphe (la marque de fin de
 * document) : Word en ajoute un après un tableau final. Un corps vide ou terminé par un tableau
 * (`<w:tbl>` juste avant `<w:sectPr>`) reçoit donc un paragraphe vide. Sans lui, la conversion par
 * LibreOffice 26.2 (image `ubuntu-26.04` de la CI) s'arrêtait au premier document terminé par un
 * tableau (`09-tableau`, délai dépassé), alors que LibreOffice 24.2 l'acceptait.
 */
export function withFinalParagraph<T extends Paragraph | Table>(body: T[]): (T | Paragraph)[] {
  const last = body.at(-1);
  return last === undefined || last instanceof Table ? [...body, new Paragraph({})] : body;
}

/** Construit l'objet `Document` de `docx` (exposé pour les tests). */
export function buildDocxDocument(input: RenderDocxInput): {
  document: Document;
  locale: Locale;
  mergeFieldKeys: string[];
} {
  const doc = parseContent(input.content);
  const locale = renderLocale(input.meta, input.language);
  const labels = docxLabels(locale);
  const tag = LANGUAGE_TAGS[locale];
  const ctx = createConvertContext(input.meta.status, input.mergeSnapshot, {
    style: input.citationStyle ?? 'parentheses',
    // Même numérotation que l'annexe 7 (ordre de première citation des articles).
    numbers: citationNumbering(doc),
  });
  const body = withFinalParagraph(doc.content.flatMap((node) => convertBlock(node, ctx)));

  const headerText = labels.header({
    number: input.meta.number,
    version: input.meta.version,
    status: input.meta.status,
  });
  const headerChildren = [
    new Paragraph({
      style: 'BiomedHeader',
      children: [
        new TextRun({ text: headerText }),
        ...(WATERMARKED_STATUSES.includes(input.meta.status)
          ? [
              new TextWatermark({
                text: labels.watermark,
                color: BIOMED_WATERMARK_COLOR,
                opacity: 0.5,
                layout: 'diagonal',
              }),
            ]
          : []),
      ],
    }),
  ];
  const footer = new Footer({
    children: [
      new Paragraph({
        style: 'BiomedHeader',
        tabStops: [{ type: TabStopType.RIGHT, position: 9360 }],
        children: [
          new TextRun({ text: `${input.meta.number} — v${input.meta.version}` }),
          new TextRun({
            children: [
              '\t',
              `${labels.page} `,
              PageNumber.CURRENT,
              ` ${labels.of} `,
              PageNumber.TOTAL_PAGES,
            ],
          }),
        ],
      }),
    ],
  });

  const document = new Document({
    title: input.meta.title,
    subject: `${input.meta.number} v${input.meta.version}`,
    creator: 'BioVigil',
    lastModifiedBy: 'BioVigil',
    description: DOCX_GENERATOR_VERSION,
    styles: biomedStyles(tag),
    numbering: { config: [...ctx.numbering.values()] },
    sections: [
      {
        properties: {
          page: {
            // Lettre US (Canada), marges de 2,54 cm.
            size: { width: 12240, height: 15840 },
            margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
          },
        },
        headers: { default: new Header({ children: headerChildren }) },
        footers: { default: footer },
        children: body,
      },
    ],
  });
  return { document, locale, mergeFieldKeys: [...ctx.mergeFields.keys()].sort() };
}

/** Rend une version en DOCX. */
export async function renderDocx(input: RenderDocxInput): Promise<RenderDocxResult> {
  const { document, locale, mergeFieldKeys } = buildDocxDocument(input);
  const buffer = await Packer.toBuffer(document);
  const bytes = new Uint8Array(buffer);
  return {
    bytes,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    fileName: docxFileName({ number: input.meta.number, version: input.meta.version, locale }),
    language: locale,
    generatorVersion: DOCX_GENERATOR_VERSION,
    mergeFieldKeys,
  };
}
