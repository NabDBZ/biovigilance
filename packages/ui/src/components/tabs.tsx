'use client';

import type { ElementType, HTMLAttributes, KeyboardEvent, ReactNode } from 'react';
import { cn } from '../lib/cn.js';

export interface TabItem<K extends string = string> {
  id: K;
  label: ReactNode;
  /** Icône décorative (lucide). */
  icon?: ReactNode;
  /** Compteur ou puce affichés après le libellé. */
  badge?: ReactNode;
}

const tabClasses = (selected: boolean) =>
  cn(
    'relative inline-flex min-h-11 shrink-0 items-center gap-2 rounded-t-md px-4 text-base font-semibold no-underline whitespace-nowrap transition-colors duration-150',
    '[&_svg]:size-5 [&_svg]:shrink-0',
    'after:absolute after:inset-x-2 after:-bottom-px after:h-[3px] after:rounded-full',
    selected
      ? 'text-primary-strong after:bg-accent'
      : 'text-muted-foreground hover:bg-primary-soft/60 hover:text-primary-strong',
  );

const listClasses =
  'flex w-full gap-1 overflow-x-auto border-b border-border [scrollbar-width:thin]';

export interface TabsProps<K extends string> {
  /** Nom accessible de la liste d'onglets. */
  label: string;
  items: readonly TabItem<K>[];
  value: K;
  onValueChange: (value: K) => void;
  /** Base des identifiants (`${idBase}-tab-${id}`, panneau `${idBase}-panel`). */
  idBase: string;
  className?: string;
}

/** Identifiants d'un onglet et du panneau associé. */
export const tabId = (idBase: string, id: string) => `${idBase}-tab-${id}`;
export const tabPanelId = (idBase: string) => `${idBase}-panel`;

/**
 * Onglets WAI-ARIA (`tablist`) à activation automatique : flèches gauche/droite, Début, Fin ;
 * un seul onglet dans l'ordre de tabulation ; onglet actif souligné d'ambre.
 */
export function Tabs<K extends string>({
  label,
  items,
  value,
  onValueChange,
  idBase,
  className,
}: TabsProps<K>) {
  const onKey = (event: KeyboardEvent, index: number) => {
    const last = items.length - 1;
    const next =
      event.key === 'ArrowRight'
        ? index === last
          ? 0
          : index + 1
        : event.key === 'ArrowLeft'
          ? index === 0
            ? last
            : index - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : undefined;
    if (next === undefined) return;
    event.preventDefault();
    const item = items[next];
    if (!item) return;
    onValueChange(item.id);
    document.getElementById(tabId(idBase, item.id))?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className={cn(listClasses, className)}>
      {items.map((item, i) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            id={tabId(idBase, item.id)}
            role="tab"
            type="button"
            aria-selected={selected}
            aria-controls={tabPanelId(idBase)}
            tabIndex={selected ? 0 : -1}
            className={tabClasses(selected)}
            onClick={() => onValueChange(item.id)}
            onKeyDown={(event) => onKey(event, i)}
          >
            {item.icon}
            {item.label}
            {item.badge}
          </button>
        );
      })}
    </div>
  );
}

export interface TabPanelProps extends HTMLAttributes<HTMLDivElement> {
  idBase: string;
  value: string;
}

/** Panneau de l'onglet courant. */
export function TabPanel({ idBase, value, className, ...props }: TabPanelProps) {
  return (
    <div
      id={tabPanelId(idBase)}
      role="tabpanel"
      aria-labelledby={tabId(idBase, value)}
      tabIndex={0}
      className={cn('pt-6', className)}
      {...props}
    />
  );
}

export interface SubNavItem {
  href: string;
  label: ReactNode;
  icon?: ReactNode;
  current?: boolean;
}

export interface SubNavProps {
  /** Nom accessible de la navigation de section. */
  label: string;
  items: readonly SubNavItem[];
  /** Composant de lien (ex. `Link` de next-intl) ; `a` par défaut. */
  linkAs?: ElementType;
  className?: string;
}

/**
 * Sous-navigation d'une rubrique, en forme d'onglets (remplace les rangées de liens soulignés) :
 * un repère `navigation`, des liens, la page courante marquée par `aria-current="page"`.
 */
export function SubNav({ label, items, linkAs: LinkAs = 'a', className }: SubNavProps) {
  return (
    <nav aria-label={label} className={className}>
      <ul className={listClasses}>
        {items.map((item) => (
          <li key={item.href} className="flex">
            <LinkAs
              href={item.href}
              aria-current={item.current ? 'page' : undefined}
              className={tabClasses(Boolean(item.current))}
            >
              {item.icon}
              {item.label}
            </LinkAs>
          </li>
        ))}
      </ul>
    </nav>
  );
}
