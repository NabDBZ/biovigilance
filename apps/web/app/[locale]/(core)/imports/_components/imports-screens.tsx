'use client';

import { DOCUMENT_TYPES, m0Api, storedFileSchema } from '@biovigil/contracts';
import { Button } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { Link } from '../../../../../i18n/navigation';
import { useSession } from '../../_shell/session';
import { ErrorAlert, Loading, useApi, useDateTime } from '../../documents/_components/common';
import { fieldClass, labelClass } from '../../documents/_components/form';
import { ApiError, apiBaseUrl, parseInput, request } from '../../documents/_lib/api-client';

type Item = z.infer<typeof m0Api.importItemViewSchema>;
const batchWithItems = m0Api.importBatchViewSchema.extend({
  items: z.array(m0Api.importItemViewSchema),
});

export const importsApi = {
  list: async () => request('GET', '/imports', { schema: z.array(m0Api.importBatchViewSchema) }),
  get: async (id: string) =>
    request('GET', `/imports/${encodeURIComponent(id)}`, { schema: batchWithItems }),
  create: async (sourceDescription: string) =>
    request('POST', '/imports', {
      body: parseInput(m0Api.createImportBodySchema, { sourceDescription }),
      schema: m0Api.importBatchCreatedSchema,
    }),
  upload: async (file: File) => {
    const form = new FormData();
    form.set('file', file);
    const res = await fetch(`${apiBaseUrl()}/api/v1/m0/files`, {
      method: 'POST',
      body: form,
      credentials: 'include',
    });
    if (!res.ok) throw new ApiError('HTTP', res.status);
    return storedFileSchema.parse(await res.json());
  },
  addFiles: async (id: string, files: { fileId: string; name: string }[]) =>
    request('POST', `/imports/${encodeURIComponent(id)}/files`, {
      body: {
        fileIds: files.map((f) => f.fileId),
        filenames: Object.fromEntries(files.map((f) => [f.fileId, f.name])),
      },
      schema: z.object({ itemIds: z.array(z.string()) }),
    }),
  confirm: async (itemId: string, body: unknown) =>
    request('POST', `/import-items/${encodeURIComponent(itemId)}/confirm`, {
      body,
      schema: z.object({ documentId: z.string() }),
    }),
  exclude: async (itemId: string, reason: string) =>
    request('POST', `/import-items/${encodeURIComponent(itemId)}/exclude`, {
      body: { reason },
      schema: z.unknown(),
    }),
  close: async (id: string) =>
    request('POST', `/imports/${encodeURIComponent(id)}/close`, {
      schema: m0Api.importCloseResponseSchema,
    }),
};

/** Écran E11 « Import antérieur » : lots. */
export function ImportsHome() {
  const t = useTranslations('core.imports');
  const id = useId();
  const format = useDateTime();
  const { state } = useSession();
  const canRun = state.status === 'ready' && state.permissions.has('core.import.run');
  const batches = useApi(() => importsApi.list(), []);
  const [source, setSource] = useState('');
  const [error, setError] = useState<unknown>();
  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    try {
      await importsApi.create(source);
      setSource('');
      batches.reload();
    } catch (err) {
      setError(err);
    }
  };
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground">{t('intro')}</p>
      </div>
      {error ? <ErrorAlert error={error} /> : null}
      {canRun ? (
        <form
          onSubmit={create}
          className="flex flex-wrap items-end gap-3"
          aria-label={t('createLabel')}
        >
          <div className="flex min-w-80 flex-col gap-1">
            <label htmlFor={`${id}-source`} className={labelClass}>
              {t('source')}
            </label>
            <input
              id={`${id}-source`}
              className={fieldClass}
              required
              value={source}
              onChange={(e) => setSource(e.target.value)}
            />
          </div>
          <Button type="submit" data-testid="create-batch">
            {t('create')}
          </Button>
        </form>
      ) : null}
      {batches.loading && !batches.data ? <Loading /> : null}
      {batches.error ? <ErrorAlert error={batches.error} /> : null}
      <ul className="flex flex-col gap-2" data-testid="import-batches">
        {(batches.data ?? []).map((b) => (
          <li key={b.id} className="rounded-lg border border-border p-3 text-sm">
            <Link href={`/imports/${b.id}`} className="font-semibold text-primary-strong underline">
              {b.number}
            </Link>{' '}
            {t('batchLine', {
              source: b.sourceDescription,
              status: t(`batchStatus.${b.status}`),
              at: format(b.createdAt),
            })}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ItemRow({ item, onDone }: { item: Item; onDone: () => void }) {
  const t = useTranslations('core.imports');
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [form, setForm] = useState({
    type: 'legacy',
    title: item.originalFilename,
    classificationCode: '',
    confidentiality: item.piiSuspected ? 'restricted_pii' : 'confidential',
    originalStatus: 'signed',
  });
  const [error, setError] = useState<unknown>();
  const actionable = ['needs_review', 'extracted', 'received', 'duplicate'].includes(item.status);
  const run = async (fn: () => Promise<unknown>) => {
    setError(undefined);
    try {
      await fn();
      onDone();
    } catch (e) {
      setError(e);
    }
  };
  return (
    <li
      className="rounded-lg border border-border p-3 text-sm"
      data-testid="import-item"
      data-status={item.status}
    >
      <p className="font-medium">{item.originalFilename}</p>
      <p className="text-muted-foreground">
        {[
          t(`itemStatus.${item.status}`),
          item.piiSuspected ? t('pii') : undefined,
          item.ocrApplied
            ? t('ocr', { confidence: Math.round((item.ocrConfidence ?? 0) * 100) })
            : undefined,
          item.detectedLanguage ? t('language', { language: item.detectedLanguage }) : undefined,
          item.duplicateOfItemId ? t('duplicate') : undefined,
          item.parentItemId ? t('child') : undefined,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <p className="break-all font-mono text-xs">{item.sha256}</p>
      {item.suggestions?.length ? (
        <p>
          {t('suggestions', {
            list: item.suggestions.map((s) => `${s.kind} ${s.value}`).join(', '),
          })}
        </p>
      ) : null}
      {error ? <ErrorAlert error={error} /> : null}
      {actionable ? (
        <div className="mt-2 flex flex-col gap-2">
          {item.status !== 'duplicate' ? (
            <Button
              size="sm"
              variant="secondary"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
            >
              {t('confirm')}
            </Button>
          ) : null}
          {open ? (
            <form
              className="grid gap-2 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run(() => importsApi.confirm(item.id, { ...form, language: 'fr', links: [] }));
              }}
            >
              <div className="flex flex-col gap-1">
                <label htmlFor={`${uid}-title`} className={labelClass}>
                  {t('form.title')}
                </label>
                <input
                  id={`${uid}-title`}
                  className={fieldClass}
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor={`${uid}-type`} className={labelClass}>
                  {t('form.type')}
                </label>
                <select
                  id={`${uid}-type`}
                  className={fieldClass}
                  value={form.type}
                  onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                >
                  {DOCUMENT_TYPES.filter((d) => d !== 'template').map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor={`${uid}-class`} className={labelClass}>
                  {t('form.classification')}
                </label>
                <input
                  id={`${uid}-class`}
                  className={fieldClass}
                  required
                  value={form.classificationCode}
                  onChange={(e) => setForm((f) => ({ ...f, classificationCode: e.target.value }))}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor={`${uid}-conf`} className={labelClass}>
                  {t('form.confidentiality')}
                </label>
                <select
                  id={`${uid}-conf`}
                  className={fieldClass}
                  value={form.confidentiality}
                  onChange={(e) => setForm((f) => ({ ...f, confidentiality: e.target.value }))}
                >
                  {(['internal', 'confidential', 'restricted_pii'] as const).map((c) => (
                    <option key={c} value={c}>
                      {t(`conf.${c}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Button type="submit" size="sm">
                  {t('confirmSubmit')}
                </Button>
              </div>
            </form>
          ) : null}
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-reason`} className={labelClass}>
                {t('excludeReason')}
              </label>
              <input
                id={`${uid}-reason`}
                className={fieldClass}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={reason.trim().length < 3}
              onClick={() => void run(() => importsApi.exclude(item.id, reason))}
            >
              {t('exclude')}
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** Écran E11 : lot d'import, items, dépôt, revue, clôture. */
export function ImportBatchScreen({ id }: { id: string }) {
  const t = useTranslations('core.imports');
  const uid = useId();
  const batch = useApi(() => importsApi.get(id), [id]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<unknown>();
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError(undefined);
    try {
      const stored: { fileId: string; name: string }[] = [];
      for (const f of Array.from(files))
        stored.push({ fileId: (await importsApi.upload(f)).fileId, name: f.name });
      await importsApi.addFiles(id, stored);
      batch.reload();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const close = async () => {
    setError(undefined);
    try {
      const r = await importsApi.close(id);
      setNotice(t('closed', { id: r.transferRecordDocumentId }));
      batch.reload();
    } catch (e) {
      setError(e);
    }
  };
  if (batch.error) return <ErrorAlert error={batch.error} />;
  if (!batch.data) return <Loading />;
  const b = batch.data;
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <nav aria-label={t('breadcrumb')}>
        <Link href="/imports" className="text-sm text-primary-strong underline">
          {t('back')}
        </Link>
      </nav>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{b.number}</h1>
        <p className="text-muted-foreground">
          {t('batchLine', {
            source: b.sourceDescription,
            status: t(`batchStatus.${b.status}`),
            at: b.createdAt,
          })}
        </p>
      </div>
      <p role="status" className="text-sm text-success empty:hidden">
        {notice}
      </p>
      {error ? <ErrorAlert error={error} /> : null}
      {b.status !== 'completed' ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${uid}-files`} className={labelClass}>
            {t('upload')}
          </label>
          <input
            id={`${uid}-files`}
            type="file"
            multiple
            disabled={busy}
            onChange={(e) => void upload(e.target.files)}
            data-testid="import-upload"
          />
          <p className="text-sm text-muted-foreground">{t('uploadHint')}</p>
        </div>
      ) : null}
      <ul className="flex flex-col gap-2">
        {b.items.map((i) => (
          <ItemRow key={i.id} item={i} onDone={() => batch.reload()} />
        ))}
      </ul>
      {b.status !== 'completed' && b.items.length > 0 ? (
        <div>
          <Button onClick={() => void close()} data-testid="close-batch">
            {t('close')}
          </Button>
        </div>
      ) : null}
      {b.transferRecordDocumentId ? (
        <Link
          href={`/documents/${b.transferRecordDocumentId}`}
          className="text-sm text-primary-strong underline"
        >
          {t('transferRecord')}
        </Link>
      ) : null}
    </div>
  );
}
