'use client';

import { SUBMISSION_AUTHORITIES, SUBMISSION_CHANNELS } from '@biovigil/contracts';
import { M6_TRANSMISSION_STATUSES } from '@biovigil/contracts/m6';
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
import { useId, useState } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m6Api } from '../../_lib/api-client';
import {
  DateTime,
  Due,
  ErrorAlert,
  Loading,
  M6Nav,
  PageHeader,
  StatusPill,
  fieldClass,
  labelClass,
  useApi,
  useAuthorityLabel,
  useChannelLabel,
} from '../../_components/common';

/** Début et fin par défaut de l'export : les 12 derniers mois. */
function defaultWindow(): { from: string; to: string } {
  const now = new Date();
  const from = new Date(now.getTime() - 365 * 86_400_000);
  return { from: from.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
}

/** Écran « Journal des transmissions » : tableau filtrable et export audité. */
export function TransmissionsScreen({ queueOnly = false }: { queueOnly?: boolean }) {
  const t = useTranslations('m6.transmissions');
  const tq = useTranslations('m6.queue');
  const tb = useTranslations('m6.board');
  const ts = useTranslations('m6.statuses');
  const uid = useId();
  const authorityLabel = useAuthorityLabel();
  const channelLabel = useChannelLabel();
  const [authority, setAuthority] = useState('');
  const [channel, setChannel] = useState('');
  const [status, setStatus] = useState('');
  const [win, setWin] = useState(defaultWindow);
  const list = useApi(
    () =>
      m6Api.transmissions({
        authority: authority || undefined,
        channel: channel || undefined,
        status: queueOnly ? 'queued,sending,failed_transport' : status || undefined,
        from: queueOnly ? undefined : `${win.from}T00:00:00.000Z`,
        to: queueOnly ? undefined : `${win.to}T23:59:59.999Z`,
      }),
    [authority, channel, status, win.from, win.to, queueOnly],
  );
  const board = useApi(() => m6Api.board('transmissions'), []);
  if (list.error) return <ErrorAlert error={list.error} />;
  const boardOf = (id: string) => board.data?.items.find((i) => i.id === id);
  const title = queueOnly ? tq('title') : t('title');
  const select = (
    id: string,
    label: string,
    value: string,
    set: (v: string) => void,
    options: readonly string[],
    text: (v: string) => string,
  ) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <select id={id} className={fieldClass} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">{t('all')}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {text(o)}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={title} intro={queueOnly ? tq('intro') : t('intro')} />
      <M6Nav current={queueOnly ? 'queue' : 'transmissions'} />
      {queueOnly ? <p className="text-sm">{tq('lockNote')}</p> : null}
      <form
        className="flex flex-wrap items-end gap-3"
        aria-label={t('caption')}
        onSubmit={(e) => e.preventDefault()}
      >
        {select(
          `${uid}-au`,
          t('authority'),
          authority,
          setAuthority,
          SUBMISSION_AUTHORITIES,
          authorityLabel,
        )}
        {select(`${uid}-ch`, t('channel'), channel, setChannel, SUBMISSION_CHANNELS, channelLabel)}
        {queueOnly
          ? null
          : select(`${uid}-st`, t('status'), status, setStatus, M6_TRANSMISSION_STATUSES, (s) =>
              ts(s as 'queued'),
            )}
        {queueOnly ? null : (
          <>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-from`} className={labelClass}>
                {t('from')}
              </label>
              <input
                id={`${uid}-from`}
                type="date"
                className={fieldClass}
                value={win.from}
                onChange={(e) => setWin({ ...win, from: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${uid}-to`} className={labelClass}>
                {t('to')}
              </label>
              <input
                id={`${uid}-to`}
                type="date"
                className={fieldClass}
                value={win.to}
                onChange={(e) => setWin({ ...win, to: e.target.value })}
              />
            </div>
          </>
        )}
      </form>
      {list.loading ? <Loading /> : null}
      {list.data ? (
        <Table data-testid="transmissions">
          <TableCaption>{queueOnly ? tq('caption') : t('caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{tb('label')}</TableHead>
              <TableHead scope="col">{t('channel')}</TableHead>
              <TableHead scope="col">{tb('status')}</TableHead>
              <TableHead scope="col">{tb('due')}</TableHead>
              <TableHead scope="col">{tb('owner')}</TableHead>
              <TableHead scope="col">{tb('nextAction')}</TableHead>
              <TableHead scope="col">{t('queuedAt')}</TableHead>
              <TableHead scope="col">{t('receipt')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.data.items.map((x) => {
              const b = boardOf(x.id);
              return (
                <TableRow key={x.id} data-testid="transmission-row">
                  <TableCell>
                    <Link
                      href={`/submissions/transmissions/${x.id}`}
                      className="font-semibold text-primary-strong underline"
                    >
                      {x.id.slice(0, 8)}
                    </Link>
                    {b?.authority ? (
                      <span className="block text-xs">{authorityLabel(b.authority)}</span>
                    ) : null}
                  </TableCell>
                  <TableCell>{channelLabel(x.channel)}</TableCell>
                  <TableCell>
                    <StatusPill status={x.status} />
                  </TableCell>
                  <TableCell>
                    <Due dueAt={b?.dueAt} />
                  </TableCell>
                  <TableCell>
                    {b?.owner.role ? tb(`owners.${b.owner.role}` as 'owners.qa') : '—'}
                  </TableCell>
                  <TableCell>{b ? tb(`actions.${b.nextAction}`) : '—'}</TableCell>
                  <TableCell>
                    <DateTime iso={x.queuedAt} />
                  </TableCell>
                  <TableCell>
                    <DateTime iso={x.hcOfficialReceiptAt} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : null}
      {queueOnly ? null : (
        <p className="flex flex-wrap gap-4 text-sm">
          <a
            className="font-semibold text-primary-strong underline"
            href={m6Api.exportUrl('csv', `${win.from}T00:00:00.000Z`, `${win.to}T23:59:59.999Z`)}
          >
            {t('exportCsv')}
          </a>
          <a
            className="font-semibold text-primary-strong underline"
            href={m6Api.exportUrl('pdf', `${win.from}T00:00:00.000Z`, `${win.to}T23:59:59.999Z`)}
          >
            {t('exportPdf')}
          </a>
        </p>
      )}
    </div>
  );
}
