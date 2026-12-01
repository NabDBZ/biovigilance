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
import { Link } from '../../../../../i18n/navigation';
import { m6Api } from '../../_lib/api-client';
import {
  BoardSection,
  ErrorAlert,
  Loading,
  M6Nav,
  Notice,
  PageHeader,
  StatusPill,
  fieldClass,
  labelClass,
  useApi,
} from '../../_components/common';

/** Écran « Dossiers » : numéros, formats, séquences, transaction en vol, demandes de numéro. */
export function DossiersScreen() {
  const t = useTranslations('m6.dossiers');
  const tc = useTranslations('m6.common');
  const uid = useId();
  const list = useApi(() => m6Api.dossiers(), []);
  const [code, setCode] = useState('');
  const [format, setFormat] = useState<'non_ectd' | 'ectd'>('non_ectd');
  const [reason, setReason] = useState('');
  const [planned, setPlanned] = useState('');
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<unknown>();
  if (list.loading) return <Loading />;
  if (list.error || !list.data) return <ErrorAlert error={list.error} />;
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    setStatus(undefined);
    try {
      await m6Api.createDossier({
        dossierCode: code.trim(),
        format,
        kind: 'human_drug',
        reason: reason.trim(),
      });
      setStatus(tc('saved'));
      setCode('');
      list.reload();
    } catch (err) {
      setError(err);
    }
  };
  const request = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    setStatus(undefined);
    try {
      await m6Api.requestDossierId({ plannedFilingDate: planned });
      setStatus(t('requestSent'));
      list.reload();
    } catch (err) {
      setError(err);
    }
  };
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M6Nav current="dossiers" />
      <Table data-testid="dossiers">
        <TableCaption>{t('caption')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t('code')}</TableHead>
            <TableHead scope="col">{t('format')}</TableHead>
            <TableHead scope="col">{t('kind')}</TableHead>
            <TableHead scope="col">{t('status')}</TableHead>
            <TableHead scope="col">{t('lastSequence')}</TableHead>
            <TableHead scope="col">{t('inFlight')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.data.items.map((d) => (
            <TableRow key={d.id}>
              <TableCell>{d.dossierCode}</TableCell>
              <TableCell>{t(`formats.${d.format}`)}</TableCell>
              <TableCell>{t(`kinds.${d.kind}`)}</TableCell>
              <TableCell>
                <StatusPill status={d.status} />
              </TableCell>
              <TableCell>{d.lastSequence ?? '—'}</TableCell>
              <TableCell>
                {d.inFlightTransmissionId ? (
                  <Link
                    href={`/submissions/transmissions/${d.inFlightTransmissionId}`}
                    className="font-semibold text-primary-strong underline"
                  >
                    {d.inFlightTransmissionId.slice(0, 8)}
                  </Link>
                ) : (
                  tc('none')
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <section aria-labelledby={`${uid}-req`} className="flex flex-col gap-2">
        <h2 id={`${uid}-req`} className="font-display text-xl font-semibold text-primary-strong">
          {t('requestsTitle')}
        </h2>
        <BoardSection section="dossiers" caption={t('requestsTitle')} />
      </section>
      <div className="grid gap-6 md:grid-cols-2">
        <form onSubmit={create} className="flex flex-col gap-3" aria-label={t('create')}>
          <h2 className="font-display text-xl font-semibold text-primary-strong">{t('create')}</h2>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${uid}-code`} className={labelClass}>
              {t('code')} ({t('codeHint')})
            </label>
            <input
              id={`${uid}-code`}
              className={fieldClass}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${uid}-format`} className={labelClass}>
              {t('format')}
            </label>
            <select
              id={`${uid}-format`}
              className={fieldClass}
              value={format}
              onChange={(e) => setFormat(e.target.value as 'non_ectd' | 'ectd')}
            >
              <option value="non_ectd">{t('formats.non_ectd')}</option>
              <option value="ectd">{t('formats.ectd')}</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${uid}-reason`} className={labelClass}>
              {tc('reason')}
            </label>
            <input
              id={`${uid}-reason`}
              className={fieldClass}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </div>
          <Button type="submit" variant="secondary">
            {t('create')}
          </Button>
        </form>
        <form onSubmit={request} className="flex flex-col gap-3" aria-label={t('request')}>
          <h2 className="font-display text-xl font-semibold text-primary-strong">{t('request')}</h2>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${uid}-date`} className={labelClass}>
              {t('plannedFilingDate')}
            </label>
            <input
              id={`${uid}-date`}
              type="date"
              className={fieldClass}
              value={planned}
              onChange={(e) => setPlanned(e.target.value)}
              required
            />
          </div>
          <Button type="submit" variant="secondary">
            {t('request')}
          </Button>
        </form>
      </div>
      {status ? <Notice>{status}</Notice> : null}
      {error ? <ErrorAlert error={error} /> : null}
    </div>
  );
}
