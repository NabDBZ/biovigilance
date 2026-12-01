'use client';

import {
  forwardRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { cn } from '../lib/cn.js';

export interface ToolbarProps extends HTMLAttributes<HTMLDivElement> {
  /** Nom accessible de la barre d'outils (« Mise en forme »). */
  label: string;
}

const FOCUSABLE = 'button:not([disabled]), select:not([disabled]), input:not([disabled])';

/**
 * Barre d'outils WAI-ARIA (`role="toolbar"`) : groupes d'outils séparés, flèches gauche/droite,
 * Début et Fin pour passer d'un outil à l'autre (en plus de la tabulation).
 */
export function Toolbar({ label, className, onKeyDown, ...props }: ToolbarProps) {
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const target = event.target as HTMLElement;
    // Les flèches gardent leur rôle natif dans une liste déroulante ou un champ texte.
    if (target.tagName === 'SELECT' || target.tagName === 'INPUT') return;
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE));
    const index = items.indexOf(target);
    if (index < 0) return;
    const last = items.length - 1;
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? last
          : event.key === 'ArrowRight'
            ? index === last
              ? 0
              : index + 1
            : index === 0
              ? last
              : index - 1;
    event.preventDefault();
    items[next]?.focus();
  };
  return (
    <div
      role="toolbar"
      aria-label={label}
      aria-orientation="horizontal"
      onKeyDown={onKey}
      className={cn(
        'flex flex-wrap items-center gap-x-1 gap-y-2 rounded-lg border border-border bg-surface p-1.5 shadow-card',
        className,
      )}
      {...props}
    />
  );
}

export interface ToolbarGroupProps extends HTMLAttributes<HTMLDivElement> {
  /** Nom accessible du groupe (« Titres », « Listes »). */
  label: string;
}

/** Groupe d'outils apparentés, séparé du suivant par un filet. */
export function ToolbarGroup({ label, className, ...props }: ToolbarGroupProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'flex items-center gap-0.5 border-r border-border pr-1.5 mr-0.5 last:mr-0 last:border-r-0 last:pr-0',
        className,
      )}
      {...props}
    />
  );
}

export interface ToolbarButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'> {
  /** Icône (lucide) de l'outil. */
  icon: ReactNode;
  /** Nom de l'outil : nom accessible et info-bulle visible au survol et au focus. */
  label: string;
  /** Raccourci clavier affiché dans l'info-bulle (« Ctrl+B »). */
  shortcut?: string;
  /** Affiche aussi le libellé à côté de l'icône. */
  showLabel?: boolean;
  /** État basculé (gras actif…) : `aria-pressed`. */
  pressed?: boolean;
}

/**
 * Bouton d'outil iconifié : cible de 44 px, nom accessible, info-bulle (survol et focus clavier,
 * WCAG 1.4.13 : reste visible tant que le pointeur ou le focus est dessus).
 */
export const ToolbarButton = forwardRef<HTMLButtonElement, ToolbarButtonProps>(
  function ToolbarButton(
    { icon, label, shortcut, showLabel, pressed, className, type = 'button', ...props },
    ref,
  ) {
    return (
      <span className="group/tool relative inline-flex">
        <button
          ref={ref}
          type={type}
          aria-label={showLabel ? undefined : label}
          aria-pressed={pressed}
          aria-keyshortcuts={shortcut}
          className={cn(
            'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md px-2.5 text-sm font-semibold text-primary-strong transition-colors duration-150',
            '[&_svg]:size-5 [&_svg]:shrink-0',
            'hover:bg-primary-soft focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus',
            'aria-pressed:bg-primary-soft aria-pressed:text-primary-strong aria-pressed:shadow-[inset_0_-3px_0_var(--color-accent)]',
            'disabled:cursor-not-allowed disabled:opacity-50',
            className,
          )}
          {...props}
        >
          {icon}
          {showLabel ? <span>{label}</span> : null}
        </button>
        {showLabel ? null : (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-full left-1/2 z-40 mt-1.5 hidden -translate-x-1/2 rounded-sm bg-foreground px-2 py-1 text-xs font-semibold whitespace-nowrap text-surface shadow-raised group-hover/tool:block group-focus-within/tool:block"
          >
            {label}
            {shortcut ? <span className="ml-1.5 font-normal opacity-80">{shortcut}</span> : null}
          </span>
        )}
      </span>
    );
  },
);
