'use client';

import { cn, ICON_PROPS } from '@biovigil/ui';
import { Link, usePathname } from '../../../../i18n/navigation';
import { navIcon } from './nav-icons';
import { allows, useSession } from './session';

export interface SideNavGroup {
  id: string;
  heading: string;
  items: { href: string; label: string; requiredPermissions: readonly string[] }[];
}

export function isActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Groupes visibles selon les permissions de la session (sans session : entrées libres). */
export function useVisibleGroups(groups: SideNavGroup[]): SideNavGroup[] {
  const { state } = useSession();
  const granted = state.status === 'ready' ? state.permissions : new Set<string>();
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => allows(granted, item.requiredPermissions)),
    }))
    .filter((group) => group.items.length > 0);
}

/**
 * Navigation latérale par tâches ; libellés traduits côté serveur, entrées filtrées par les
 * permissions de la session, icône + libellé, page courante marquée par un fond clair, un filet
 * d'ambre et `aria-current`. `collapsed` : icônes seules (libellés conservés pour les lecteurs
 * d'écran) ; `onNavigate` : fermeture du tiroir mobile.
 */
export function SideNav({
  label,
  groups,
  collapsed = false,
  onNavigate,
}: {
  label: string;
  groups: SideNavGroup[];
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const visible = useVisibleGroups(groups);
  return (
    <nav aria-label={label} className={cn('flex flex-col gap-6 py-5', collapsed ? 'px-2' : 'px-3')}>
      {visible.map((group) => (
        <div key={group.id} className="flex flex-col gap-1">
          <h2
            id={`nav-section-${group.id}`}
            className={cn(
              'px-3 pb-1 text-xs font-semibold tracking-[0.08em] text-nav-muted uppercase',
              collapsed && 'sr-only',
            )}
          >
            {group.heading}
          </h2>
          <ul aria-labelledby={`nav-section-${group.id}`} className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = navIcon(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    title={collapsed ? item.label : undefined}
                    onClick={onNavigate}
                    className={cn(
                      'group relative flex min-h-11 items-center gap-3 rounded-md py-2 text-[0.9375rem] leading-snug no-underline transition-colors duration-150',
                      'focus-visible:outline-focus',
                      collapsed ? 'justify-center px-2' : 'px-3',
                      active
                        ? 'bg-canvas font-semibold text-primary-strong shadow-card'
                        : 'text-nav-foreground hover:bg-nav-raised',
                    )}
                  >
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="absolute top-2 bottom-2 -left-3 w-1 rounded-r-full bg-accent"
                      />
                    ) : null}
                    <Icon
                      {...ICON_PROPS}
                      className={cn(
                        'size-5 shrink-0',
                        active ? 'text-primary' : 'text-nav-muted group-hover:text-nav-foreground',
                      )}
                    />
                    <span className={cn(collapsed && 'sr-only')}>{item.label}</span>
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
