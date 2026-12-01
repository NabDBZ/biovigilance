import {
  Circle,
  CircleCheck,
  Info,
  OctagonAlert,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';

/** Tons sémantiques ; chaque paire texte/fond a un contraste ≥ 4,5:1 (WCAG 1.4.3). */
export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

/** Icône par défaut de chaque ton : la couleur n'est jamais seule porteuse de sens (WCAG 1.4.1). */
export const TONE_ICONS: Record<Tone, LucideIcon> = {
  neutral: Circle,
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: OctagonAlert,
};

/** Classes texte + fond doux + bordure de chaque ton. */
export const TONE_SOFT: Record<Tone, string> = {
  neutral: 'bg-sunken text-muted-foreground border-border-strong/40',
  info: 'bg-info-soft text-info border-info/30',
  success: 'bg-success-soft text-success border-success/30',
  warning: 'bg-warning-soft text-warning border-warning/35',
  danger: 'bg-danger-soft text-danger border-danger/35',
};

/** Couleur d'accent (filet, icône) de chaque ton. */
export const TONE_STRONG: Record<Tone, string> = {
  neutral: 'text-muted-foreground',
  info: 'text-info',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
};

/** Propriétés communes des icônes lucide (trait cohérent 1,75 px, décoratives). */
export const ICON_PROPS = { 'aria-hidden': true, focusable: false, strokeWidth: 1.75 } as const;
