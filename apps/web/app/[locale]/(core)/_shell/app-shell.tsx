import { SkipLink } from '@biovigil/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '../../../../i18n/navigation';
import { ensureShellEntries } from './entries';
import { GlobalSearch } from './global-search';
import { LocaleSwitcher } from './locale-switcher';
import { navRegistry } from './nav-registry';
import { SessionProvider } from './session';
import { SideNav, type SideNavGroup } from './side-nav';
import { UserMenu } from './user-menu';

export const MAIN_CONTENT_ID = 'contenu-principal';

/**
 * Coquille de l'application : lien d'évitement, en-tête (nom, langue, menu de l'utilisateur
 * connecté), navigation latérale générée par le registre et filtrée, côté client, selon les
 * permissions de la session (`GET /me`), zone principale.
 */
export async function AppShell({ children }: { children: ReactNode }) {
  ensureShellEntries();
  const t = await getTranslations();

  const groups: SideNavGroup[] = navRegistry.sections().map((group) => ({
    id: group.section,
    heading: t(`core.nav.sections.${group.section}`),
    items: group.items.map((item) => ({
      href: item.href,
      label: t(item.labelKey),
      requiredPermissions: item.requiredPermissions,
    })),
  }));

  return (
    <SessionProvider>
      <div className="flex min-h-screen flex-col">
        <SkipLink targetId={MAIN_CONTENT_ID}>{t('core.skipLink')}</SkipLink>
        <header className="sticky top-0 z-30 border-b border-border bg-surface">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6">
            <Link href="/" className="flex items-baseline gap-3 text-foreground no-underline">
              <span className="text-xl font-bold tracking-tight text-primary-strong">
                {t('core.app.name')}
              </span>
              <span className="hidden text-sm text-muted-foreground md:inline">
                {t('core.app.tagline')}
              </span>
            </Link>
            <div className="flex items-center gap-3">
              <GlobalSearch />
              <LocaleSwitcher />
              <UserMenu />
            </div>
          </div>
        </header>
        <div className="flex flex-1 flex-col md:flex-row">
          <aside className="border-b border-border bg-surface md:w-64 md:shrink-0 md:border-r md:border-b-0">
            <SideNav label={t('core.nav.label')} groups={groups} />
          </aside>
          <main id={MAIN_CONTENT_ID} tabIndex={-1} className="flex-1 p-4 focus:outline-none sm:p-8">
            {children}
          </main>
        </div>
      </div>
    </SessionProvider>
  );
}
