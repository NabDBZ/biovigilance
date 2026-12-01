import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { ICON_PROPS, TONE_ICONS, TONE_SOFT, TONE_STRONG, type Tone } from '../lib/tones.js';

export interface CalloutProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: Tone;
  /** Ce qui se passe (une phrase). */
  title?: ReactNode;
  /** Quoi faire ensuite (bouton ou lien). */
  action?: ReactNode;
  icon?: ReactNode;
}

/**
 * Encadré de message : icône + titre + explication + action. Pour une erreur : ce qui s'est passé
 * et quoi faire ensuite. Le rôle (`alert`, `status`) est fourni par l'appelant selon le contexte.
 */
export function Callout({
  tone = 'info',
  title,
  action,
  icon,
  className,
  children,
  ...props
}: CalloutProps) {
  const Icon = TONE_ICONS[tone];
  return (
    <div
      className={cn(
        'flex gap-3 rounded-md border border-l-4 p-4 text-foreground',
        TONE_SOFT[tone],
        tone === 'neutral' ? 'border-l-border-strong' : 'border-l-current',
        className,
      )}
      {...props}
    >
      <span className={cn('mt-0.5 shrink-0 [&_svg]:size-5', TONE_STRONG[tone])}>
        {icon ?? <Icon {...ICON_PROPS} />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-foreground">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className="text-base">{children}</div> : null}
        {action ? <div className="mt-2 flex flex-wrap gap-2">{action}</div> : null}
      </div>
    </div>
  );
}
