import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ensureShellEntries } from './entries';
import { navRegistry } from './nav-registry';
import { SessionProvider } from './session';
import { ShellFrame } from './shell-frame';
import type { SideNavGroup } from './side-nav';

export const MAIN_CONTENT_ID = 'contenu-principal';

/**
 * Coquille de l'application : lien d'évitement, en-tête de marque (pictogramme, recherche, langue,
 * menu de l'utilisateur connecté), navigation latérale par tâches générée par le registre et
 * filtrée, côté client, selon les permissions de la session (`GET /me`), fil d'Ariane, zone
 * principale. Direction visuelle : `docs/design/DIRECTION_VISUELLE.md`.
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
      <ShellFrame
        mainId={MAIN_CONTENT_ID}
        groups={groups}
        labels={{
          skipLink: t('core.skipLink'),
          appName: t('core.app.name'),
          tagline: t('core.app.tagline'),
          navLabel: t('core.nav.label'),
          menuOpen: t('core.shell.menuOpen'),
          menuClose: t('core.shell.menuClose'),
          collapse: t('core.shell.collapse'),
          expand: t('core.shell.expand'),
          breadcrumb: t('core.shell.breadcrumb'),
          home: t('core.nav.home'),
          detail: t('core.shell.detail'),
        }}
      >
        {children}
      </ShellFrame>
    </SessionProvider>
  );
}
