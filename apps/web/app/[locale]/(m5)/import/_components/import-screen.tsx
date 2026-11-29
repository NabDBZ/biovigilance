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
import { useState } from 'react';
import { m5Api, type M5LegacyReport } from '../../_lib/api-client';
import { ErrorAlert, PageHeader } from '../../_components/common';
import { M5Nav } from '../../_components/m5-nav';

/** Fichiers de la documentation antérieure (§5.4 ; chemins sous `packages/db/seed/m5/legacy`). */
export const LEGACY_FILES = [
  'timeline.json',
  'revision.md',
  'review2/R1_exactitude.md',
  'review2/R2_finances_calendrier.md',
  'trousse/README.md',
  'trousse/NOTES-logique.md',
  'roi2/model_d.json',
  'agent2_etapes.md',
] as const;

/** Écran E15 « Import initial » : essai à blanc, rapport (comptes, anomalies). */
export function ImportScreen() {
  const t = useTranslations('m5.import');
  const [files, setFiles] = useState<string[]>([...LEGACY_FILES]);
  const [dryRun, setDryRun] = useState(true);
  const [report, setReport] = useState<M5LegacyReport>();
  const [error, setError] = useState<unknown>();
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M5Nav current="import" />
      <form
        className="flex flex-col gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(undefined);
          try {
            setReport(await m5Api.legacyImport({ files, mappingVersion: '1.0', dryRun }));
          } catch (err) {
            setError(err);
          }
        }}
      >
        <fieldset className="flex flex-col gap-1">
          <legend className="font-medium">{t('files')}</legend>
          {LEGACY_FILES.map((f) => (
            <label key={f} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={files.includes(f)}
                onChange={(e) =>
                  setFiles(e.target.checked ? [...files, f] : files.filter((x) => x !== f))
                }
              />
              {f}
            </label>
          ))}
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
          {t('dryRun')}
        </label>
        <Button type="submit" disabled={files.length === 0}>
          {t('run')}
        </Button>
      </form>
      {error ? <ErrorAlert error={error} /> : null}
      {report ? (
        <section aria-label={t('report')} className="flex flex-col gap-4" data-testid="report">
          <Table>
            <TableCaption>{t('countsCaption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('entity')}</TableHead>
                <TableHead scope="col">{t('count')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.counts.map((c) => (
                <TableRow key={c.entity}>
                  <TableHead scope="row">{c.entity}</TableHead>
                  <TableCell>{c.count}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Table>
            <TableCaption>{t('anomaliesCaption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('file')}</TableHead>
                <TableHead scope="col">{t('code')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.anomalies.map((a, i) => (
                <TableRow key={`${a.file}-${i}`}>
                  <TableHead scope="row">{a.file}</TableHead>
                  <TableCell>{a.code}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      ) : null}
    </div>
  );
}
