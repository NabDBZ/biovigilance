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
import { useTranslations } from 'next-intl';
import { Link } from '../../../../../i18n/navigation';
import { m5Api } from '../../_lib/api-client';
import { authTone, milestoneTone } from '../../_lib/model';
import { ErrorAlert, Loading, PageHeader, Pill, useApi } from '../../_components/common';
import { M5Nav } from '../../_components/m5-nav';

/** Écran E2 « Fiche produit » : teneurs et DIN, autorisations, jalons, concédant retenu. */
export function ProductDetail({ id }: { id: string }) {
  const t = useTranslations('m5.product');
  const ts = useTranslations('m5.subtypes');
  const tst = useTranslations('m5.statuses');
  const tm = useTranslations('m5.milestoneStatuses');
  const tc = useTranslations('m5.common2');
  const reg = useApi(() => m5Api.productRegistration(id), [id]);
  const products = useApi(() => m5Api.products(), []);
  if (reg.loading) return <Loading />;
  if (reg.error || !reg.data) return <ErrorAlert error={reg.error} />;
  const r = reg.data;
  const name = products.data?.items.find((p) => p.id === id)?.brandName ?? t('title');
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <Link href="/registration" className="text-sm underline">
        {t('back')}
      </Link>
      <PageHeader title={name} />
      <M5Nav />
      <Table data-testid="presentations">
        <TableCaption>{t('presentations')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t('strength')}</TableHead>
            <TableHead scope="col">{t('din')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {r.presentations.map((p) => (
            <TableRow key={p.presentationId}>
              <TableHead scope="row">{p.strength ?? tc('none')}</TableHead>
              <TableCell>{p.din ?? t('dinPending')}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Table>
        <TableCaption>{t('authorizations')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t('subtype')}</TableHead>
            <TableHead scope="col">{t('status')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {r.authorizations.map((a) => (
            <TableRow key={a.id}>
              <TableHead scope="row">
                <Link
                  href={`/registration/authorizations/${a.id}`}
                  className="font-semibold text-primary-strong underline"
                >
                  {ts(a.subtype)}
                </Link>
              </TableHead>
              <TableCell>
                <Pill tone={authTone(a.status)}>{tst(a.status)}</Pill>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Table>
        <TableCaption>{t('milestones')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t('planCode')}</TableHead>
            <TableHead scope="col">{t('status')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {r.milestones.map((m) => (
            <TableRow key={m.milestoneId}>
              <TableHead scope="row">{m.planCode}</TableHead>
              <TableCell>
                <Pill tone={milestoneTone(m.status)}>{tm(m.status)}</Pill>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p>
        {t('licensor')} : {r.licensorPartnerId ?? tc('none')}
      </p>
    </div>
  );
}
