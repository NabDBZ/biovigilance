'use client';

import type { AuditAction, EntityRef } from '@biovigil/contracts';
import {
  EmptyState,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { ErrorAlert, Loading, useApi, useDateTime } from '../../documents/_components/common';
import { documentsApi, type AuditEventView } from '../../documents/_lib/api-client';

/** Valeur d'audit affichée de façon compacte (`***` : valeur masquée). */
export function auditValue(v: unknown): string {
  if (v === null || v === undefined) return '—';
  return typeof v === 'string' ? v : JSON.stringify(v);
}

/** Tableau chronologique d'événements d'audit : avant et après de chaque champ, motif. */
export function AuditEventsTable({
  events,
  caption,
}: {
  events: readonly AuditEventView[];
  caption: string;
}) {
  const t = useTranslations('core.audit.timeline');
  const tActions = useTranslations('core.documents.detail.audit.actions');
  const format = useDateTime();
  return (
    <Table data-testid="audit-timeline">
      <TableCaption>{caption}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{t('seq')}</TableHead>
          <TableHead scope="col">{t('at')}</TableHead>
          <TableHead scope="col">{t('actor')}</TableHead>
          <TableHead scope="col">{t('action')}</TableHead>
          <TableHead scope="col">{t('changes')}</TableHead>
          <TableHead scope="col">{t('reason')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {events.map((e) => (
          <TableRow key={e.id} data-audit-action={e.action}>
            <TableCell>{e.seq}</TableCell>
            <TableCell className="whitespace-nowrap">{format(e.at)}</TableCell>
            <TableCell>{e.actor.displayName}</TableCell>
            <TableCell>{tActions(e.action as AuditAction)}</TableCell>
            <TableCell>
              {e.changes.length === 0 ? (
                '—'
              ) : (
                <ul className="flex flex-col gap-0.5">
                  {e.changes.map((c) => (
                    <li key={c.path}>
                      <code className="text-xs">{c.path}</code>
                      {' : '}
                      <span>
                        {t('beforeAfter', {
                          before: auditValue(c.before),
                          after: auditValue(c.after),
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </TableCell>
            <TableCell>{e.reason ?? '—'}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Historique d'audit d'une entité (lecture seule). */
export function AuditTimeline({ entity, caption }: { entity: EntityRef; caption: string }) {
  const t = useTranslations('core.audit.timeline');
  const history = useApi(
    () => documentsApi.entityAuditHistory(entity),
    [entity.module, entity.type, entity.id],
  );
  if (history.error) return <ErrorAlert error={history.error} />;
  if (history.loading && !history.data) return <Loading />;
  if (!history.data || history.data.length === 0) {
    return <EmptyState size="compact" title={t('empty')} />;
  }
  return <AuditEventsTable events={history.data} caption={caption} />;
}
