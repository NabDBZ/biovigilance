'use client';

/**
 * Suivi des accusés (§9.8) : messages E2B envoyés et leurs ACK (AA, AE, AR), messages sans ACK
 * signalés, rejets en évidence. Aucune PII.
 */
import {
  Badge,
  EmptyState,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { Link } from '../../../../../i18n/navigation';
import { m1Api } from '../_lib/api-client';
import { DateTime, PvPage, Status, useApi, useM1T } from './common';

/** Écran des accusés. */
export function AcksScreen() {
  const t = useM1T('m1');
  const list = useApi(() => m1Api.messages(), []);
  return (
    <PvPage title={t('acks.title')} description={t('acks.description')}>
      <Status loading={list.loading} error={list.error} />
      {list.data ? (
        list.data.items.length === 0 ? (
          <EmptyState headingLevel={2} illustration="inbox" title={t('acks.empty')} />
        ) : (
          <Table>
            <TableCaption>{t('acks.caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('acks.case')}</TableHead>
                <TableHead>{t('acks.message')}</TableHead>
                <TableHead>{t('acks.status')}</TableHead>
                <TableHead>{t('acks.sentAt')}</TableHead>
                <TableHead>{t('acks.ack')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.items.map((m) => {
                const last = m.acks.at(-1);
                return (
                  <TableRow key={m.id} data-testid="ack-row">
                    <TableCell>
                      <Link
                        href={`/pv/cases/${m.caseId}`}
                        className="font-mono font-semibold text-primary-strong underline"
                      >
                        {m.caseNumber}
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono">{m.messageNumber}</TableCell>
                    <TableCell>
                      <Badge tone="neutral" icon>
                        {t(`messageStatuses.${m.status}`)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {m.sentAt ? <DateTime iso={m.sentAt} /> : t('common.empty')}
                    </TableCell>
                    <TableCell>
                      {last ? (
                        <Badge tone={last.batchCode === 'AA' ? 'success' : 'danger'}>
                          {t(`ackCodes.${last.batchCode}`)}
                        </Badge>
                      ) : (
                        <Badge tone={m.status === 'sent' ? 'warning' : 'neutral'}>
                          {t('acks.pending')}
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )
      ) : null}
    </PvPage>
  );
}
