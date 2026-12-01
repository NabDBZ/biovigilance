'use client';

import { Breadcrumb } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '../../../../i18n/navigation';
import { resolveTrail } from './breadcrumb-trail';
import type { SideNavGroup } from './side-nav';

/**
 * Fil d'Ariane de la coquille, déduit de la route et du registre de navigation : Accueil ›
 * rubrique › sous-page connue › détail (`resolveTrail`). Absent sur l'accueil. Ne révèle aucune
 * entrée non autorisée : seule la rubrique de la page courante est nommée.
 */
export function ShellBreadcrumb({
  label,
  home,
  detail,
  groups,
}: {
  label: string;
  home: string;
  detail: string;
  groups: SideNavGroup[];
}) {
  const pathname = usePathname();
  const t = useTranslations();
  const items = resolveTrail({
    pathname,
    entries: groups.flatMap((group) => group.items),
    home,
    detail,
    subpageLabel: (key) => t(key as Parameters<typeof t>[0]),
  });
  if (!items) return null;
  return <Breadcrumb label={label} items={items} linkAs={Link} />;
}
