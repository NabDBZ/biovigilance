'use client';

import { DOCUMENT_TYPES, m0Api, storedFileSchema } from '@biovigil/contracts';
import {
  Badge,
  Button,
  buttonClasses,
  DataTable,
  EmptyState,
  FormField,
  ICON_PROPS,
  PageHeader,
  Section,
  StepIndicator,
  type BadgeTone,
} from '@biovigil/ui';
import {
  ArrowLeft,
  Ban,
  CheckCheck,
  FileCheck2,
  FilePlus2,
  FileText,
  FolderInput,
  ScanText,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { Link } from '../../../../../i18n/navigation';
import { useSession } from '../../_shell/session';
import {
  ErrorAlert,
  Loading,
  SuccessNotice,
  useApi,
  useDateTime,
} from '../../documents/_components/common';
import { fieldClass } from '../../documents/_components/form';
import { ApiError, apiBaseUrl, parseInput, request } from '../../documents/_lib/api-client';

type Item = z.infer<typeof m0Api.importItemViewSchema>;

/** Ton des pastilles d'état (la couleur ne fait que renforcer le libellé). */
const BATCH_TONE: Record<string, BadgeTone> = {
  draft: 'neutral',
  ingesting: 'info',
  review: 'warning',
  completed: 'success',
  cancelled: 'neutral',
};
const ITEM_TONE: Record<string, BadgeTone> = {
  received: 'info',
  extracted: 'info',
  needs_review: 'warning',
  confirmed: 'success',
  excluded: 'neutral',
  failed: 'danger',
  duplicate: 'warning',
};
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
  const items = batches.data ?? [];
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader title={t('title')} description={t('intro')} />
      {error ? <ErrorAlert error={error} /> : null}
      {canRun ? (
        <Section
          id={`${id}-new`}
          title={t('createLabel')}
          description={t('createHint')}
          icon={<FolderInput {...ICON_PROPS} />}
        >
          <form
            onSubmit={create}
            className="flex flex-wrap items-end gap-3"
            aria-label={t('createLabel')}
          >
            <FormField
              id={`${id}-source`}
              label={t('source')}
              hint={t('sourceHint')}
              className="min-w-72 flex-1"
            >
              <input
                id={`${id}-source`}
                className={fieldClass}
                required
                aria-describedby={`${id}-source-hint`}
                value={source}
                onChange={(e) => setSource(e.target.value)}
              />
            </FormField>
            <Button type="submit" data-testid="create-batch">
              <FilePlus2 {...ICON_PROPS} />
              {t('create')}
            </Button>
          </form>
        </Section>
      ) : null}
      {batches.loading && !batches.data ? <Loading /> : null}
      {batches.error ? <ErrorAlert error={batches.error} /> : null}
      {batches.data ? (
        <div data-testid="import-batches">
          <DataTable
            caption={t('batchesCaption', { count: items.length })}
            rows={items}
            rowKey={(b) => b.id}
            empty={
              <EmptyState
                illustration="folder"
                title={t('emptyBatches')}
                description={canRun ? t('emptyBatchesHint') : undefined}
              />
            }
            columns={[
              {
                id: 'number',
                header: t('columns.number'),
                rowHeader: true,
                cell: (b) => (
                  <Link
                    href={`/imports/${b.id}`}
                    className="font-mono text-primary-strong underline decoration-primary/30 underline-offset-4 hover:decoration-2"
                  >
                    {b.number}
                  </Link>
                ),
              },
              { id: 'source', header: t('columns.source'), cell: (b) => b.sourceDescription },
              {
                id: 'status',
                header: t('columns.status'),
                cell: (b) => (
                  <Badge tone={BATCH_TONE[b.status] ?? 'neutral'} icon>
                    {t(`batchStatus.${b.status}`)}
                  </Badge>
                ),
              },
              {
                id: 'at',
                header: t('columns.createdAt'),
                cell: (b) => (
                  <span className="text-sm text-muted-foreground">{format(b.createdAt)}</span>
                ),
              },
            ]}
          />
        </div>
      ) : null}
    </div>
  );
}

function ItemRow({ item, onDone }: { item: Item; onDone: () => void }) {
  const t = useTranslations('core.imports');
  const td = useTranslations('core.documents.common');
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
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 shadow-card"
      data-testid="import-item"
      data-status={item.status}
    >
      <div className="flex flex-wrap items-start gap-3">
        <span
          aria-hidden="true"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-sunken text-primary-strong"
        >
          <FileText {...ICON_PROPS} className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="font-semibold break-words">{item.originalFilename}</p>
          <p className="flex flex-wrap items-center gap-2">
            <Badge tone={ITEM_TONE[item.status] ?? 'neutral'} icon>
              {t(`itemStatus.${item.status}`)}
            </Badge>
            {item.piiSuspected ? (
              <Badge tone="danger" icon={<ShieldAlert {...ICON_PROPS} className="size-4" />}>
                {t('pii')}
              </Badge>
            ) : null}
            {item.ocrApplied ? (
              <Badge tone="neutral" icon={<ScanText {...ICON_PROPS} className="size-4" />}>
                {t('ocr', { confidence: Math.round((item.ocrConfidence ?? 0) * 100) })}
              </Badge>
            ) : null}
            {item.detectedLanguage ? (
              <Badge tone="neutral">{t('language', { language: item.detectedLanguage })}</Badge>
            ) : null}
            {item.duplicateOfItemId ? <Badge tone="warning">{t('duplicate')}</Badge> : null}
            {item.parentItemId ? <Badge tone="neutral">{t('child')}</Badge> : null}
          </p>
          <p className="font-mono text-sm break-all text-muted-foreground">
            {t('fingerprint', { hash: item.sha256 })}
          </p>
        </div>
      </div>
      {item.suggestions?.length ? (
        <p className="rounded-md bg-info-soft px-3 py-2 text-info">
          {t('suggestions', {
            list: item.suggestions.map((s) => `${s.kind} ${s.value}`).join(', '),
          })}
        </p>
      ) : null}
      {error ? <ErrorAlert error={error} /> : null}
      {actionable ? (
        <div className="flex flex-col gap-3 border-t border-border pt-3">
          {item.status !== 'duplicate' ? (
            <div>
              <Button
                size="sm"
                variant="secondary"
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
              >
                <FileCheck2 {...ICON_PROPS} />
                {t('confirm')}
              </Button>
            </div>
          ) : null}
          {open ? (
            <form
              className="grid gap-4 rounded-md border border-border bg-canvas p-4 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run(() => importsApi.confirm(item.id, { ...form, language: 'fr', links: [] }));
              }}
            >
              <FormField id={`${uid}-title`} label={t('form.title')}>
                <input
                  id={`${uid}-title`}
                  className={fieldClass}
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                />
              </FormField>
              <FormField id={`${uid}-type`} label={t('form.type')}>
                <select
                  id={`${uid}-type`}
                  className={fieldClass}
                  value={form.type}
                  onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                >
                  {DOCUMENT_TYPES.filter((d) => d !== 'template').map((d) => (
                    <option key={d} value={d}>
                      {td(`types.${d}`)}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField id={`${uid}-class`} label={t('form.classification')}>
                <input
                  id={`${uid}-class`}
                  className={fieldClass}
                  required
                  value={form.classificationCode}
                  onChange={(e) => setForm((f) => ({ ...f, classificationCode: e.target.value }))}
                />
              </FormField>
              <FormField id={`${uid}-conf`} label={t('form.confidentiality')}>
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
              </FormField>
              <div>
                <Button type="submit" size="sm">
                  <CheckCheck {...ICON_PROPS} />
                  {t('confirmSubmit')}
                </Button>
              </div>
            </form>
          ) : null}
          <div className="flex flex-wrap items-end gap-2">
            <FormField id={`${uid}-reason`} label={t('excludeReason')}>
              <input
                id={`${uid}-reason`}
                className={fieldClass}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </FormField>
            <Button
              size="sm"
              variant="secondary"
              disabled={reason.trim().length < 3}
              onClick={() => void run(() => importsApi.exclude(item.id, reason))}
            >
              <Ban {...ICON_PROPS} />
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
  const format = useDateTime();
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
  const pending = b.items.filter((i) =>
    ['needs_review', 'extracted', 'received', 'duplicate'].includes(i.status),
  ).length;
  const step = b.status === 'completed' ? 4 : b.items.length === 0 ? 1 : pending > 0 ? 2 : 3;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <nav aria-label={t('breadcrumb')}>
        <Link href="/imports" className={buttonClasses('ghost', 'sm', '-ml-3')}>
          <ArrowLeft {...ICON_PROPS} />
          {t('back')}
        </Link>
      </nav>
      <PageHeader
        title={b.number}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2 text-base">
            <span>{b.sourceDescription}</span>
            <Badge tone={BATCH_TONE[b.status] ?? 'neutral'} icon>
              {t(`batchStatus.${b.status}`)}
            </Badge>
            <span className="text-sm">{format(b.createdAt)}</span>
          </span>
        }
        actions={
          b.status !== 'completed' && b.items.length > 0 ? (
            <Button size="lg" onClick={() => void close()} data-testid="close-batch">
              <FileCheck2 {...ICON_PROPS} />
              {t('close')}
            </Button>
          ) : undefined
        }
      />
      <StepIndicator
        label={t('steps.label')}
        steps={[
          { id: 'create', label: t('steps.create') },
          { id: 'upload', label: t('steps.upload') },
          {
            id: 'review',
            label: t('steps.review'),
            description: pending > 0 ? t('steps.pending', { count: pending }) : undefined,
          },
          { id: 'close', label: t('steps.close') },
        ]}
        current={step}
        srCompleted={t('steps.srCompleted')}
        srCurrent={t('steps.srCurrent')}
      />
      <SuccessNotice>{notice}</SuccessNotice>
      {error ? <ErrorAlert error={error} /> : null}
      {b.transferRecordDocumentId ? (
        <Link
          href={`/documents/${b.transferRecordDocumentId}`}
          className={buttonClasses('primary', 'md', 'self-start')}
        >
          <FileText {...ICON_PROPS} />
          {t('transferRecord')}
        </Link>
      ) : null}
      {b.status !== 'completed' ? (
        <Section id={`${uid}-upload`} title={t('upload')} icon={<Upload {...ICON_PROPS} />}>
          <FormField id={`${uid}-files`} label={t('uploadLabel')} hint={t('uploadHint')}>
            <input
              id={`${uid}-files`}
              type="file"
              multiple
              disabled={busy}
              aria-describedby={`${uid}-files-hint`}
              className="block w-full cursor-pointer rounded-lg border-2 border-dashed border-border-strong bg-canvas p-6 text-base file:mr-4 file:min-h-11 file:cursor-pointer file:rounded-md file:border-0 file:bg-primary file:px-4 file:font-semibold file:text-primary-foreground hover:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
              onChange={(e) => void upload(e.target.files)}
              data-testid="import-upload"
            />
          </FormField>
          {busy ? <Loading /> : null}
        </Section>
      ) : null}
      <section aria-labelledby={`${uid}-items`} className="flex flex-col gap-3">
        <h2 id={`${uid}-items`} className="font-display text-xl font-semibold text-primary-strong">
          {t('itemsTitle', { count: b.items.length })}
        </h2>
        {b.items.length === 0 ? (
          <EmptyState
            illustration="inbox"
            title={t('emptyItems')}
            description={t('emptyItemsHint')}
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {b.items.map((i) => (
              <ItemRow key={i.id} item={i} onDone={() => batch.reload()} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
