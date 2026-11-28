import type { AnchorHTMLAttributes } from 'react';
import { cn } from '../lib/cn.js';

export interface SkipLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  /** Identifiant de la zone principale (sans `#`). */
  targetId: string;
}

/** Lien d'évitement (WCAG 2.4.1) : invisible jusqu'à ce qu'il reçoive le focus. */
export function SkipLink({ targetId, className, ...props }: SkipLinkProps) {
  return (
    <a
      href={`#${targetId}`}
      className={cn(
        'sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50',
        'focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:text-foreground focus:shadow-lg',
        'focus:outline-3 focus:outline-offset-2 focus:outline-focus',
        className,
      )}
      {...props}
    />
  );
}
