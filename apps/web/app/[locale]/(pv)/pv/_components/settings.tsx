'use client';

/**
 * Paramètres de M1 (§9.12, lot M1-34) : indicateurs de configuration en lecture seule, valeur en
 * vigueur et valeur prudente. Toute modification passe par une demande de changement approuvée de M0
 * (INT-15) ; cet écran n'écrit rien.
 */
import {
  Badge,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { m1Api } from '../_lib/api-client';
import { PvPage, Status, useApi, useM1T } from './common';

/** Écran des paramètres. */
export function SettingsScreen() {
  const t = useM1T('m1.settings');
  const flags = useApi(() => m1Api.flags(), []);
  return (
    <PvPage title={t('title')}>
      <p className="mb-3 max-w-prose">{t('intro')}</p>
      <Status loading={flags.loading && !flags.data} error={flags.error} />
      {flags.data ? (
        <Table>
          <TableCaption>{t('caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t('key')}</TableHead>
              <TableHead>{t('value')}</TableHead>
              <TableHead>{t('prudent')}</TableHead>
              <TableHead>{t('state')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {flags.data.flags.map((f) => (
              <TableRow key={f.key} data-testid="flag-row">
                <TableCell className="font-mono">{f.key}</TableCell>
                <TableCell>{String(f.value)}</TableCell>
                <TableCell>{String(f.prudentDefault)}</TableCell>
                <TableCell>
                  <Badge tone={f.isDefault ? 'neutral' : 'warning'}>
                    {f.isDefault ? t('default') : t('changed')}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </PvPage>
  );
}
