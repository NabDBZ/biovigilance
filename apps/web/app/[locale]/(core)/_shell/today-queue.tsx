import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import type { WidgetProps } from './widget-registry';

/**
 * Emplacement de la file « À faire aujourd'hui » (PROMPT_demarrage §2 ; écran E2).
 * Vide dans la coquille : les tâches triées par échéance (`@biovigil/tasks`) et leurs comptes à
 * rebours (`Countdown`) seront branchés par les lots M0-48 et M0-49.
 */
export function TodayQueue(_props: WidgetProps) {
  const t = useTranslations('core.widgets.today');
  return (
    <Card aria-labelledby="widget-core-today-title" data-widget="core.today">
      <CardHeader>
        <CardTitle id="widget-core-today-title">{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="rounded-md border border-dashed border-border-strong bg-muted px-4 py-6 text-center">
          <p className="font-medium">{t('empty')}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('emptyHint')}</p>
        </div>
      </CardContent>
    </Card>
  );
}
