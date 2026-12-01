'use client';

import { BrandMark, cn, ICON_PROPS, MoleculePattern, SkipLink } from '@biovigil/ui';
import { Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, usePathname } from '../../../../i18n/navigation';
import { GlobalSearch } from './global-search';
import { LocaleSwitcher } from './locale-switcher';
import { ShellBreadcrumb } from './shell-breadcrumb';
import { SideNav, type SideNavGroup } from './side-nav';
import { UserMenu } from './user-menu';

export interface ShellLabels {
  skipLink: string;
  appName: string;
  tagline: string;
  navLabel: string;
  menuOpen: string;
  menuClose: string;
  collapse: string;
  expand: string;
  breadcrumb: string;
  home: string;
  detail: string;
}

const COLLAPSE_KEY = 'bv.nav.collapsed';
const DRAWER_ID = 'navigation-principale';

/**
 * Cadre interactif de la coquille : en-tête de marque (pictogramme, nom, recherche, langue,
 * utilisateur), barre latérale sombre repliable (bureau) ou tiroir (mobile, Échap pour fermer),
 * fil d'Ariane et zone principale.
 */
export function ShellFrame({
  mainId,
  labels,
  groups,
  children,
}: {
  mainId: string;
  labels: ShellLabels;
  groups: SideNavGroup[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === '1');
    } catch {
      // Stockage indisponible (navigation privée) : menu déplié.
    }
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const toggleCollapsed = () => {
    setCollapsed((value) => {
      try {
        window.localStorage.setItem(COLLAPSE_KEY, value ? '0' : '1');
      } catch {
        // Préférence non mémorisée.
      }
      return !value;
    });
  };

  const closeDrawer = () => setDrawerOpen(false);
  const narrow = collapsed && !drawerOpen;

  return (
    <div className="flex min-h-screen flex-col">
      <SkipLink targetId={mainId}>{labels.skipLink}</SkipLink>
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
        <div className="flex h-16 items-center gap-2 px-3 sm:gap-4 sm:px-5">
          <button
            ref={toggleRef}
            type="button"
            data-testid="nav-toggle"
            aria-expanded={drawerOpen}
            aria-controls={DRAWER_ID}
            onClick={() => setDrawerOpen(true)}
            className="inline-flex size-11 items-center justify-center rounded-md text-primary-strong hover:bg-primary-soft md:hidden"
          >
            <Menu {...ICON_PROPS} className="size-6" />
            <span className="sr-only">{labels.menuOpen}</span>
          </button>
          <Link
            href="/"
            className="flex min-h-11 items-center gap-2.5 rounded-md pr-2 text-primary-strong no-underline"
          >
            <BrandMark className="h-9 w-7 text-primary" />
            <span className="flex flex-col leading-none">
              <span className="font-display text-[1.6rem] font-semibold tracking-tight">
                {labels.appName}
              </span>
              <span className="mt-1 hidden text-xs text-muted-foreground lg:block">
                {labels.tagline}
              </span>
            </span>
          </Link>
          <div className="flex flex-1 justify-end md:justify-center">
            <GlobalSearch />
          </div>
          <div className="flex items-center gap-1 sm:gap-3">
            <LocaleSwitcher />
            <UserMenu />
          </div>
        </div>
      </header>
      <div className="flex flex-1">
        <aside
          id={DRAWER_ID}
          className={cn(
            'bg-nav text-nav-foreground',
            drawerOpen
              ? 'fixed inset-y-0 left-0 z-50 block w-[min(20rem,85vw)] animate-rise shadow-overlay'
              : 'hidden',
            'md:static md:z-auto md:block md:shrink-0 md:animate-none md:shadow-none',
            narrow ? 'md:w-20' : 'md:w-72',
          )}
        >
          <div className="relative flex h-full flex-col overflow-hidden md:sticky md:top-16 md:h-[calc(100vh-4rem)]">
            <MoleculePattern className="absolute -bottom-6 -left-10 h-44 w-64 text-nav-muted opacity-[0.12]" />
            {drawerOpen ? (
              <div className="flex items-center justify-between border-b border-nav-raised px-4 py-3 md:hidden">
                <span className="flex items-center gap-2 font-display text-xl font-semibold">
                  <BrandMark className="h-8 w-6 text-nav-foreground" />
                  {labels.appName}
                </span>
                <button
                  ref={closeRef}
                  type="button"
                  onClick={closeDrawer}
                  className="inline-flex size-11 items-center justify-center rounded-md hover:bg-nav-raised"
                >
                  <X {...ICON_PROPS} className="size-6" />
                  <span className="sr-only">{labels.menuClose}</span>
                </button>
              </div>
            ) : null}
            <div className="relative flex-1 overflow-y-auto">
              <SideNav
                label={labels.navLabel}
                groups={groups}
                collapsed={narrow}
                onNavigate={closeDrawer}
              />
            </div>
            <div className="relative hidden border-t border-nav-raised p-2 md:block">
              <button
                type="button"
                onClick={toggleCollapsed}
                className={cn(
                  'flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm text-nav-muted hover:bg-nav-raised hover:text-nav-foreground',
                  narrow && 'justify-center px-2',
                )}
              >
                {collapsed ? (
                  <PanelLeftOpen {...ICON_PROPS} className="size-5" />
                ) : (
                  <PanelLeftClose {...ICON_PROPS} className="size-5" />
                )}
                <span className={cn(narrow && 'sr-only')}>
                  {collapsed ? labels.expand : labels.collapse}
                </span>
              </button>
            </div>
          </div>
        </aside>
        {drawerOpen ? (
          <div
            aria-hidden="true"
            onClick={closeDrawer}
            className="fixed inset-0 z-40 bg-overlay md:hidden"
          />
        ) : null}
        <main
          id={mainId}
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 pt-5 pb-12 focus:outline-none sm:px-8 sm:pt-6"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-4">
            <ShellBreadcrumb
              label={labels.breadcrumb}
              home={labels.home}
              detail={labels.detail}
              groups={groups}
            />
            <div>{children}</div>
          </div>
        </main>
      </div>
    </div>
  );
}
