import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './table.js';

export interface DataTableColumn<T> {
  /** Clé stable de la colonne. */
  id: string;
  /** En-tête (texte traduit). */
  header: ReactNode;
  /** Contenu de la cellule pour une ligne. */
  cell: (row: T, index: number) => ReactNode;
  /** Alignement (nombres à droite). */
  align?: 'start' | 'end' | 'center';
  /** La cellule de cette colonne est l'en-tête de ligne (`<th scope="row">`). */
  rowHeader?: boolean;
  className?: string;
  /** En-tête visuellement masqué (colonne d'actions) mais lu par les lecteurs d'écran. */
  srOnlyHeader?: boolean;
}

export interface DataTableProps<T> {
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T, index: number) => string;
  /** Légende du tableau (ce qu'il contient, ordre de tri). */
  caption?: ReactNode;
  /** Affiché à la place du tableau quand `rows` est vide (en général un `EmptyState`). */
  empty?: ReactNode;
  /** Attributs propres à une ligne (`data-testid`, état). */
  rowProps?: (
    row: T,
    index: number,
  ) => HTMLAttributes<HTMLTableRowElement> & Record<string, unknown>;
  className?: string;
}

const ALIGN = { start: 'text-left', end: 'text-right', center: 'text-center' } as const;

/**
 * Tableau de données déclaratif au-dessus de `Table` : colonnes typées, légende, état vide
 * pédagogique, en-tête de ligne facultatif. Lignes aérées, en-têtes `scope="col"`.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  empty,
  rowProps,
  className,
}: DataTableProps<T>) {
  if (rows.length === 0 && empty !== undefined) return <>{empty}</>;
  return (
    <Table className={className}>
      {caption ? <TableCaption>{caption}</TableCaption> : null}
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {columns.map((c) => (
            <TableHead key={c.id} className={cn(ALIGN[c.align ?? 'start'], c.className)}>
              {c.srOnlyHeader ? <span className="sr-only">{c.header}</span> : c.header}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => (
          <TableRow key={rowKey(row, index)} {...(rowProps?.(row, index) ?? {})}>
            {columns.map((c) => {
              const classes = cn(ALIGN[c.align ?? 'start'], c.className);
              return c.rowHeader ? (
                <th
                  key={c.id}
                  scope="row"
                  className={cn('h-14 px-4 py-2 align-middle font-semibold', classes)}
                >
                  {c.cell(row, index)}
                </th>
              ) : (
                <TableCell key={c.id} className={classes}>
                  {c.cell(row, index)}
                </TableCell>
              );
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
