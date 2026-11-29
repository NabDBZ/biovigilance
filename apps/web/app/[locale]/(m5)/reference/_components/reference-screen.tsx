'use client';

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useLocale, useTranslations } from 'next-intl';
import { m5Api, type M5ReferenceVersion } from '../../_lib/api-client';
import { ErrorAlert, Loading, PageHeader, useApi, useFormatDate } from '../../_components/common';
import { M5Nav } from '../../_components/m5-nav';

function VersionsTable({ caption, rows }: { caption: string; rows: M5ReferenceVersion[] }) {
  const t = useTranslations('m5.reference');
  const ts = useTranslations('m5.refStatuses');
  const tv = useTranslations('m5.verifications');
  const locale = useLocale();
  const fmt = useFormatDate();
  return (
    <Table>
      <TableCaption>{caption}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{t('code')}</TableHead>
          <TableHead scope="col">{t('version')}</TableHead>
          <TableHead scope="col">{t('label')}</TableHead>
          <TableHead scope="col">{t('value')}</TableHead>
          <TableHead scope="col">{t('effective')}</TableHead>
          <TableHead scope="col">{t('status')}</TableHead>
          <TableHead scope="col">{t('verification')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.id}>
            <TableHead scope="row">{r.code}</TableHead>
            <TableCell>{r.version}</TableCell>
            <TableCell>{locale === 'en' ? r.labelEn : r.labelFr}</TableCell>
            <TableCell>
              {r.amountCad !== null
                ? t('amount', { value: r.amountCad })
                : r.totalDays !== null
                  ? t('days', { value: r.totalDays })
                  : '—'}
            </TableCell>
            <TableCell>{fmt(r.effectiveFrom)}</TableCell>
            <TableCell>{ts(r.status)}</TableCell>
            <TableCell>{tv(r.verification)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Écran E12 « Référentiel des normes et frais » : versions, dates d'effet, double vérification. */
export function ReferenceScreen() {
  const t = useTranslations('m5.reference');
  const fees = useApi(() => m5Api.reference('fees'), []);
  const standards = useApi(() => m5Api.reference('standards'), []);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M5Nav current="reference" />
      {fees.loading || standards.loading ? <Loading /> : null}
      {fees.error ? <ErrorAlert error={fees.error} /> : null}
      {fees.data ? <VersionsTable caption={t('fees')} rows={fees.data} /> : null}
      {standards.data ? <VersionsTable caption={t('standards')} rows={standards.data} /> : null}
    </div>
  );
}
