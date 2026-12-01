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

/** Écran E11 « Sources et connecteurs » : santé, exécution, téléversement (mode dégradé). */
export function SourcesScreen() {
  const t = useTranslations('m5.sources');
  const tc = useTranslations('m5.common2');
  const fmt = useFormatDate();
  const uid = useId();
  const sources = useApi(() => m5Api.sources(), []);
  const [code, setCode] = useState('');
  const [file, setFile] = useState<File>();
  const [sourceUrl, setSourceUrl] = useState('');
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<unknown>();
  const items = sources.data?.items ?? [];
  const selected = code || items[0]?.code || '';
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M5Nav current="sources" />
      {status ? <p role="status">{status}</p> : null}
      {error ? <ErrorAlert error={error} /> : null}
      {sources.loading ? <Loading /> : null}
      {sources.error ? <ErrorAlert error={sources.error} /> : null}
      {sources.data ? (
        <Table data-testid="sources">
          <TableCaption>{t('caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('code')}</TableHead>
              <TableHead scope="col">{t('name')}</TableHead>
              <TableHead scope="col">{t('enabled')}</TableHead>
              <TableHead scope="col">{t('lastSuccess')}</TableHead>
              <TableHead scope="col">{t('failures')}</TableHead>
              <TableHead scope="col">{t('licence')}</TableHead>
              <TableHead scope="col">{t('run')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((s) => (
              <TableRow key={s.id}>
                <TableHead scope="row">{s.code}</TableHead>
                <TableCell>{s.name}</TableCell>
                <TableCell>{s.enabled ? tc('yes') : tc('no')}</TableCell>
                <TableCell>{fmt(s.lastSuccessAt)}</TableCell>
                <TableCell>{s.consecutiveFailures}</TableCell>
                <TableCell>
                  {s.licence}
                  {s.attribution ? <span className="block text-xs">{s.attribution}</span> : null}
                </TableCell>
                <TableCell>
                  <Button
                    type="button"
                    size="sm"
                    aria-label={`${t('run')} ${s.code}`}
                    onClick={async () => {
                      setError(undefined);
                      try {
                        await m5Api.runSource(s.code);
                        setStatus(t('runDone'));
                      } catch (e) {
                        setError(e);
                      }
                    }}
                  >
                    {t('run')}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
      <form
        className="flex flex-col gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!file || !selected) return;
          setError(undefined);
          try {
            const stored = await m5Api.uploadFile(file);
            await m5Api.uploadSource(selected, {
              fileId: stored.fileId,
              retrievedAt: new Date().toISOString(),
              ...(sourceUrl ? { sourceUrl } : {}),
            });
            setStatus(t('uploaded'));
          } catch (err) {
            setError(err);
          }
        }}
      >
        <fieldset className="grid grid-cols-1 gap-2 md:grid-cols-3">
          <legend className="font-medium">{t('uploadLegend')}</legend>
          <label htmlFor={`${uid}-src`} className="flex flex-col text-sm">
            {t('uploadSource')}
            <select
              id={`${uid}-src`}
              className={field}
              value={selected}
              onChange={(e) => setCode(e.target.value)}
            >
              {items.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor={`${uid}-file`} className="flex flex-col text-sm">
            {t('file')}
            <input
              id={`${uid}-file`}
              type="file"
              required
              className={field}
              onChange={(e) => setFile(e.target.files?.[0])}
            />
          </label>
          <label htmlFor={`${uid}-url`} className="flex flex-col text-sm">
            {t('sourceUrl')}
            <input
              id={`${uid}-url`}
              type="url"
              className={field}
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
            />
          </label>
        </fieldset>
        <Button type="submit">{t('upload')}</Button>
      </form>
    </div>
  );
}
