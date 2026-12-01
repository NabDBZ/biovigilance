import { cn } from '@biovigil/ui';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '../../i18n/routing';
import { ensureShellEntries } from './(core)/_shell/entries';
import { PermissionGate } from './(core)/_shell/session';
import { widgetRegistry } from './(core)/_shell/widget-registry';

/**
 * Accueil de la coquille (écran E2) : titre et grille des widgets déclarés au registre, filtrés
 * par les permissions de la session (lot M0-49) : « À faire aujourd'hui », échéances à J-5,
 * documents à signer, notifications, documents récents, indicateurs AQ et widgets des modules.
 */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  ensureShellEntries();
  const t = await getTranslations('core.home');
  // Filtrage par les permissions de la session (`GET /me`), côté client.
  const widgets = widgetRegistry.all();
  const now = new Date();

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground">{t('intro')}</p>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {widgets.map(({ id, component: Widget, size, requiredPermissions }) => (
          <PermissionGate key={id} required={requiredPermissions}>
            <div className={cn(size === 'full' && 'lg:col-span-2')}>
              <Widget now={now} />
            </div>
          </PermissionGate>
        ))}
      </div>
    </div>
  );
}
