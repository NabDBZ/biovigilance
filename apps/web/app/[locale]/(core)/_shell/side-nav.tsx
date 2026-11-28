'use client';

import { cn } from '@biovigil/ui';
import { Link, usePathname } from '../../../../i18n/navigation';

export interface SideNavGroup {
  id: string;
  heading: string;
  items: { href: string; label: string }[];
}

function isActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Navigation latérale ; libellés déjà traduits côté serveur, page courante signalée (aria-current). */
export function SideNav({ label, groups }: { label: string; groups: SideNavGroup[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="flex flex-col gap-6 p-4">
      {groups.map((group) => (
        <div key={group.id} className="flex flex-col gap-1">
          <h2
            id={`nav-section-${group.id}`}
            className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {group.heading}
          </h2>
          <ul aria-labelledby={`nav-section-${group.id}`} className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'block rounded-md px-3 py-2 text-sm no-underline',
                      active
                        ? 'bg-primary-soft font-semibold text-primary-strong'
                        : 'text-foreground hover:bg-muted',
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
