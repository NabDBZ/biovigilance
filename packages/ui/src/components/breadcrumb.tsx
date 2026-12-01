import { ChevronRight } from 'lucide-react';
import type { ElementType, ReactNode } from 'react';
import { ICON_PROPS } from '../lib/tones.js';

export interface BreadcrumbItem {
  label: ReactNode;
  /** Absent pour la page courante. */
  href?: string;
}

export interface BreadcrumbProps {
  /** Nom accessible (« Fil d'Ariane »). */
  label: string;
  items: readonly BreadcrumbItem[];
  linkAs?: ElementType;
  className?: string;
}

/**
 * Fil d'Ariane : liens vers les niveaux supérieurs ; un élément sans lien est la page courante
 * (`aria-current="page"`).
 */
export function Breadcrumb({ label, items, linkAs: LinkAs = 'a', className }: BreadcrumbProps) {
  return (
    <nav aria-label={label} className={className}>
      <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={i} className="flex items-center gap-1">
              {item.href ? (
                <LinkAs
                  href={item.href}
                  className="inline-flex min-h-11 items-center rounded-sm px-1 font-medium text-primary no-underline hover:underline sm:min-h-8"
                >
                  {item.label}
                </LinkAs>
              ) : (
                <span aria-current="page" className="px-1 font-semibold text-foreground">
                  {item.label}
                </span>
              )}
              {last ? null : <ChevronRight {...ICON_PROPS} className="size-4 text-border-strong" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
