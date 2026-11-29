'use client';

import type { DocumentVersionStatus } from '@biovigil/contracts';
import type { JSONContent } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createEditorExtensions } from '../extensions.js';
import { isEditableStatus, usesFrozenMergeValues } from '../read-only.js';
import { fillLabel, type EditorLabels } from './labels.js';
import { MergeFieldPicker, type EditorMergeField } from './merge-field-picker.js';
import { Toolbar, type ToolbarHandle } from './toolbar.js';

/** Propriétés de {@link DocumentEditor}. */
export interface DocumentEditorProps {
  /** Contenu TipTap de la version (brouillon ou figé). */
  content: JSONContent;
  /** État de la version : seul `draft` est modifiable. */
  status: DocumentVersionStatus;
  /** Champs fusionnés offerts à l'insertion. */
  fields: readonly EditorMergeField[];
  /**
   * Valeurs d'aperçu par clé : résolution courante pour un brouillon, `merge_snapshot` pour une
   * version figée ; `null` = non résolue.
   */
  values: Readonly<Record<string, string | null>>;
  labels: EditorLabels;
  /** Appelé à chaque modification (brouillon seulement). */
  onChange?: (content: JSONContent) => void;
}

function keysInDoc(doc: JSONContent | undefined, acc = new Set<string>()): Set<string> {
  if (!doc) return acc;
  if (doc.type === 'mergeField' && typeof doc.attrs?.['key'] === 'string')
    acc.add(doc.attrs['key']);
  for (const child of doc.content ?? []) keysInDoc(child, acc);
  return acc;
}

/**
 * Éditeur de document M0 (écran E7) : barre d'outils accessible au clavier (Alt+F10), champs
 * fusionnés (insertion, aperçu, verrouillage) et lecture seule pour une version non modifiable.
 * Suivi des modifications, commentaires (M0-31) et collaboration (M0-32) : hors de ce composant.
 */
export function DocumentEditor({
  content,
  status,
  fields,
  values,
  labels,
  onChange,
}: DocumentEditorProps) {
  const id = useId();
  const editable = isEditableStatus(status);
  const toolbar = useRef<ToolbarHandle>(null);
  const valuesRef = useRef(values);
  const labelsRef = useRef(labels);
  const fieldsRef = useRef(fields);
  valuesRef.current = values;
  labelsRef.current = labels;
  fieldsRef.current = fields;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [docKeys, setDocKeys] = useState(() => [...keysInDoc(content)].sort());

  const extensions = useMemo(
    () =>
      createEditorExtensions({
        mergeField: {
          preview: (key) => ({
            label: fieldsRef.current.find((f) => f.key === key)?.label ?? key,
            value: valuesRef.current[key] ?? null,
          }),
          ariaLabel: ({ label, value, locked }) =>
            fillLabel(
              locked ? labelsRef.current.mergeField.ariaLocked : labelsRef.current.mergeField.aria,
              { label, value: value ?? labelsRef.current.mergeField.unresolved },
            ),
        },
      }),
    [],
  );

  const editor = useEditor({
    extensions,
    content,
    editable,
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        id: `${id}-content`,
        class: 'bv-editor-content',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': labels.content,
        ...(editable ? {} : { 'aria-readonly': 'true' }),
        ...(editable ? { 'aria-describedby': `${id}-hint` } : {}),
      },
      handleKeyDown: (_view, event) => {
        // Alt+F10 : du texte vers la barre d'outils (convention des éditeurs riches).
        if (event.altKey && event.key === 'F10') {
          toolbar.current?.focus();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: current }) => {
      const json = current.getJSON();
      setDocKeys([...keysInDoc(json)].sort());
      onChangeRef.current?.(json);
    },
  });

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  // Rafraîchit les aperçus (le nœud relit les valeurs à chaque transaction).
  useEffect(() => {
    if (editor && !editor.isDestroyed)
      editor.view.dispatch(editor.state.tr.setMeta('preview', true));
  }, [editor, values]);

  const frozen = usesFrozenMergeValues(status);

  return (
    <div className="bv-editor" data-editable={editable ? 'true' : 'false'}>
      {editable ? (
        <div className="bv-editor-controls">
          <p id={`${id}-hint`} className="bv-sr-only">
            {labels.toolbar.hint}
          </p>
          {editor ? (
            <>
              <Toolbar
                ref={toolbar}
                editor={editor}
                labels={labels.toolbar}
                hintId={`${id}-hint`}
              />
              <MergeFieldPicker editor={editor} fields={fields} labels={labels} />
            </>
          ) : null}
        </div>
      ) : (
        <p role="status" className="bv-editor-readonly">
          {labels.readOnly}
        </p>
      )}
      <EditorContent editor={editor} />
      <section aria-labelledby={`${id}-preview`} className="bv-merge-preview">
        <h2 id={`${id}-preview`} className="bv-merge-preview-title">
          {labels.mergeField.preview}
        </h2>
        {frozen ? <p className="bv-merge-preview-note">{labels.mergeField.frozen}</p> : null}
        {docKeys.length === 0 ? (
          <p>{labels.mergeField.previewEmpty}</p>
        ) : (
          <dl className="bv-merge-preview-list">
            {docKeys.map((key) => (
              <div key={key} className="bv-merge-preview-item">
                <dt>{fields.find((f) => f.key === key)?.label ?? key}</dt>
                <dd data-merge-preview={key}>{values[key] ?? labels.mergeField.unresolved}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </div>
  );
}
