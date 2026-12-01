import { SlidersHorizontal } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { ICON_PROPS } from '../lib/tones.js';

export interface FilterBarProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  /** Nom accessible et titre visible du groupe de filtres (« Filtrer la liste »). */
  label: string;
  /** Actions des filtres (« Réinitialiser », « Rechercher »), alignées en bas à droite. */
  actions?: ReactNode;
  /** Champ de recherche principal, sur toute la largeur au-dessus des filtres. */
  search?: ReactNode;
  /** Résumé du résultat (« 12 tâches »), annoncé poliment aux lecteurs d'écran. */
  summary?: ReactNode;
}

/**
 * Barre de filtres : un groupe nommé (`role="group"`) de champs `FormField` alignés sur une
 * grille souple, des actions et un résumé du nombre de résultats (`aria-live="polite"`).
 */
export function FilterBar({
  label,
  actions,
  search,
  summary,
  className,
  children,
  ...props
}: FilterBarProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'flex flex-col gap-3 rounded-lg border border-border bg-sunken/60 p-4 sm:p-5',
        className,
      )}
      {...props}
    >
      <p
        aria-hidden="true"
        className="flex items-center gap-2 text-sm font-semibold text-muted-foreground"
      >
        <SlidersHorizontal {...ICON_PROPS} className="size-4" />
        {label}
      </p>
      {search}
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="contents [&>*]:min-w-48 [&>*]:flex-1 sm:[&>*]:max-w-72">{children}</div>
        {actions ? (
          <div className="flex flex-none flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
      {summary !== undefined ? (
        <p aria-live="polite" className="text-sm font-semibold text-foreground">
          {summary}
        </p>
      ) : null}
    </div>
  );
}
