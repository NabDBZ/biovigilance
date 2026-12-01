import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { ICON_PROPS, TONE_ICONS, TONE_SOFT, type Tone } from '../lib/tones.js';

/** Tons de couleur ; chaque paire texte/fond a un contraste ≥ 4,5:1 (WCAG 1.4.3). */
export type BadgeTone = Tone;

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  /** `true` : icône par défaut du ton ; nœud : icône fournie ; absent : aucune icône. */
  icon?: boolean | ReactNode;
}

/**
 * Étiquette courte, à la manière d'une étiquette de pot d'officine. La couleur n'est jamais la
 * seule porteuse de sens (WCAG 1.4.1) : le libellé textuel la porte, l'icône la renforce.
 */
export function Badge({ tone = 'neutral', icon, className, children, ...props }: BadgeProps) {
  const Icon = TONE_ICONS[tone];
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-sm border px-2 py-0.5 text-sm font-semibold leading-5 whitespace-nowrap',
        TONE_SOFT[tone],
        className,
      )}
      {...props}
    >
      {icon === true ? <Icon {...ICON_PROPS} className="size-4 shrink-0" /> : icon || null}
      {children}
    </span>
  );
}
