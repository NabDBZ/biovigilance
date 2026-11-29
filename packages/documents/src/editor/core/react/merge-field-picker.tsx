'use client';

import type { Editor } from '@tiptap/core';
import { useId, useState } from 'react';
import type { EditorLabels } from './labels.js';

/** Champ offert à l'insertion. */
export interface EditorMergeField {
  key: string;
  namespace: string;
  /** Libellé traduit. */
  label: string;
}

interface MergeFieldPickerProps {
  editor: Editor;
  fields: readonly EditorMergeField[];
  labels: EditorLabels;
}

/** Choix et insertion d'un champ fusionné (liste groupée par espace de noms). */
export function MergeFieldPicker({ editor, fields, labels }: MergeFieldPickerProps) {
  const id = useId();
  const [key, setKey] = useState(fields[0]?.key ?? '');
  const [locked, setLocked] = useState(false);
  const namespaces = [...new Set(fields.map((f) => f.namespace))];

  return (
    <div role="group" aria-labelledby={`${id}-title`} className="bv-merge-picker">
      <span id={`${id}-title`} className="bv-merge-picker-title">
        {labels.mergeField.picker}
      </span>
      <label htmlFor={`${id}-select`} className="bv-sr-only">
        {labels.mergeField.select}
      </label>
      <select
        id={`${id}-select`}
        value={key}
        onChange={(event) => setKey(event.target.value)}
        className="bv-merge-picker-select"
      >
        {namespaces.map((ns) => (
          <optgroup key={ns} label={labels.namespaces[ns] ?? ns}>
            {fields
              .filter((f) => f.namespace === ns)
              .map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      <label className="bv-merge-picker-lock">
        <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
        {labels.mergeField.lock}
      </label>
      <button
        type="button"
        className="bv-editor-button"
        disabled={!key}
        onClick={() => {
          editor.chain().focus().insertMergeField({ key, locked }).run();
        }}
      >
        {labels.mergeField.insert}
      </button>
    </div>
  );
}
