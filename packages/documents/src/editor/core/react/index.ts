/**
 * Composants React de l'éditeur M0 (lot M0-30). Importer aussi la feuille
 * `@biovigil/documents/editor/editor.css`.
 *
 * @packageDocumentation
 */
export { DocumentEditor, type DocumentEditorProps } from './document-editor.js';
export {
  fillLabel,
  TOOLBAR_COMMANDS,
  TOOLBAR_GROUPS,
  TOOLBAR_SHORTCUTS,
  type EditorLabels,
  type ToolbarCommand,
  type ToolbarGroupId,
} from './labels.js';
export { MergeFieldPicker, type EditorMergeField } from './merge-field-picker.js';
export { Toolbar, type ToolbarHandle, type ToolbarIcons } from './toolbar.js';
