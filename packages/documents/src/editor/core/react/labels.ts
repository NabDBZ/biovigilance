/**
 * Libellés de l'éditeur, fournis par l'appelant depuis `@biovigil/i18n` (`core.editor.*`) :
 * aucun texte en dur dans les composants (CLAUDE.md §2 « Langues »).
 *
 * @packageDocumentation
 */

/** Identifiants des commandes de la barre d'outils. */
export const TOOLBAR_COMMANDS = [
  'bold',
  'italic',
  'underline',
  'strike',
  'paragraph',
  'heading1',
  'heading2',
  'heading3',
  'bulletList',
  'orderedList',
  'blockquote',
  'insertTable',
  'addRow',
  'addColumn',
  'deleteRow',
  'deleteColumn',
  'deleteTable',
  'pageBreak',
  'undo',
  'redo',
] as const;

/** Commande de la barre d'outils. */
export type ToolbarCommand = (typeof TOOLBAR_COMMANDS)[number];

/** Libellés de l'éditeur (déjà traduits ; `{label}` et `{value}` sont remplacés). */
export interface EditorLabels {
  /** Nom accessible de la zone de texte. */
  content: string;
  /** Avis affiché en lecture seule (déjà mis en forme). */
  readOnly: string;
  toolbar: { label: string; hint: string } & Record<ToolbarCommand, string>;
  mergeField: {
    picker: string;
    select: string;
    lock: string;
    insert: string;
    /** Gabarit avec `{label}` et `{value}`. */
    aria: string;
    /** Gabarit avec `{label}` et `{value}`. */
    ariaLocked: string;
    unresolved: string;
    preview: string;
    previewEmpty: string;
    frozen: string;
  };
  /** Libellé de chaque espace de noms de champs (`product` → « Produit »). */
  namespaces: Readonly<Record<string, string>>;
}

/** Remplace `{nom}` dans un gabarit de libellé. */
export function fillLabel(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => params[name] ?? whole);
}
