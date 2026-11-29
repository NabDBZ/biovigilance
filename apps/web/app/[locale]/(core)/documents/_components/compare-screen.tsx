'use client';

import { versionDiffSchema } from '@biovigil/contracts';
import { wordDiff } from '@biovigil/documents/diff/words';
import { Button } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useId, useState } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { documentsApi, request } from '../_lib/api-client';
import { ErrorAlert, Loading, useApi } from './common';

type Block = ReturnType<typeof versionDiffSchema.parse>['blocks'][number];

function Words({ before, after }: { before: string; after: string }) {
  return (
    <>
      {wordDiff(before, after).map((w, i) =>
        w.op === 'equal' ? (
          <span key={i}>{w.text}</span>
        ) : w.op === 'insert' ? (
          <ins key={i} className="bg-success-soft text-foreground">
            {w.text}
          </ins>
        ) : (
          <del key={i} className="bg-danger-soft text-foreground">
            {w.text}
          </del>
        ),
      )}
    </>
  );
}

/** Écran E8 « Comparaison de versions » : côte à côte ou unifié, champs fusionnés. */
export function CompareScreen({ documentId }: { documentId: string }) {
  const t = useTranslations('core.documents.compare');
  const id = useId();
  const params = useSearchParams();
  const [mode, setMode] = useState<'side' | 'unified'>('side');
  const doc = useApi(() => documentsApi.getDocument(documentId), [documentId]);
  const from = params.get('from') ?? doc.data?.effectiveVersion?.id;
  const to = params.get('to') ?? doc.data?.currentVersion.id;
  const diff = useApi(
    () =>
      from && to
        ? request('GET', '/document-versions/compare', {
            query: { from, to },
            schema: versionDiffSchema,
          })
        : Promise.resolve(undefined),
    [from, to],
  );
  const label = (b: Block) => t(`ops.${b.op}`);
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <nav aria-label={t('breadcrumb')}>
        <Link href={`/documents/${documentId}`} className="text-sm text-primary-strong underline">
          {t('back')}
        </Link>
      </nav>
      <h1 className="text-2xl font-bold tracking-tight">
        {t('title', { title: doc.data?.title ?? '' })}
      </h1>
      <div className="flex gap-2" role="group" aria-label={t('modeLabel')}>
        <Button
          variant={mode === 'side' ? 'primary' : 'secondary'}
          aria-pressed={mode === 'side'}
          onClick={() => setMode('side')}
        >
          {t('side')}
        </Button>
        <Button
          variant={mode === 'unified' ? 'primary' : 'secondary'}
          aria-pressed={mode === 'unified'}
          onClick={() => setMode('unified')}
        >
          {t('unified')}
        </Button>
      </div>
      {doc.error ? <ErrorAlert error={doc.error} /> : null}
      {diff.error ? <ErrorAlert error={diff.error} /> : null}
      {!from || !to ? <p className="text-sm text-muted-foreground">{t('noPair')}</p> : null}
      {diff.loading && !diff.data && from && to ? <Loading /> : null}
      {diff.data ? (
        <>
          <section aria-labelledby={`${id}-blocks`} className="flex flex-col gap-2">
            <h2 id={`${id}-blocks`} className="text-lg font-semibold">
              {t('blocks')}
            </h2>
            <ol className="flex flex-col gap-2" data-testid="diff-blocks">
              {diff.data.blocks.map((b, i) => (
                <li
                  key={`${b.path}-${i}`}
                  data-op={b.op}
                  className="rounded-md border border-border p-2 text-sm"
                >
                  <p className="text-xs font-medium text-muted-foreground">{label(b)}</p>
                  {mode === 'side' ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <p>{b.before ?? '—'}</p>
                      <p>{b.after ?? '—'}</p>
                    </div>
                  ) : (
                    <p>
                      <Words before={b.before ?? ''} after={b.after ?? ''} />
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </section>
          <section aria-labelledby={`${id}-fields`} className="flex flex-col gap-2">
            <h2 id={`${id}-fields`} className="text-lg font-semibold">
              {t('fields')}
            </h2>
            {diff.data.mergeFieldChanges.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('noFieldChanges')}</p>
            ) : (
              <ul className="flex flex-col gap-1 text-sm">
                {diff.data.mergeFieldChanges.map((c) => (
                  <li key={c.key}>
                    {t('fieldChange', {
                      key: c.key,
                      before: c.before ?? '—',
                      after: c.after ?? '—',
                    })}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
