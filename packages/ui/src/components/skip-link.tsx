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
        'sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60]',
        'focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-md focus:bg-primary focus:px-5',
        'focus:font-semibold focus:text-primary-foreground focus:no-underline focus:shadow-overlay',
        'focus:outline-3 focus:outline-offset-2 focus:outline-focus',
        className,
      )}
      {...props}
    />
  );
}
