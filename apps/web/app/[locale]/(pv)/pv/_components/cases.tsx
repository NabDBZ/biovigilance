'use client';

/**
 * Liste des cas (§9.4) : numéro, état, gravité, échéance la plus proche (compte à rebours à la
 * minute), rôle responsable et prochaine action. Aucune PII.
 */
import {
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
import { Due, PvPage, Status, useApi, useM1T } from './common';

/** Écran de la liste des cas. */
export function CaseListScreen() {
  const t = useM1T('m1');
  const list = useApi(() => m1Api.cases(), []);
  return (
    <PvPage title={t('cases.title')}>
      <Status loading={list.loading} error={list.error} />
      {list.data ? (
        list.data.items.length === 0 ? (
          <p>{t('cases.empty')}</p>
        ) : (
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
              {list.data.items.map((c) => (
                <TableRow key={c.id} data-testid="case-row">
                  <TableCell>
                    <Link href={`/pv/cases/${c.id}`} className="font-mono underline">
                      {c.caseNumber}
                    </Link>
                  </TableCell>
                  <TableCell>{t(`statuses.${c.status}`)}</TableCell>
                  <TableCell>{t(c.isSerious ? 'cases.serious' : 'cases.nonSerious')}</TableCell>
                  <TableCell>
                    <Due dueAt={c.deadline?.dueAt} />
                  </TableCell>
                  <TableCell>{t(`roles.${c.ownerRole}`)}</TableCell>
                  <TableCell>{t(`next.${c.nextAction}`)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      ) : null}
    </PvPage>
  );
}
