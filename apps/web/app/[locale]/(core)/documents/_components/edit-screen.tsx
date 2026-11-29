'use client';

import type { JsonValue } from '@biovigil/contracts';
import type { EditorContentJson } from '@biovigil/documents/editor';
import { DocumentEditor, type EditorLabels } from '@biovigil/documents/editor/react';
import { Button, Dialog } from '@biovigil/ui';
import { useMessages, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Link, useRouter } from '../../../../../i18n/navigation';
import { ApiError, documentsApi, type DocumentView, type VersionContent } from '../_lib/api-client';
import { isEditable, isLocked } from '../_lib/progress';
import { useSession } from '../../_shell/session';
import { ErrorAlert, Loading, useApi, useDateTime } from './common';
import { LockedNotice, PlanTable } from './document-detail';

/** Valeur d'un message par chemin pointé (`core.mergeFields.labels.product.brand_name`). */
function messageAt(messages: unknown, key: string): string {
  const value = key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        typeof node === 'object' && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined,
      messages,
    );
  return typeof value === 'string' ? value : key;
}

/** Écran E7 « Éditeur » : brouillon modifiable (révision optimiste), soumission en revue. */
export function EditScreen({ documentId }: { documentId: string }) {
  const t = useTranslations('core.documents');
  const doc = useApi(() => documentsApi.getDocument(documentId), [documentId]);
  const versionId = doc.data?.currentVersion.id;
  const content = useApi(
    () => (versionId ? documentsApi.getVersionContent(versionId) : Promise.resolve(undefined)),
    [versionId],
  );
  const fields = useApi(() => documentsApi.listMergeFields(), []);

  if (doc.error || content.error) {
    return (
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        <ErrorAlert error={doc.error ?? content.error} />
        <Link href="/documents">{t('common.backToLibrary')}</Link>
      </div>
    );
  }
  if (!doc.data || !content.data) return <Loading />;
  return (
    <EditorView
      // Une nouvelle révision chargée (après un conflit) remonte l'éditeur.
      key={`${content.data.revision}:${doc.data.currentVersion.status}`}
      doc={doc.data}
      initial={content.data}
      fields={fields.data ?? []}
      onReload={() => {
        doc.reload();
        content.reload();
      }}
    />
  );
}

function EditorView({
  doc,
  initial,
  fields,
  onReload,
}: {
  doc: DocumentView;
  initial: VersionContent;
  fields: { key: string; namespace: string; labelKey: string }[];
  onReload: () => void;
}) {
  const t = useTranslations('core.documents');
  const tEditor = useTranslations('core.editor');
  const messages = useMessages();
  const router = useRouter();
  const version = doc.currentVersion;
  const editable = isEditable(version);
  const latest = useRef<JsonValue>(initial.tiptapJson);
  const [revision, setRevision] = useState(initial.revision);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  const [error, setError] = useState<unknown>();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [trackMode, setTrackMode] = useState(false);
  const { state: session } = useSession();
  const formatAt = useDateTime();
  const me =
    session.status === 'ready'
      ? { id: session.me.id, name: session.me.displayName }
      : { id: 'unknown', name: '' };

  const tRoles = useTranslations('core.roles');
  const core = messages.core;
  const status = t(`versionStatus.${version.status}`);
  const labels: EditorLabels = {
    content: core.editor.content,
    readOnly: tEditor('readOnly', { version: version.version, status }),
    toolbar: core.editor.toolbar,
    mergeField: core.editor.mergeField,
    namespaces: core.mergeFields.namespaces,
  };
  const editorFields = fields.map((f) => ({
    key: f.key,
    namespace: f.namespace,
    label: messageAt(messages, f.labelKey),
  }));

  const save = async (): Promise<number | undefined> => {
    setSaving(true);
    setError(undefined);
    try {
      const out = await documentsApi.updateVersionContent(version.id, latest.current, revision);
      setRevision(out.revision);
      setDirty(false);
      setSavedOnce(true);
      return out.revision;
    } catch (e) {
      setError(e);
      return undefined;
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    setSubmitting(true);
    setError(undefined);
    try {
      if (dirty && (await save()) === undefined) {
        setConfirmOpen(false);
        return;
      }
      await documentsApi.submitForReview(version.id);
      router.push(`/documents/${doc.id}`);
    } catch (e) {
      setError(e);
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const conflict = error instanceof ApiError && error.code === 'CONFLICT';

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Link href={`/documents/${doc.id}`} className="text-sm">
          {t('common.backToDocument')}
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">
          {t('edit.title', { title: doc.title })}
        </h1>
        <p className="flex flex-wrap gap-x-4 text-sm">
          <span>{t('edit.metadata', { number: doc.number, version: version.version })}</span>
          <span className="flex gap-1">
            <span>{t('edit.statusLabel')}</span>
            <strong data-testid="version-status">{status}</strong>
          </span>
        </p>
      </div>

      {isLocked(version) ? <LockedNotice version={version} /> : null}

      {error ? (
        <ErrorAlert error={error}>
          {conflict ? (
            <Button variant="secondary" size="sm" className="mt-2" onClick={onReload}>
              {t('edit.reload')}
            </Button>
          ) : null}
        </ErrorAlert>
      ) : null}

      {editable ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3">
          <p role="status" aria-live="polite" className="text-sm" data-testid="save-state">
            {saving
              ? t('edit.saving')
              : dirty
                ? t('edit.unsaved')
                : savedOnce
                  ? t('edit.saved', { revision })
                  : t('edit.upToDate')}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              aria-pressed={trackMode}
              data-testid="track-changes-toggle"
              onClick={() => setTrackMode((v) => !v)}
            >
              {trackMode ? tEditor('suggestions.modeOn') : tEditor('suggestions.modeOff')}
            </Button>
            <Button variant="secondary" disabled={saving || !dirty} onClick={() => void save()}>
              {t('edit.save')}
            </Button>
            <Button disabled={saving || submitting} onClick={() => setConfirmOpen(true)}>
              {t('edit.submit')}
            </Button>
          </div>
        </div>
      ) : null}

      <DocumentEditor
        content={initial.tiptapJson as EditorContentJson}
        status={version.status}
        fields={editorFields}
        values={{}}
        labels={labels}
        suggestions={{
          author: me,
          enabled: trackMode,
          formatAt,
          labels: {
            title: tEditor('suggestions.title'),
            empty: tEditor('suggestions.empty'),
            insertion: tEditor('suggestions.insertion'),
            deletion: tEditor('suggestions.deletion'),
            accept: tEditor('suggestions.accept'),
            reject: tEditor('suggestions.reject'),
            meta: tEditor('suggestions.meta'),
          },
        }}
        onChange={(json) => {
          latest.current = json as JsonValue;
          setDirty(true);
        }}
      />

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t('edit.submitDialog.title')}
        description={t('edit.submitDialog.intro')}
        closeLabel={t('edit.submitDialog.cancel')}
        className="max-w-2xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              {t('edit.submitDialog.cancel')}
            </Button>
            <Button disabled={submitting} onClick={() => void submit()}>
              {t('edit.submitDialog.confirm')}
            </Button>
          </>
        }
      >
        <PlanTable version={version} steps={version.steps} tRoles={tRoles} />
      </Dialog>
    </div>
  );
}
