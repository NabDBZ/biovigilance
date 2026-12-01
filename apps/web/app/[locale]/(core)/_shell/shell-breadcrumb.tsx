'use client';

import { Breadcrumb, type BreadcrumbItem } from '@biovigil/ui';
import { Link, usePathname } from '../../../../i18n/navigation';
import { isActive, type SideNavGroup } from './side-nav';

/**
 * Fil d'Ariane de la coquille, déduit de la route et du registre de navigation : Accueil ›
 * rubrique › détail. Absent sur l'accueil. Ne révèle aucune entrée non autorisée : seule la
 * rubrique de la page courante est nommée.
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
  if (pathname === '/') return null;
  const entries = groups.flatMap((group) => group.items).filter((item) => item.href !== '/');
  const exact = entries
    .filter((item) => isActive(pathname, item.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const section = pathname.split('/')[1];
  const sibling = exact ? undefined : entries.find((item) => item.href.split('/')[1] === section);
  const items: BreadcrumbItem[] = [{ href: '/', label: home }];
  if (exact) {
    if (exact.href === pathname) items.push({ label: exact.label });
    else items.push({ href: exact.href, label: exact.label }, { label: detail });
  } else if (sibling) {
    items.push({ href: sibling.href, label: sibling.label });
  } else {
    return null;
  }
  return <Breadcrumb label={label} items={items} linkAs={Link} />;
}
