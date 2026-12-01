'use client';

import { SUBMISSION_CHANNELS } from '@biovigil/contracts';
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
import { m6Api } from '../../_lib/api-client';
import {
  BoardSection,
  DateTime,
  ErrorAlert,
  Loading,
  M6Nav,
  Notice,
  PageHeader,
  fieldClass,
  labelClass,
  useApi,
  useAuthorityLabel,
  useChannelLabel,
} from '../../_components/common';

/** Écran « Pannes et repli » : pannes ouvertes, échéances menacées, déclaration et clôture. */
export function OutagesScreen() {
  const t = useTranslations('m6.outages');
  const uid = useId();
  const channelLabel = useChannelLabel();
  const authorityLabel = useAuthorityLabel();
  const list = useApi(() => m6Api.outages(), []);
  const [channel, setChannel] = useState('email');
  const [description, setDescription] = useState('');
  const [closing, setClosing] = useState<string>();
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<unknown>();
  if (list.loading) return <Loading />;
  if (list.error || !list.data) return <ErrorAlert error={list.error} />;
  const act = async (fn: () => Promise<unknown>, message: string) => {
    setError(undefined);
    setNotice(undefined);
    try {
      await fn();
      setNotice(message);
      list.reload();
    } catch (e) {
      setError(e);
    }
  };
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M6Nav current="outages" />
      <BoardSection section="outages" caption={t('title')} />
      <Table data-testid="outages">
        <TableCaption>{t('caption')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t('channel')}</TableHead>
            <TableHead scope="col">{t('authority')}</TableHead>
            <TableHead scope="col">{t('since')}</TableHead>
            <TableHead scope="col">{t('description')}</TableHead>
            <TableHead scope="col">{t('threatened')}</TableHead>
            <TableHead scope="col">{t('state')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.data.items.map((o) => (
            <TableRow key={o.id}>
              <TableCell>{channelLabel(o.channel)}</TableCell>
              <TableCell>{o.authority ? authorityLabel(o.authority) : '—'}</TableCell>
              <TableCell>
                <DateTime iso={o.startedAt} />
              </TableCell>
              <TableCell>{o.description}</TableCell>
              <TableCell>
                {t('threatenedCount', { count: o.threatenedSubmissionIds.length })}
              </TableCell>
              <TableCell>
                {o.endedAt ? (
                  <>
                    {t('ended')} <DateTime iso={o.endedAt} />
                  </>
                ) : (
                  <Button type="button" variant="secondary" onClick={() => setClosing(o.id)}>
                    {t('close')}
                    <span className="sr-only"> — {channelLabel(o.channel)}</span>
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="text-sm">{t('fallbackHint')}</p>
      {closing ? (
        <form
          className="flex max-w-md flex-col gap-2"
          aria-label={t('close')}
          onSubmit={(e) => {
            e.preventDefault();
            const id = closing;
            void act(() => m6Api.closeOutage(id, reason.trim()), t('closed')).then(() => {
              setClosing(undefined);
              setReason('');
            });
          }}
        >
          <label htmlFor={`${uid}-cr`} className={labelClass}>
            {t('closeReason')}
          </label>
          <input
            id={`${uid}-cr`}
            className={fieldClass}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
          />
          <Button type="submit">{t('close')}</Button>
        </form>
      ) : null}
      <form
        className="flex max-w-md flex-col gap-3"
        aria-label={t('declare')}
        onSubmit={(e) => {
          e.preventDefault();
          void act(
            () => m6Api.declareOutage({ channel, description: description.trim() }),
            t('declared'),
          ).then(() => setDescription(''));
        }}
      >
        <h2 className="font-display text-xl font-semibold text-primary-strong">{t('declare')}</h2>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${uid}-ch`} className={labelClass}>
            {t('channel')}
          </label>
          <select
            id={`${uid}-ch`}
            className={fieldClass}
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
          >
            {SUBMISSION_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {channelLabel(c)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${uid}-de`} className={labelClass}>
            {t('description')}
          </label>
          <input
            id={`${uid}-de`}
            className={fieldClass}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />
        </div>
        <Button type="submit">{t('declare')}</Button>
      </form>
      {notice ? <Notice>{notice}</Notice> : null}
      {error ? <ErrorAlert error={error} /> : null}
    </div>
  );
}
