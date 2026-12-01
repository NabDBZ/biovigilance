'use client';

import { useLocale, useTranslations } from 'next-intl';
import {
  Badge,
  DefinitionTooltip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type BadgeTone,
} from '@biovigil/ui';
import { m8Api, type M8MetricDefinitionData } from '../_lib/api-client';
import { AsyncBoundary, useApi } from './common';

const STATUS_TONE: Record<string, BadgeTone> = {
  draft: 'warning',
  in_review: 'info',
  approved: 'success',
  retired: 'neutral',
};

/** Valeurs attendues du jeu fixe, formatées « série : v1 ; v2 ». */
function expectedText(d: M8MetricDefinitionData, unavailable: string): string[] {
  return Object.entries(d.expected).map(
    ([k, vs]) => `${k} : ${vs.map((v) => (v === null ? unavailable : String(v))).join(' ; ')}`,
  );
}

/** Écran E5 : catalogue des indicateurs, versions, approbations, valeur attendue du jeu fixe. */
export function DefinitionsScreen() {
  const t = useTranslations('m8');
  const locale = useLocale() as 'fr' | 'en';
  const state = useApi(() => m8Api.metrics(), []);
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{t('definitions.title')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('definitions.intro')}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t('definitions.proposedNote')}</p>
      </header>
      <AsyncBoundary state={state}>
        {(data) => (
          <Table>
            <TableCaption>{t('definitions.caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('definitions.code')}</TableHead>
                <TableHead>{t('definitions.metric')}</TableHead>
                <TableHead>{t('definitions.version')}</TableHead>
                <TableHead>{t('definitions.status')}</TableHead>
                <TableHead>{t('definitions.unit')}</TableHead>
                <TableHead>{t('definitions.expected')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((d) => (
                <TableRow key={d.code} data-testid={`definition-${d.code}`}>
                  <TableCell className="font-mono text-xs">{d.code}</TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      <span>{d.title[locale]}</span>
                      <div>
                        <DefinitionTooltip
                          info={{
                            code: d.code,
                            version: d.version,
                            title: d.title[locale],
                            formula: d.formula[locale],
                            source: d.source[locale],
                            period: t(`period.${d.periodKind}`),
                            exclusions: d.exclusions[locale],
                            hash: d.hashSha256.slice(0, 12),
                            statusLabel: t(`definition.status.${d.status}`),
                          }}
                          labels={{
                            button: t('definition.button'),
                            formula: t('definition.formula'),
                            source: t('definition.source'),
                            period: t('definition.period'),
                            exclusions: t('definition.exclusions'),
                            version: t('definition.version'),
                            hash: t('definition.hash'),
                          }}
                        />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{d.version}</TableCell>
                  <TableCell>
                    <Badge tone={STATUS_TONE[d.status] ?? 'neutral'}>
                      {t(`definition.status.${d.status}`)}
                    </Badge>
                  </TableCell>
                  <TableCell>{t(`units.${d.unit}`)}</TableCell>
                  <TableCell>
                    <ul className="space-y-0.5 text-xs">
                      {expectedText(d, t('ui.unavailable')).map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </AsyncBoundary>
    </div>
  );
}
