import { messages, type Locale } from '@biovigil/i18n';
import { DocumentEditor, type EditorLabels } from '@biovigil/documents/editor/react';
import '@biovigil/documents/editor/editor.css';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '../../../../../../i18n/routing';
import { demoDocumentIds, demoMergeFields, loadDemoDocument } from './demo-documents';

/**
 * Écran E7 « Éditeur » (`/documents/[id]/edit`) — démonstration du lot M0-30 sur des documents
 * synthétiques (`demo-draft`, `demo-signed`). L'intégration au dépôt documentaire, la sauvegarde,
 * la soumission en revue (M0-35), le suivi des modifications (M0-31) et la collaboration (M0-32)
 * viendront remplacer la source de démonstration.
 */
export function generateStaticParams() {
  return demoDocumentIds().map((id) => ({ id }));
}

/** Valeur d'un message par chemin pointé (`core.mergeFields.labels.product.brand_name`). */
function messageAt(locale: Locale, key: string): string {
  const value = key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        typeof node === 'object' && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined,
      messages[locale],
    );
  return typeof value === 'string' ? value : key;
}

export default async function DocumentEditPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const document = await loadDemoDocument(id, locale);
  if (!document) notFound();

  const t = await getTranslations('core.editor');
  const tStatus = await getTranslations('core.documents.versionStatus');
  const core = messages[locale].core;
  const status = tStatus(document.status);
  const labels: EditorLabels = {
    content: core.editor.content,
    readOnly: t('readOnly', { version: document.version, status }),
    toolbar: core.editor.toolbar,
    mergeField: core.editor.mergeField,
    namespaces: core.mergeFields.namespaces,
  };
  const fields = demoMergeFields().map((f) => ({
    key: f.key,
    namespace: f.namespace,
    label: messageAt(locale, f.labelKey),
  }));

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">
          {t('demo.title', { title: document.title })}
        </h1>
        <p className="text-muted-foreground">{t('demo.intro')}</p>
        <p className="flex flex-wrap gap-x-4 text-sm">
          <span>{t('demo.metadata', { number: document.number, version: document.version })}</span>
          <span className="flex gap-1">
            <span>{t('demo.statusLabel')}</span>
            <strong data-testid="version-status">{status}</strong>
          </span>
        </p>
      </div>
      <DocumentEditor
        content={document.content}
        status={document.status}
        fields={fields}
        values={document.values}
        labels={labels}
      />
    </div>
  );
}
