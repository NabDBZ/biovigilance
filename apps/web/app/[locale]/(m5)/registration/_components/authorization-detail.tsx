'use client';

import { useTranslations } from 'next-intl';
import { Link } from '../../../../../i18n/navigation';
import { m5Api } from '../../_lib/api-client';
import { authTone, displayedDue, nextAction, ownerRole } from '../../_lib/model';
import {
  ErrorAlert,
  Loading,
  PageHeader,
  Pill,
  useApi,
  useFormatDate,
} from '../../_components/common';

/** Écran E3 « Fiche autorisation » : état, horloge de la norme, frais, dates, prochaine action. */
export function AuthorizationDetail({ id }: { id: string }) {
  const t = useTranslations('m5.authorization');
  const ts = useTranslations('m5.subtypes');
  const tst = useTranslations('m5.statuses');
  const ta = useTranslations('m5.actions');
  const tr = useTranslations('m5.roles');
  const fmt = useFormatDate();
  const a = useApi(() => m5Api.authorization(id), [id]);
  if (a.loading) return <Loading />;
  if (a.error || !a.data) return <ErrorAlert error={a.error} />;
  const v = a.data;
  const due = displayedDue(v);
  const next = nextAction(v.status);
  const rows: [string, string][] = [
    [t('fields.status'), tst(v.status)],
    [t('fields.owner'), tr(ownerRole(v.subtype))],
    [t('fields.next'), next ? ta(next) : '—'],
    [t('fields.due'), due ? fmt(due.at) : '—'],
    [t('fields.dossier'), v.dossierNumber ?? '—'],
    [t('fields.standard'), v.serviceStandardCode ?? '—'],
    [t('fields.submitted'), fmt(v.submittedAt)],
    [t('fields.acknowledged'), fmt(v.acknowledgedAt)],
    [t('fields.clockStopped'), String(v.clockStoppedDays)],
    [t('fields.feeCode'), v.feeCode ?? '—'],
    [t('fields.feeExpected'), v.feeExpectedCad ?? '—'],
    [t('fields.sme'), v.feeSmeApplied ? t('yes') : t('no')],
    [t('fields.credit'), v.feeCreditApplied ? t('yes') : t('no')],
    [t('fields.issued'), fmt(v.issuedAt)],
    [t('fields.expires'), fmt(v.expiresAt)],
  ];
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <Link href="/registration" className="text-sm underline">
        {t('back')}
      </Link>
      <PageHeader title={ts(v.subtype)} />
      <p>
        <Pill tone={authTone(v.status)}>{tst(v.status)}</Pill>
      </p>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 md:grid-cols-2">
        {rows.map(([k, val]) => (
          <div key={k} className="flex flex-col">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd>{val}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
