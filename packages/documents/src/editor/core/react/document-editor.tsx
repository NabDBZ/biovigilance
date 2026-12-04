'use client';

import type { DocumentVersionStatus } from '@biovigil/contracts';
import type { JSONContent } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CitationAttrs } from '../citation.js';
import { createEditorExtensions } from '../extensions.js';
import {
  TRACK_CHANGES_SKIP_META,
  listSuggestions,
  resolveSuggestion,
} from '../../track-changes/index.js';
import { isEditableStatus, usesFrozenMergeValues } from '../read-only.js';
import { fillLabel, type EditorLabels } from './labels.js';
import { MergeFieldPicker, type EditorMergeField } from './merge-field-picker.js';
import { Toolbar, type ToolbarHandle, type ToolbarIcons } from './toolbar.js';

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
  /** Icônes des outils (barre d'outils iconifiée avec info-bulles) ; sinon boutons texte. */
  toolbarIcons?: ToolbarIcons;
  /** Appelé à chaque modification (brouillon seulement). */
  onChange?: (content: JSONContent) => void;
  /**
   * Suivi des modifications (M0-31) : mode suivi activable, liste des suggestions (auteur,
   * horodatage) avec « Accepter » et « Refuser ».
   */
  suggestions?: {
    author: { id: string; name: string };
    enabled: boolean;
    labels: {
      title: string;
      empty: string;
      insertion: string;
      deletion: string;
      accept: string;
      reject: string;
      /** Gabarit `{author}` et `{at}`. */
      meta: string;
    };
    formatAt: (iso: string) => string;
  };
  /**
   * Appels de citation de l'assistant IA (IA-01 lots L5 à L7) : `onOpen` ouvre la visionneuse de
   * sources au clic, à Entrée ou à Espace ; `locale` choisit la langue des noms accessibles.
   * Lu au montage (présence de `onOpen`) ; la fonction la plus récente est toujours appelée.
   */
  citation?: {
    onOpen?: (attrs: CitationAttrs) => void;
    locale?: 'fr' | 'en';
  };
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
  toolbarIcons,
  onChange,
  suggestions,
  citation,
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
  const citationRef = useRef(citation);
  citationRef.current = citation;
  const [docKeys, setDocKeys] = useState(() => [...keysInDoc(content)].sort());

  const extensions = useMemo(
    () =>
      createEditorExtensions({
        citation: {
          locale: citationRef.current?.locale ?? 'fr',
          ...(citationRef.current?.onOpen
            ? { onOpen: (attrs: CitationAttrs) => citationRef.current?.onOpen?.(attrs) }
            : {}),
        },
        trackChanges: {
          enabled: suggestions?.enabled ?? false,
          author: suggestions?.author ?? { id: 'unknown', name: '' },
        },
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

  // Mode suivi : option lue par l'extension à chaque frappe.
  useEffect(() => {
    const storage = (
      editor?.storage as unknown as Record<string, { enabled: boolean } | undefined>
    )?.['trackChanges'];
    if (storage) storage.enabled = Boolean(suggestions?.enabled);
  }, [editor, suggestions?.enabled]);

  const pending = editor && suggestions ? listSuggestions(editor.getJSON()) : [];
  const resolve = (sid: string, decision: 'accept' | 'reject') => {
    if (!editor) return;
    const next = editor.schema.nodeFromJSON(resolveSuggestion(editor.getJSON(), sid, decision));
    const tr = editor.state.tr
      .replaceWith(0, editor.state.doc.content.size, next.content)
      .setMeta(TRACK_CHANGES_SKIP_META, true);
    editor.view.dispatch(tr);
  };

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
                icons={toolbarIcons}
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
      {suggestions ? (
        <section aria-labelledby={`${id}-suggestions`} className="bv-suggestions">
          <h2 id={`${id}-suggestions`} className="bv-merge-preview-title">
            {suggestions.labels.title}
          </h2>
          {pending.length === 0 ? (
            <p>{suggestions.labels.empty}</p>
          ) : (
            <ul className="bv-suggestion-list" data-testid="suggestions">
              {pending.map((sg) => (
                <li key={sg.id} data-suggestion-kind={sg.kind}>
                  <span>
                    {sg.kind === 'insertion'
                      ? suggestions.labels.insertion
                      : suggestions.labels.deletion}
                    {' : '}
                    <q>{sg.text}</q>
                  </span>{' '}
                  <span className="bv-suggestion-meta">
                    {fillLabel(suggestions.labels.meta, {
                      author: sg.authorName || sg.author,
                      at: sg.at ? suggestions.formatAt(sg.at) : '',
                    })}
                  </span>{' '}
                  {editable ? (
                    <>
                      <button
                        type="button"
                        className="bv-button"
                        onClick={() => resolve(sg.id, 'accept')}
                      >
                        {suggestions.labels.accept}
                      </button>{' '}
                      <button
                        type="button"
                        className="bv-button"
                        onClick={() => resolve(sg.id, 'reject')}
                      >
                        {suggestions.labels.reject}
                      </button>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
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
