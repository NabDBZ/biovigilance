import type { ReactNode } from 'react';
import { cn } from '../lib/cn.js';

export interface LoadingStateProps {
  /** Libellé traduit (« Chargement… »). */
  label: ReactNode;
  /** `block` : zone réservée (carte, page) ; `inline` : dans une ligne de texte. */
  size?: 'inline' | 'block';
  className?: string;
}

/**
 * Indicateur de chargement : anneau qui tourne (immobile si `prefers-reduced-motion`) et libellé
 * annoncé poliment (`role="status"`). Jamais d'animation seule porteuse d'information.
 */
export function LoadingState({ label, size = 'inline', className }: LoadingStateProps) {
  return (
    <p
      role="status"
      className={cn(
        'flex items-center gap-3 text-muted-foreground',
        size === 'block'
          ? 'justify-center rounded-lg border border-dashed border-border bg-surface/60 px-4 py-10'
          : 'py-3',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="size-5 shrink-0 animate-spin rounded-full border-2 border-primary-soft border-t-primary"
      />
      {label}
    </p>
  );
}
