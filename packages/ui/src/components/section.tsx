import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/cn.js';

export interface SectionProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /** Titre de la section (Fraunces) : nomme la région (`aria-labelledby`). */
  title: ReactNode;
  /** Phrase d'explication en langage simple, sous le titre. */
  description?: ReactNode;
  /** Icône décorative (lucide) dans une pastille. */
  icon?: ReactNode;
  /** Actions alignées à droite (bouton secondaire, lien « Tout voir »). */
  actions?: ReactNode;
  /** Pied de section (actions de formulaire, pagination). */
  footer?: ReactNode;
  /** Niveau de titre, pour respecter la hiérarchie de la page (WCAG 1.3.1). */
  headingLevel?: 2 | 3 | 4;
  /** Identifiant du titre (sinon dérivé de `id`). */
  titleId?: string;
  /** `flush` : contenu collé aux bords (tableau) ; `plain` : sans carte (titre + contenu). */
  variant?: 'card' | 'flush' | 'plain';
}

/**
 * Section de page : « tiroir » titré qui regroupe une information ou un groupe de champs.
 * Remplace les `<section><h2>` bruts : titre en Fraunces, aide, actions, contenu, pied.
 */
export function Section({
  title,
  description,
  icon,
  actions,
  footer,
  headingLevel = 2,
  titleId,
  variant = 'card',
  id,
  className,
  children,
  ...props
}: SectionProps) {
  const Heading = `h${headingLevel}` as const;
  const headingId = titleId ?? (id ? `${id}-title` : undefined);
  const card = variant !== 'plain';
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={cn(
        'flex flex-col',
        card && 'rounded-lg border border-border bg-surface text-foreground shadow-card',
        !card && 'gap-3',
        variant === 'flush' && 'overflow-hidden',
        className,
      )}
      {...props}
    >
      <div
        className={cn('flex flex-wrap items-start gap-3', card && 'px-5 pt-5 pb-3 sm:px-6 sm:pt-6')}
      >
        {icon ? (
          <span
            aria-hidden="true"
            className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary-strong [&_svg]:size-5"
          >
            {icon}
          </span>
        ) : null}
        <div className="flex min-w-[12rem] flex-1 flex-col gap-1">
          <Heading
            id={headingId}
            className={cn(
              'font-display font-semibold tracking-tight text-primary-strong',
              headingLevel === 2 ? 'text-xl' : 'text-lg',
            )}
          >
            {title}
          </Heading>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
      <div
        className={cn(
          'flex flex-col gap-4',
          variant === 'card' && 'px-5 pb-5 sm:px-6 sm:pb-6',
          variant === 'flush' &&
            '[&>*:last-child:not(:has(>table))]:mb-5 [&>*:not(:has(>table))]:mx-5 sm:[&>*:not(:has(>table))]:mx-6 [&>div:has(>table)]:rounded-none [&>div:has(>table)]:border-x-0 [&>div:has(>table)]:border-b-0 [&>div:has(>table)]:shadow-none',
        )}
      >
        {children}
      </div>
      {footer ? (
        <div
          className={cn(
            'flex flex-wrap items-center gap-3',
            card ? 'border-t border-border px-5 py-3 sm:px-6' : 'pt-1',
          )}
        >
          {footer}
        </div>
      ) : null}
    </section>
  );
}
