'use client';

/**
 * Cas issus de la littérature (lot M1-38, REQ-M1-010) : réceptions du canal `literature` créées
 * par M3 (`POST /cases/from-literature`). Une réception `incomplete` attend les descripteurs
 * structurés (revue de validité en attente) ; une réception rattachée ouvre le cas.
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

/** Écran des cas de littérature. */
export function LiteratureScreen() {
  const t = useM1T('m1');
  const list = useApi(() => m1Api.intakes(), []);
  const items = list.data?.items.filter((i) => i.channel === 'literature') ?? [];
  return (
    <PvPage title={t('literature.title')} description={t('literature.intro')}>
      <Status loading={list.loading} error={list.error} />
      {list.data ? (
        items.length === 0 ? (
          <EmptyState headingLevel={2} illustration="search" title={t('literature.empty')} />
        ) : (
          <Table>
            <TableCaption>{t('literature.caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('literature.intake')}</TableHead>
                <TableHead>{t('literature.day0')}</TableHead>
                <TableHead>{t('literature.state')}</TableHead>
                <TableHead>{t('literature.case')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((i) => (
                <TableRow key={i.id} data-testid="literature-row">
                  <TableCell className="font-mono">{i.intakeNumber}</TableCell>
                  <TableCell>
                    {i.day0At ? <DateTime iso={i.day0At} /> : t('common.empty')}
                  </TableCell>
                  <TableCell>
                    <Badge tone={i.status === 'incomplete' ? 'warning' : 'neutral'}>
                      {i.status === 'incomplete'
                        ? t('literature.validityPending')
                        : t(`intakeStatuses.${i.status}`)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {i.caseId ? (
                      <Link
                        href={`/pv/cases/${i.caseId}`}
                        className="font-semibold text-primary-strong underline"
                      >
                        {t('literature.openCase')}
                      </Link>
                    ) : (
                      t('common.empty')
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      ) : null}
    </PvPage>
  );
}
