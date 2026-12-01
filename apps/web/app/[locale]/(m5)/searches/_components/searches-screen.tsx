'use client';

import {
  Button,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { m5Api } from '../../_lib/api-client';
import { ErrorAlert, Loading, PageHeader, useApi, useFormatDate } from '../../_components/common';
import { M5Nav } from '../../_components/m5-nav';

const field =
  'min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground hover:border-primary focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';

/** Écran E10 « Registre des recherches » : recherche plein texte, nouvelle recherche manuelle. */
export function SearchesScreen() {
  const t = useTranslations('m5.searches');
  const tv = useTranslations('m5.verifications');
  const fmt = useFormatDate();
  const uid = useId();
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState<string>();
  const list = useApi(() => m5Api.searches(applied), [applied]);
  const [form, setForm] = useState({
    sourceDetail: 'web_search',
    queryText: '',
    resultSummary: '',
    endpointUrl: '',
  });
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<unknown>();
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M5Nav current="searches" />
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied(q || undefined);
        }}
      >
        <label htmlFor={`${uid}-q`} className="flex flex-col text-sm">
          {t('q')}
          <input
            id={`${uid}-q`}
            className={field}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <Button type="submit" variant="secondary">
          {t('filter')}
        </Button>
      </form>
      {list.loading ? <Loading /> : null}
      {list.error ? <ErrorAlert error={list.error} /> : null}
      {list.data ? (
        <Table data-testid="searches">
          <TableCaption>{t('caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('query')}</TableHead>
              <TableHead scope="col">{t('source')}</TableHead>
              <TableHead scope="col">{t('performedBy')}</TableHead>
              <TableHead scope="col">{t('performedAt')}</TableHead>
              <TableHead scope="col">{t('summary')}</TableHead>
              <TableHead scope="col">{t('verification')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.data.items.map((s) => (
              <TableRow key={s.searchRecordId}>
                <TableHead scope="row">{s.queryText}</TableHead>
                <TableCell>{s.sourceDetail}</TableCell>
                <TableCell>{s.performedBy}</TableCell>
                <TableCell>{fmt(s.performedAt)}</TableCell>
                <TableCell>{s.resultSummary}</TableCell>
                <TableCell>{tv(s.verification)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
      <form
        className="flex flex-col gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(undefined);
          try {
            await m5Api.createSearch({
              sourceDetail: form.sourceDetail,
              queryText: form.queryText,
              resultSummary: form.resultSummary,
              ...(form.endpointUrl ? { endpointUrl: form.endpointUrl } : {}),
            });
            setStatus(t('created'));
            list.reload();
          } catch (err) {
            setError(err);
          }
        }}
      >
        <fieldset className="grid grid-cols-1 gap-2 md:grid-cols-2">
          <legend className="font-medium">{t('newLegend')}</legend>
          <label className="flex flex-col text-sm">
            {t('sourceDetail')}
            <input
              required
              pattern="[a-z][a-z0-9_]*"
              className={field}
              value={form.sourceDetail}
              onChange={(e) => setForm({ ...form, sourceDetail: e.target.value })}
            />
          </label>
          <label className="flex flex-col text-sm">
            {t('endpointUrl')}
            <input
              type="url"
              className={field}
              value={form.endpointUrl}
              onChange={(e) => setForm({ ...form, endpointUrl: e.target.value })}
            />
          </label>
          <label className="flex flex-col text-sm">
            {t('queryText')}
            <input
              required
              className={field}
              value={form.queryText}
              onChange={(e) => setForm({ ...form, queryText: e.target.value })}
            />
          </label>
          <label className="flex flex-col text-sm">
            {t('resultSummary')}
            <input
              required
              className={field}
              value={form.resultSummary}
              onChange={(e) => setForm({ ...form, resultSummary: e.target.value })}
            />
          </label>
        </fieldset>
        <Button type="submit">{t('create')}</Button>
      </form>
      {status ? <p role="status">{status}</p> : null}
      {error ? <ErrorAlert error={error} /> : null}
    </div>
  );
}
