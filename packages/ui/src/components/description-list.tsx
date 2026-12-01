import type { ReactNode } from 'react';
import { cn } from '../lib/cn.js';

export interface DescriptionItem {
  /** Nom du champ (« Numéro », « Auteur »). */
  term: ReactNode;
  /** Valeur ; un tiret ou « Non renseigné » plutôt qu'une case vide. */
  description: ReactNode;
  /** Occupe toute la largeur (texte long). */
  wide?: boolean;
  /** Attributs de test sur la valeur. */
  testId?: string;
}

export interface DescriptionListProps {
  items: readonly DescriptionItem[];
  /** Nombre de colonnes sur grand écran. */
  columns?: 1 | 2 | 3;
  className?: string;
}

/**
 * Fiche « libellé : valeur » (liste de description `dl`) : libellé discret au-dessus, valeur
 * lisible en dessous, sur une grille de 1 à 3 colonnes. Pour les fiches de détail.
 */
export function DescriptionList({ items, columns = 2, className }: DescriptionListProps) {
  return (
    <dl
      className={cn(
        'grid grid-cols-1 gap-x-6 gap-y-4',
        columns === 2 && 'sm:grid-cols-2',
        columns === 3 && 'sm:grid-cols-2 lg:grid-cols-3',
        className,
      )}
    >
      {items.map((item, index) => (
        <div
          key={index}
          className={cn(
            'flex min-w-0 flex-col gap-1 border-b border-border pb-3',
            item.wide && 'sm:col-span-full',
          )}
        >
          <dt className="text-sm font-semibold text-muted-foreground">{item.term}</dt>
          <dd className="break-words text-foreground" data-testid={item.testId}>
            {item.description}
          </dd>
        </div>
      ))}
    </dl>
  );
}
