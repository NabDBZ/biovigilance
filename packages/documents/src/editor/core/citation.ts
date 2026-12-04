/**
 * Marque TipTap `citation` (IA-01 §5.3 point 5, §6 ; lot L5) : **appel de citation** numéroté
 * (`[1]`, `[PM §Hepatotoxicity]`, `[HC]`, `[Données]`) qui relie une phrase à un **passage** précis
 * d'une source enregistrée (lot L3).
 *
 * - La marque porte sur le texte de l'appel lui-même ; ses attributs (`passageId`,
 *   `sourceDocumentId`, `sourceType`, `quote`, `sha256`, `label`) survivent à l'édition (HTML
 *   `data-*`), à la collaboration (Yjs) et à l'enregistrement (JSON).
 * - Rendu : élément focalisable (`tabindex="0"`, `role="button"`) avec un nom accessible traduit ;
 *   clic, Entrée ou Espace appellent `onOpen` (visionneuse de sources, lot L6).
 * - Validation serveur : {@link citationAttrsSchema} (forme) et {@link findInvalidCitations} ;
 *   l'existence du passage et son empreinte sont vérifiées par `verifyCitationPassages`
 *   (`repository/content.ts`).
 * - Rendu DOCX/PDF : texte de l'appel seulement (`(1)`), jamais les attributs.
 *
 * @packageDocumentation
 */
import { AI_SOURCE_TYPES, type AiSourceType } from '@biovigil/contracts/ai';
import { messages, type Locale } from '@biovigil/i18n';
import { Mark, mergeAttributes, type JSONContent } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { z } from 'zod';

/** Nom de la marque. */
export const CITATION_MARK = 'citation';

/** Types de source numérotés dans la bibliographie (annexe 7, format Vancouver). */
export const BIBLIOGRAPHIC_SOURCE_TYPES = [
  'pubmed_abstract',
  'pmc_oa_article',
] as const satisfies readonly AiSourceType[];

/** Vrai si une citation de ce type est numérotée dans la bibliographie. */
export function isBibliographicSourceType(type: unknown): boolean {
  return (BIBLIOGRAPHIC_SOURCE_TYPES as readonly unknown[]).includes(type);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Attributs d'une marque `citation`. Un agrégat d'instantané (`snapshot_aggregate`) n'a ni passage
 * ni source enregistrés : `passageId` et `sourceDocumentId` sont nuls et `sha256` est l'empreinte
 * de l'instantané ; tout autre type exige un passage et sa source.
 */
export const citationAttrsSchema = z
  .object({
    passageId: z.string().regex(UUID).nullable(),
    sourceDocumentId: z.string().regex(UUID).nullable(),
    sourceType: z.enum(AI_SOURCE_TYPES),
    /** Extrait mot pour mot vérifié par le serveur (lot L4). */
    quote: z.string().min(1).max(1_000),
    /** Empreinte du passage (ou de l'instantané pour un agrégat). */
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    /** Libellé court affiché : `[1]`, `[PM §…]`, `[HC]`, `[Données]`. */
    label: z.string().regex(/^\[[^[\]\n]{1,120}\]$/),
  })
  .strict()
  .superRefine((a, ctx) => {
    const aggregate = a.sourceType === 'snapshot_aggregate';
    if (aggregate !== (a.passageId === null) || aggregate !== (a.sourceDocumentId === null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['passageId'],
        message: aggregate ? 'un agrégat ne cite pas de passage' : 'passage et source obligatoires',
      });
    }
  });
/** Attributs d'une marque `citation`. */
export type CitationAttrs = z.infer<typeof citationAttrsSchema>;

/** Citation trouvée dans un document (ordre du document). */
export interface CitationOccurrence {
  attrs: CitationAttrs;
  /** Texte de l'appel tel qu'il figure dans le document. */
  text: string;
}

/** Problème de forme d'une marque `citation`. */
export interface CitationIssue {
  /** Rang de la marque dans le document (0…n). */
  index: number;
  message: string;
}

type JsonMark = NonNullable<JSONContent['marks']>[number];

/** Parcourt les nœuds texte portant une marque `citation`, dans l'ordre du document. */
export function forEachCitation(
  node: JSONContent | undefined,
  visit: (mark: JsonMark, text: JSONContent) => void,
): void {
  if (!node) return;
  for (const m of node.marks ?? []) if (m.type === CITATION_MARK) visit(m, node);
  for (const c of node.content ?? []) forEachCitation(c, visit);
}

/** Marques `citation` de forme invalide (schéma zod) ; tableau vide si toutes sont conformes. */
export function findInvalidCitations(doc: JSONContent | undefined): CitationIssue[] {
  const issues: CitationIssue[] = [];
  let index = 0;
  forEachCitation(doc, (mark) => {
    const parsed = citationAttrsSchema.safeParse(mark.attrs ?? {});
    if (!parsed.success) {
      issues.push({ index, message: parsed.error.issues[0]?.message ?? 'invalid' });
    }
    index += 1;
  });
  return issues;
}

/** Citations conformes d'un document, dans l'ordre (les marques invalides sont ignorées). */
export function listCitations(doc: JSONContent | undefined): CitationOccurrence[] {
  const out: CitationOccurrence[] = [];
  forEachCitation(doc, (mark, text) => {
    const parsed = citationAttrsSchema.safeParse(mark.attrs ?? {});
    if (parsed.success) out.push({ attrs: parsed.data, text: text.text ?? '' });
  });
  return out;
}

// ───────────────────────────── Libellés ─────────────────────────────

const MAX_SECTION_LABEL = 60;

function fill(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => params[name] ?? whole);
}

/** Entrée du calcul d'un libellé court. */
export interface CitationLabelInput {
  sourceType: AiSourceType;
  /** Numéro dans la bibliographie (articles). */
  number?: number;
  /** Chemin de section du passage (monographie) : la rubrique la plus précise est affichée. */
  sectionPath?: readonly string[];
}

/** Contenu d'un libellé court, sans crochets (`1`, `PM §Hepatotoxicity`, `HC`, `Données`). */
export function citationLabelText(input: CitationLabelInput, locale: Locale): string {
  const m = messages[locale].m2.ai_draft.citation;
  switch (input.sourceType) {
    case 'pubmed_abstract':
    case 'pmc_oa_article':
      return fill(m.article, { number: input.number ? String(input.number) : '?' });
    case 'monograph': {
      const raw =
        (input.sectionPath ?? [])
          .at(-1)
          ?.replace(/[[\]\n]/g, ' ')
          .trim() ?? '';
      if (!raw) return m.monograph_short;
      const section =
        raw.length > MAX_SECTION_LABEL ? `${raw.slice(0, MAX_SECTION_LABEL - 1)}…` : raw;
      return fill(m.monograph, { section });
    }
    case 'hc_public_notice':
      return m.hc_notice;
    case 'snapshot_aggregate':
      return m.data;
  }
}

/** Libellé court entre crochets (`[1]`, `[PM §…]`, `[HC]`, `[Données]`). */
export function citationLabel(input: CitationLabelInput, locale: Locale): string {
  return `[${citationLabelText(input, locale)}]`;
}

/** Contenu d'un libellé sans ses crochets (`[1]` → `1`). */
export function unbracketLabel(label: string): string {
  return label.replace(/^\[/, '').replace(/\]$/, '');
}

/** Nom accessible d'une citation (FR/EN), sans texte en dur. */
export function citationAriaLabel(
  attrs: Pick<CitationAttrs, 'sourceType' | 'label'>,
  locale: Locale,
): string {
  const aria = messages[locale].m2.ai_draft.citation.aria;
  const key =
    attrs.sourceType === 'monograph'
      ? 'monograph'
      : attrs.sourceType === 'hc_public_notice'
        ? 'hc_notice'
        : attrs.sourceType === 'snapshot_aggregate'
          ? 'data'
          : 'article';
  return fill(aria[key], { label: attrs.label });
}

// ───────────────────────────── Extension TipTap ─────────────────────────────

/** Options de la marque. */
export interface CitationOptions {
  /** Langue des noms accessibles par défaut. */
  locale: Locale;
  /** Nom accessible (remplace celui de `@biovigil/i18n`). */
  ariaLabel?: (attrs: CitationAttrs) => string;
  /** Ouverture de la source (visionneuse, lot L6) au clic, à Entrée ou à Espace. */
  onOpen?: (attrs: CitationAttrs) => void;
}

const ATTRIBUTE_NAMES = [
  ['passageId', 'data-passage-id'],
  ['sourceDocumentId', 'data-source-document-id'],
  ['sourceType', 'data-source-type'],
  ['quote', 'data-quote'],
  ['sha256', 'data-sha256'],
  ['label', 'data-label'],
] as const;

function attrsOfElement(el: Element): CitationAttrs | null {
  const raw = Object.fromEntries(
    ATTRIBUTE_NAMES.map(([name, html]) => [name, el.getAttribute(html) || null]),
  );
  const parsed = citationAttrsSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Marque `citation`. */
export const Citation = Mark.create<CitationOptions>({
  name: CITATION_MARK,
  // La saisie à côté d'un appel ne l'étend pas ; deux appels voisins restent distincts.
  inclusive: false,
  spanning: false,

  addOptions() {
    return { locale: 'fr' };
  },

  addAttributes() {
    return Object.fromEntries(
      ATTRIBUTE_NAMES.map(([name, html]) => [
        name,
        {
          default: null,
          parseHTML: (el: HTMLElement) => el.getAttribute(html) || null,
          renderHTML: (attrs: Record<string, unknown>) => {
            const v = attrs[name];
            return typeof v === 'string' ? { [html]: v } : {};
          },
        },
      ]),
    );
  },

  parseHTML() {
    return [{ tag: 'span[data-citation]' }];
  },

  renderHTML({ mark, HTMLAttributes }) {
    const parsed = citationAttrsSchema.safeParse(mark.attrs);
    const aria = parsed.success
      ? (this.options.ariaLabel?.(parsed.data) ??
        citationAriaLabel(parsed.data, this.options.locale))
      : null;
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-citation': '',
        class: 'bv-citation',
        role: 'button',
        tabindex: '0',
        ...(aria ? { 'aria-label': aria } : {}),
      }),
      0,
    ];
  },

  addProseMirrorPlugins() {
    const options = this.options;
    const open = (target: EventTarget | null): boolean => {
      if (!options.onOpen || !(target instanceof Element)) return false;
      const el = target.closest('[data-citation]');
      const attrs = el ? attrsOfElement(el) : null;
      if (!attrs) return false;
      options.onOpen(attrs);
      return true;
    };
    return [
      new Plugin({
        key: new PluginKey('bv-citation'),
        props: {
          handleDOMEvents: {
            click: (_view, event) => {
              if (!open(event.target)) return false;
              event.preventDefault();
              return true;
            },
            keydown: (_view, event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return false;
              const target = event.target;
              if (!(target instanceof Element) || !target.matches('[data-citation]')) return false;
              if (!open(target)) return false;
              event.preventDefault();
              return true;
            },
          },
        },
      }),
    ];
  },
});
