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
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m6Api } from '../../_lib/api-client';
import { startM6Signature } from '../../_lib/sign';
import {
  BoardSection,
  DateTime,
  ErrorAlert,
  Loading,
  M6Nav,
  PageHeader,
  useApi,
} from '../../_components/common';

/** Écran « Rapprochement » : anomalies par rapport, revue signée (`reviewed`) par `qa`. */
export function ReconciliationScreen() {
  const t = useTranslations('m6.reconciliation');
  const locale = useLocale();
  const list = useApi(() => m6Api.reconciliations(), []);
  const [error, setError] = useState<unknown>();
  if (list.loading) return <Loading />;
  if (list.error || !list.data) return <ErrorAlert error={list.error} />;
  const review = async (id: string) => {
    setError(undefined);
    try {
      const challenge = await m6Api.reviewChallenge(id);
      startM6Signature(challenge, { kind: 'reconciliation', reconciliationId: id }, locale);
    } catch (e) {
      setError(e);
    }
  };
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M6Nav current="reconciliation" />
      <BoardSection section="reconciliation" caption={t('title')} />
      <Table data-testid="reconciliations">
        <TableCaption>{t('caption')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t('run')}</TableHead>
            <TableHead scope="col">{t('period')}</TableHead>
            <TableHead scope="col">{t('checked')}</TableHead>
            <TableHead scope="col">{t('anomalies')}</TableHead>
            <TableHead scope="col">{t('reviewed')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.data.items.map((r) => (
            <TableRow key={r.id}>
              <TableCell>
                <DateTime iso={r.runAt} />
              </TableCell>
              <TableCell>
                <DateTime iso={r.periodFrom} dateOnly />
              </TableCell>
              <TableCell>{r.checkedCount}</TableCell>
              <TableCell>
                {r.anomalies.length === 0 ? (
                  t('anomaliesNone')
                ) : (
                  <ul className="flex flex-col gap-1">
                    {r.anomalies.map((a) => (
                      <li key={`${a.transmissionId}-${a.code}`}>
                        {t(`codes.${a.code}`)} :{' '}
                        {a.code === 'unmatched_acknowledgement' ? (
                          t('ackId', { id: a.transmissionId.slice(0, 8) })
                        ) : (
                          <Link
                            href={`/submissions/transmissions/${a.transmissionId}`}
                            className="font-semibold text-primary-strong underline"
                          >
                            {t('openTransmission')} {a.transmissionId.slice(0, 8)}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </TableCell>
              <TableCell>
                {r.reviewedAt ? (
                  t('reviewedAt', { date: r.reviewedAt.slice(0, 10) })
                ) : (
                  <Button type="button" onClick={() => review(r.id)}>
                    {t('review')}
                    <span className="sr-only"> — {r.periodFrom.slice(0, 10)}</span>
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {error ? <ErrorAlert error={error} /> : null}
    </div>
  );
}
