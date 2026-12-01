'use client';

/**
 * Éditeur du récit (H.1, onglet Récit, §9.4) : l'éditeur TipTap de M0 (`@biovigil/documents/editor`)
 * sur un contenu de texte brut (paragraphes), converti en texte à chaque modification. Le récit est
 * conservé en texte (E2B H.1) ; la mise en forme de l'éditeur n'est pas transmise.
 */
import type { EditorContentJson } from '@biovigil/documents/editor';
import { DocumentEditor, type EditorLabels } from '@biovigil/documents/editor/react';
import { useTranslations, useMessages } from 'next-intl';
import { useMemo } from 'react';

/** Texte brut → document TipTap (un paragraphe par ligne non vide ; `\n\n` sépare les blocs). */
export function textToDoc(text: string): EditorContentJson {
  const paras = text.split(/\n/);
  return {
    type: 'doc',
    content: paras.map((p) =>
      p ? { type: 'paragraph', content: [{ type: 'text', text: p }] } : { type: 'paragraph' },
    ),
  };
}

type Node = { type?: string; text?: string; content?: Node[] };

/** Document TipTap → texte brut (un saut de ligne par paragraphe). */
export function docToText(doc: EditorContentJson): string {
  const walk = (n: Node): string =>
    n.type === 'text'
      ? (n.text ?? '')
      : n.type === 'hardBreak'
        ? '\n'
        : (n.content ?? []).map(walk).join('');
  return ((doc as Node).content ?? []).map(walk).join('\n');
}

/** Éditeur de récit modifiable. */
export function NarrativeEditor({
  value,
  onChange,
  label,
  lang,
}: {
  value: string;
  onChange: (text: string) => void;
  label: string;
  lang: 'fr' | 'en';
}) {
  const tEditor = useTranslations('core.editor');
  const messages = useMessages() as unknown as { core: Record<string, Record<string, unknown>> };
  const labels = useMemo(
    () =>
      ({
        content: label,
        readOnly: tEditor('readOnly', { version: '', status: '' }),
        toolbar: messages.core['editor']?.['toolbar'],
        mergeField: messages.core['editor']?.['mergeField'],
        namespaces: messages.core['mergeFields']?.['namespaces'],
      }) as unknown as EditorLabels,
    [label, messages, tEditor],
  );
  // Le contenu initial ne change pas à chaque frappe : l'éditeur reste maître de son état.
  const initial = useMemo(() => textToDoc(value), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div lang={lang} data-testid={`narrative-${lang}`}>
      <DocumentEditor
        content={initial}
        status="draft"
        fields={[]}
        values={{}}
        labels={labels}
        onChange={(doc) => onChange(docToText(doc))}
      />
    </div>
  );
}
