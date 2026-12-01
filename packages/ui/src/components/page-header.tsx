import type { HTMLAttributes, ReactNode } from 'react';
import { MoleculePattern } from '../brand/brand-mark.js';
import { cn } from '../lib/cn.js';

export interface PageHeaderProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /** Titre de la page (h1) : répond à « Que dois-je faire ici ? ». */
  title: ReactNode;
  /** Sur-titre (rubrique, salutation), au-dessus du titre, avec filet d'ambre. */
  eyebrow?: ReactNode;
  /** Phrase d'explication en langage simple. */
  description?: ReactNode;
  /** Action principale (un seul bouton `primary`) et actions secondaires. */
  actions?: ReactNode;
  /** Fil d'Ariane (composant `Breadcrumb`). */
  breadcrumb?: ReactNode;
  /** `hero` : bandeau avec filigrane moléculaire (accueil, tableaux de bord). */
  variant?: 'default' | 'hero';
  /** Identifiant du titre (pour `aria-labelledby`). */
  titleId?: string;
}

/** En-tête de page : fil d'Ariane, sur-titre, titre h1 (Fraunces), description, action principale. */
export function PageHeader({
  title,
  eyebrow,
  description,
  actions,
  breadcrumb,
  variant = 'default',
  titleId,
  className,
  children,
  ...props
}: PageHeaderProps) {
  const hero = variant === 'hero';
  return (
    <header
      className={cn(
        'relative flex flex-col gap-4',
        hero &&
          'overflow-hidden rounded-xl border border-primary/15 bg-gradient-to-br from-primary-soft via-surface to-accent-soft/60 px-6 py-7 shadow-card sm:px-8 sm:py-9',
        className,
      )}
      {...props}
    >
      {hero ? (
        <MoleculePattern className="absolute -top-4 -right-6 hidden h-48 w-72 text-primary opacity-[0.09] sm:block" />
      ) : null}
      {breadcrumb}
      <div className="relative flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          {eyebrow ? (
            <p className="flex items-center gap-2 text-sm font-semibold tracking-wide text-accent-strong uppercase">
              <span aria-hidden="true" className="h-0.5 w-6 rounded-full bg-accent" />
              {eyebrow}
            </p>
          ) : null}
          <h1
            id={titleId}
            className={cn(
              'font-display font-semibold tracking-tight text-primary-strong',
              hero ? 'text-3xl sm:text-4xl' : 'text-3xl',
            )}
          >
            {title}
          </h1>
          {description ? (
            <p className="max-w-3xl text-lg text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div>
        ) : null}
      </div>
      {children}
    </header>
  );
}
