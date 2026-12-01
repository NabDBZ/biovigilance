import type {
  HTMLAttributes,
  TableHTMLAttributes,
  TdHTMLAttributes,
  ThHTMLAttributes,
} from 'react';
import { cn } from '../lib/cn.js';

/**
 * Tableau de données (en-têtes `scope="col"` par défaut) dans un conteneur « tiroir » à défilement
 * horizontal : en-tête sur fond creusé, lignes aérées de 56 px, survol doux.
 */
export function Table({ className, ...props }: TableHTMLAttributes<HTMLTableElement>) {
  return (
    // Conteneur défilant atteignable au clavier (WCAG 2.1.1, règle axe « scrollable-region-focusable »).
    <div
      tabIndex={0}
      className="w-full overflow-x-auto rounded-lg border border-border bg-surface shadow-card focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <table
        className={cn('w-full caption-bottom border-collapse text-left text-base', className)}
        {...props}
      />
    </div>
  );
}

export function TableCaption({ className, ...props }: HTMLAttributes<HTMLTableCaptionElement>) {
  return (
    <caption
      className={cn(
        'border-t border-border px-4 py-3 text-left text-sm text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function TableHeader({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead className={cn('border-b border-border-strong/50 bg-sunken', className)} {...props} />
  );
}

export function TableBody({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn('[&_tr:last-child]:border-0', className)} {...props} />;
}

export function TableRow({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={cn(
        'border-b border-border transition-colors duration-150 hover:bg-primary-soft/40',
        className,
      )}
      {...props}
    />
  );
}

export function TableHead({
  className,
  scope = 'col',
  ...props
}: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope={scope}
      className={cn(
        'h-11 px-4 text-left align-middle text-sm font-semibold whitespace-nowrap text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function TableCell({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('h-14 px-4 py-2 align-middle', className)} {...props} />;
}
