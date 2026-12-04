/**
 * Extensions de l'éditeur M0 (§10.3) — **uniquement des extensions libres (MIT)** de TipTap
 * (QO-53 : aucune extension Pro, TipTap Cloud exclu).
 *
 * Le même jeu sert au navigateur (composant React) et au serveur (validation du JSON reçu par
 * `PUT /document-versions/{id}/content`), ce qui garantit que tout document produit par l'éditeur
 * est accepté par le rendu DOCX (test `editor-docx.test.ts`).
 *
 * @packageDocumentation
 */
import { getSchema, type AnyExtension } from '@tiptap/core';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import type { Schema } from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
import { MergeField, type MergeFieldOptions } from './merge-field.js';
import { PageBreak } from './page-break.js';
import { SectionId } from './section-id.js';
import { CommentAnchor } from '../comments/index.js';
import {
  Deletion,
  Insertion,
  TrackChanges,
  type TrackChangesOptions,
} from '../track-changes/index.js';

/** Schémas d'URL acceptés pour un lien (identiques au rendu DOCX). */
export const ALLOWED_LINK_PROTOCOLS = ['http', 'https', 'mailto'] as const;

/** Vrai si l'URL d'un lien est permise (web ou courriel). */
export function isAllowedLink(url: string): boolean {
  return /^(https?:|mailto:)/i.test(url.trim());
}

/** Options du jeu d'extensions. */
export interface EditorExtensionOptions {
  mergeField?: Partial<MergeFieldOptions>;
  /** Mode suivi des modifications (M0-31) ; désactivé par défaut. */
  trackChanges?: Partial<TrackChangesOptions>;
}

/** Jeu d'extensions de l'éditeur. */
export function createEditorExtensions(options: EditorExtensionOptions = {}): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      link: {
        openOnClick: false,
        autolink: false,
        protocols: [...ALLOWED_LINK_PROTOCOLS],
        isAllowedUri: (url) => isAllowedLink(url),
        HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: null },
      },
    }),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    PageBreak,
    // Identifiant stable de section des gabarits (IA-01 §2).
    SectionId,
    MergeField.configure(options.mergeField ?? {}),
    // Suivi des modifications et ancres de commentaires (M0-31, extensions maison MIT).
    Insertion,
    Deletion,
    CommentAnchor,
    TrackChanges.configure(options.trackChanges ?? {}),
  ];
}

let cachedSchema: Schema | undefined;

/** Schéma ProseMirror de l'éditeur (sans DOM). */
export function getEditorSchema(): Schema {
  cachedSchema ??= getSchema(createEditorExtensions());
  return cachedSchema;
}

/** Résultat de {@link validateEditorContent}. */
export type EditorContentValidation = { ok: true } | { ok: false; error: string };

/**
 * Vérifie qu'un JSON est un document conforme au schéma de l'éditeur (types de nœuds et de
 * marques, contenus permis). À appeler côté serveur avant d'enregistrer un brouillon.
 */
export function validateEditorContent(json: unknown): EditorContentValidation {
  try {
    const node = getEditorSchema().nodeFromJSON(json);
    if (node.type.name !== 'doc') return { ok: false, error: 'root' };
    node.check();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'invalid' };
  }
}
