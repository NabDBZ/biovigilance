import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/cn.js';

/** Carte « tiroir » : surface blanche, bord fin, ombre légère ; `interactive` la soulève au survol. */
export function Card({
  className,
  interactive,
  ...props
}: HTMLAttributes<HTMLElement> & { interactive?: boolean }) {
  return (
    <section
      className={cn(
        'rounded-lg border border-border bg-surface text-foreground shadow-card',
        interactive &&
          'transition-[box-shadow,transform,border-color] duration-200 ease-out hover:-translate-y-px hover:border-primary/40 hover:shadow-raised',
        className,
      )}
      {...props}
    />
  );
}

export interface CardHeaderProps extends HTMLAttributes<HTMLDivElement> {
  /** Icône décorative de l'en-tête (lucide), affichée dans une pastille. */
  icon?: ReactNode;
  /** Actions alignées à droite (lien « Tout voir », bouton). */
  actions?: ReactNode;
}

export function CardHeader({ className, icon, actions, children, ...props }: CardHeaderProps) {
  return (
    <div
      className={cn('flex flex-wrap items-start gap-3 p-5 pb-3 sm:p-6 sm:pb-3', className)}
      {...props}
    >
      {icon ? (
        <span
          aria-hidden="true"
          className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary-strong [&_svg]:size-5"
        >
          {icon}
        </span>
      ) : null}
      <div className="flex min-w-[12rem] flex-1 flex-col gap-1">{children}</div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export interface CardTitleProps extends HTMLAttributes<HTMLHeadingElement> {
  /** Niveau de titre, pour respecter la hiérarchie de la page (WCAG 1.3.1). */
  level?: 2 | 3 | 4;
}

export function CardTitle({ className, level = 2, ...props }: CardTitleProps) {
  const Heading = `h${level}` as const;
  return (
    <Heading
      className={cn(
        'font-display text-xl font-semibold tracking-tight text-primary-strong',
        className,
      )}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-sm text-muted-foreground', className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-5 pb-5 sm:px-6 sm:pb-6', className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-3 border-t border-border px-5 py-3 sm:px-6',
        className,
      )}
      {...props}
    />
  );
}
