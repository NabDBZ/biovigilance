'use client';

/**
 * Liste des cas (§9.4) : numéro, état, gravité, échéance la plus proche (compte à rebours à la
 * minute), rôle responsable et prochaine action. Aucune PII. Modèle de la phase 2 de la refonte
 * visuelle : en-tête avec action principale, aide « ? », table redessinée, puces d'état et
 * d'échéance, état vide illustré.
 */
import {
  buttonClasses,
  EmptyState,
  HelpHint,
  ICON_PROPS,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { ArrowRight, Plus } from 'lucide-react';
import { Link } from '../../../../../i18n/navigation';
import { m1Api } from '../_lib/api-client';
import { CaseStatusBadge, SeriousnessBadge } from './case-status';
import { Due, PvPage, Status, useApi, useM1T } from './common';

/** Écran de la liste des cas. */
export function CaseListScreen() {
  const t = useM1T('m1');
  const list = useApi(() => m1Api.cases(), []);
  const items = list.data?.items ?? [];
  return (
    <PvPage
      title={t('cases.title')}
      description={
        <>
          {t('cases.description')} <HelpHint label={t('help.icsrLabel')}>{t('help.icsr')}</HelpHint>
        </>
      }
      actions={
        <Link href="/pv/intake" className={buttonClasses('primary', 'lg')}>
          <Plus {...ICON_PROPS} />
          {t('cases.newCase')}
        </Link>
      }
    >
      <Status loading={list.loading} error={list.error} />
      {list.data ? (
        items.length === 0 ? (
          <EmptyState
            illustration="folder"
            headingLevel={2}
            title={t('cases.emptyTitle')}
            description={t('cases.emptyHint')}
            action={
              <Link href="/pv/intake" className={buttonClasses('secondary')}>
                <Plus {...ICON_PROPS} />
                {t('cases.newCase')}
              </Link>
            }
          />
        ) : (
          <>
            <p className="text-sm font-semibold text-muted-foreground" aria-live="polite">
              {t('cases.count', { count: items.length })}
            </p>
            <Table>
              <TableCaption>{t('cases.caption')}</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('cases.number')}</TableHead>
                  <TableHead>{t('cases.status')}</TableHead>
                  <TableHead>{t('cases.seriousness')}</TableHead>
                  <TableHead>{t('cases.due')}</TableHead>
                  <TableHead>{t('cases.owner')}</TableHead>
                  <TableHead>{t('cases.nextAction')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((c) => (
                  <TableRow key={c.id} data-testid="case-row">
                    <TableCell>
                      <Link
                        href={`/pv/cases/${c.id}`}
                        className="font-mono text-[0.9375rem] font-semibold whitespace-nowrap text-primary underline decoration-primary/30 underline-offset-4 hover:decoration-primary"
                      >
                        {c.caseNumber}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <CaseStatusBadge status={c.status} />
                    </TableCell>
                    <TableCell>
                      <SeriousnessBadge serious={c.isSerious} />
                    </TableCell>
                    <TableCell className="min-w-56">
                      <Due dueAt={c.deadline?.dueAt} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {t(`roles.${c.ownerRole}`)}
                    </TableCell>
                    <TableCell className="min-w-72">
                      <span className="flex items-center justify-between gap-3">
                        <span className="font-semibold">{t(`next.${c.nextAction}`)}</span>
                        <Link
                          href={`/pv/cases/${c.id}`}
                          className={buttonClasses('ghost', 'sm', 'shrink-0')}
                        >
                          {t('cases.open')}
                          <span className="sr-only"> {c.caseNumber}</span>
                          <ArrowRight {...ICON_PROPS} />
                        </Link>
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )
      ) : null}
    </PvPage>
  );
}
