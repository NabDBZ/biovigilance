'use client';

import { SubNav } from '@biovigil/ui';
import { Link, usePathname } from '../../../../../i18n/navigation';

/** Sous-navigation du module Statistiques (onglets ; page courante marquée). */
export function StatsNav({
  label,
  items,
}: {
  label: string;
  items: readonly { href: string; label: string }[];
}) {
  const pathname = usePathname();
  return (
    <SubNav
      label={label}
      linkAs={Link}
      items={items.map((i) => ({
        ...i,
        current: pathname === i.href || pathname.startsWith(`${i.href}/`),
      }))}
    />
  );
}
