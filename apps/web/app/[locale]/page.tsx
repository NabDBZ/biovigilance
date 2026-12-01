import { cn } from '@biovigil/ui';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '../../i18n/routing';
import { HomeHeader, HomeOverview, QuickAccess } from './(core)/_home/home-overview';
import { ensureShellEntries } from './(core)/_shell/entries';
import { PermissionGate } from './(core)/_shell/session';
import { widgetRegistry } from './(core)/_shell/widget-registry';

/**
 * Accueil (écran E2), organisé autour de la question « Que dois-je faire maintenant ? » :
 * salutation personnalisée, tuiles d'indicateurs, bloc prioritaire « En retard / Aujourd'hui /
 * Cette semaine », accès rapides par tâche, puis la grille des widgets déclarés au registre,
 * filtrés par les permissions de la session (lot M0-49).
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
    <div className="flex flex-col gap-10">
      <HomeHeader />
      <HomeOverview />
      <QuickAccess />
      <section aria-labelledby="home-details-title" className="flex flex-col gap-4">
        <h2
          id="home-details-title"
          className="font-display text-2xl font-semibold text-primary-strong"
        >
          {t('details')}
        </h2>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {widgets.map(({ id, component: Widget, size, requiredPermissions }) => (
            <PermissionGate key={id} required={requiredPermissions}>
              <div className={cn('min-w-0', size === 'full' && 'lg:col-span-2')}>
                <Widget now={now} />
              </div>
            </PermissionGate>
          ))}
        </div>
      </section>
    </div>
  );
}
