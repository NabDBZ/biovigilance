'use client';

import {
  Badge,
  Callout,
  DeadlineChip,
  EmptyState,
  LoadingState,
  PageHeader,
  SubNav,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { M7ApiError, m7Api, type M7Dossier } from '../_lib/api-client';
import { M7_SECTIONS, daysLeft, type M7Section } from '../_lib/sections';

type Load = { data?: M7Dossier[]; error?: unknown };

/**
 * Tableau des dossiers de M7 : chaque dossier montre son état, son échéance avec compte à
 * rebours, son responsable et la prochaine action (lots M7-27 à M7-29).
 */
export function DossierBoard({ section }: { section?: M7Section }) {
  const t = useTranslations('m7.quality');
  /** Clé dynamique (état, rôle, action) : les valeurs viennent des contrats. */
  const key = (k: string) => k as Parameters<typeof t>[0];
  const locale = useLocale();
  const [state, setState] = useState<Load>({});
  const [now] = useState(() => Date.now());
  useEffect(() => {
    let cancelled = false;
    const kinds = section ? M7_SECTIONS[section] : [undefined];
    Promise.all(kinds.map((k) => m7Api.dossiers(k))).then(
      (pages) => !cancelled && setState({ data: pages.flatMap((p) => p.items) }),
      (error: unknown) => !cancelled && setState({ error }),
    );
    return () => {
      cancelled = true;
    };
  }, [section]);
  const fmt = (iso: string) =>
    new Intl.DateTimeFormat(locale === 'en' ? 'en-CA' : 'fr-CA', {
      timeZone: 'America/Toronto',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(iso));
  const title = section ? t(`sections.${section}`) : t('title');

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <SubNav
        label={t('subnav')}
        linkAs={Link}
        items={[
          { href: '/quality', label: t('all'), current: !section },
          ...(Object.keys(M7_SECTIONS) as M7Section[]).map((s) => ({
            href: `/quality/${s}`,
            label: t(`sections.${s}`),
            current: s === section,
          })),
        ]}
      />
      <PageHeader title={title} description={t('intro')} />
      {state.error ? (
        <Callout
          tone="danger"
          role="alert"
          title={t(
            key(
              `errors.${state.error instanceof M7ApiError && ['FORBIDDEN', 'NETWORK', 'CONTRACT'].includes(state.error.code) ? state.error.code : 'UNKNOWN'}`,
            ),
          )}
        />
      ) : !state.data ? (
        <LoadingState label={t('loading')} />
      ) : state.data.length === 0 ? (
        <EmptyState illustration="done" title={t('empty')} />
      ) : (
        <Table data-testid="dossiers">
          <TableCaption>{t('caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('columns.dossier')}</TableHead>
              <TableHead scope="col">{t('columns.kind')}</TableHead>
              <TableHead scope="col">{t('columns.status')}</TableHead>
              <TableHead scope="col">{t('columns.due')}</TableHead>
              <TableHead scope="col">{t('columns.owner')}</TableHead>
              <TableHead scope="col">{t('columns.next')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {state.data.map((d) => {
              const days = d.dueAt ? daysLeft(d.dueAt, now) : null;
              return (
                <TableRow key={`${d.kind}:${d.id}`}>
                  <TableHead scope="row" className="font-medium">
                    <span className="block">{d.number}</span>
                    {d.title !== d.number ? (
                      <span className="block text-sm font-normal text-muted-foreground">
                        {d.title}
                      </span>
                    ) : null}
                  </TableHead>
                  <TableCell>{t(`kinds.${d.kind}`)}</TableCell>
                  <TableCell>
                    <Badge tone="info" icon>
                      {t.has(key(`statuses.${d.status}`))
                        ? t(key(`statuses.${d.status}`))
                        : d.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {d.dueAt && days !== null ? (
                      <span className="flex flex-col gap-1">
                        <time dateTime={d.dueAt}>{fmt(d.dueAt)}</time>
                        <DeadlineChip
                          className="self-start"
                          urgency={
                            days < 0
                              ? 'overdue'
                              : days === 0
                                ? 'today'
                                : days <= 2
                                  ? 'soon'
                                  : days <= 5
                                    ? 'upcoming'
                                    : 'later'
                          }
                          label={
                            days < 0
                              ? t('countdown.overdue', { days: -days })
                              : days === 0
                                ? t('countdown.today')
                                : t('countdown.left', { days })
                          }
                        />
                      </span>
                    ) : (
                      t('countdown.none')
                    )}
                  </TableCell>
                  <TableCell>
                    {d.owner.role
                      ? t(key(`roles.${d.owner.role}`))
                      : d.owner.userId
                        ? t('ownerUser', { id: d.owner.userId.slice(-6) })
                        : '—'}
                  </TableCell>
                  <TableCell>
                    {d.nextAction ? t(key(`actions.${d.nextAction}`)) : t('actions.none')}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
