import { cn } from '../lib/cn.js';

const SWATCHES = [
  'bg-primary text-primary-foreground',
  'bg-accent-strong text-primary-foreground',
  'bg-info text-primary-foreground',
  'bg-success text-primary-foreground',
] as const;

/** Initiales (deux au plus) d'un nom affiché. */
export function initialsOf(name: string): string {
  return name
    .replace(/\(.*?\)/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export interface AvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/** Pastille d'initiales, couleur stable dérivée du nom. Décorative : le nom est affiché à côté. */
export function Avatar({ name, size = 'md', className }: AvatarProps) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-bold tracking-wide ring-2 ring-surface',
        SWATCHES[hash % SWATCHES.length],
        size === 'sm' && 'size-8 text-xs',
        size === 'md' && 'size-10 text-sm',
        size === 'lg' && 'size-14 text-lg',
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}
