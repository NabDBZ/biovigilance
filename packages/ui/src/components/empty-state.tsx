import type { ReactNode } from 'react';
import { cn } from '../lib/cn.js';

export type EmptyIllustration = 'inbox' | 'search' | 'folder' | 'done';

/** Illustrations deux tons (encre + ambre sur fond creusé), décoratives. */
function Illustration({ kind }: { kind: EmptyIllustration }) {
  const ink = 'var(--color-primary)';
  const amber = 'var(--color-accent)';
  return (
    <svg viewBox="0 0 120 96" aria-hidden="true" focusable="false" className="h-24 w-30">
      <ellipse cx="60" cy="86" rx="44" ry="6" fill="var(--color-border)" />
      {kind === 'inbox' ? (
        <g strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
          <path d="M22 50 34 22h52l12 28v26H22Z" fill="#fff" stroke={ink} />
          <path d="M22 50h22l5 9h22l5-9h22" fill="none" stroke={ink} />
          <path d="M46 34h28M50 42h20" stroke={amber} />
        </g>
      ) : null}
      {kind === 'search' ? (
        <g strokeWidth="2.5" strokeLinecap="round" fill="none">
          <circle cx="54" cy="42" r="22" fill="#fff" stroke={ink} />
          <path d="m70 58 18 18" stroke={ink} strokeWidth="5" />
          <path d="M44 38a12 12 0 0 1 12-8" stroke={amber} />
        </g>
      ) : null}
      {kind === 'folder' ? (
        <g strokeWidth="2.5" strokeLinejoin="round">
          <path d="M20 26h28l7 8h45v42H20Z" fill="#fff" stroke={ink} />
          <path d="M20 42h80" stroke={ink} fill="none" />
          <rect
            x="44"
            y="52"
            width="32"
            height="12"
            rx="3"
            fill="var(--color-accent-soft)"
            stroke={amber}
          />
        </g>
      ) : null}
      {kind === 'done' ? (
        <g strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
          <path
            d="M60 10c0 0-26 26-26 44a26 26 0 0 0 52 0C86 36 60 10 60 10Z"
            fill="#fff"
            stroke={ink}
          />
          <path d="m48 54 9 9 16-18" fill="none" stroke={amber} strokeWidth="4" />
        </g>
      ) : null}
    </svg>
  );
}

export interface EmptyStateProps {
  illustration?: EmptyIllustration;
  /** Message principal, rassurant (« Rien à faire pour aujourd'hui »). */
  title: ReactNode;
  /** Ce qui apparaîtra ici, ou quoi faire ensuite. */
  description?: ReactNode;
  /** Action suivante (bouton ou lien). */
  action?: ReactNode;
  /** Niveau de titre (hiérarchie de la page). */
  headingLevel?: 2 | 3 | 4;
  /** `compact` : version dense pour les cartes. */
  size?: 'default' | 'compact';
  className?: string;
}

/** État vide illustré : illustration, message, explication, action suivante. */
export function EmptyState({
  illustration = 'inbox',
  title,
  description,
  action,
  headingLevel = 3,
  size = 'default',
  className,
}: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-2 rounded-lg border border-dashed border-border-strong/50 bg-canvas text-center',
        size === 'compact' ? 'px-4 py-5' : 'px-6 py-10',
        className,
      )}
    >
      {size === 'compact' ? null : <Illustration kind={illustration} />}
      <Heading
        className={cn(
          'font-semibold text-foreground',
          size === 'compact' ? 'text-base' : 'text-lg',
        )}
      >
        {title}
      </Heading>
      {description ? <p className="max-w-md text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
