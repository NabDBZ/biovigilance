import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { ICON_PROPS } from '../lib/tones.js';

export interface Step {
  id: string;
  label: ReactNode;
  description?: ReactNode;
}

export interface StepIndicatorProps {
  /** Nom accessible de la liste d'étapes (« Avancement du cas »). */
  label: string;
  steps: readonly Step[];
  /** Index de l'étape courante ; `steps.length` = tout est terminé. */
  current: number;
  /** Textes pour les lecteurs d'écran (« terminée », « étape en cours »). */
  srCompleted: string;
  srCurrent: string;
  className?: string;
}

/**
 * Indicateur d'avancement en étapes : terminées (coche), courante (anneau d'ambre,
 * `aria-current="step"`), à venir (numéro). Le texte annonce l'état, pas seulement la forme.
 */
export function StepIndicator({
  label,
  steps,
  current,
  srCompleted,
  srCurrent,
  className,
}: StepIndicatorProps) {
  return (
    <ol aria-label={label} className={cn('flex flex-wrap gap-x-2 gap-y-3', className)}>
      {steps.map((step, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li
            key={step.id}
            aria-current={active ? 'step' : undefined}
            className="flex min-w-0 items-center gap-2"
          >
            <span
              aria-hidden="true"
              className={cn(
                'inline-flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold',
                done && 'border-primary bg-primary text-primary-foreground',
                active && 'border-accent bg-accent-soft text-accent-strong ring-4 ring-accent/15',
                !done && !active && 'border-border-strong bg-surface text-muted-foreground',
              )}
            >
              {done ? <Check {...ICON_PROPS} strokeWidth={3} className="size-4" /> : i + 1}
            </span>
            <span className="flex min-w-0 flex-col">
              <span
                className={cn(
                  'text-sm leading-tight',
                  active ? 'font-bold text-foreground' : 'text-muted-foreground',
                  done && 'text-foreground',
                )}
              >
                {step.label}
                {done ? <span className="sr-only"> ({srCompleted})</span> : null}
                {active ? <span className="sr-only"> ({srCurrent})</span> : null}
              </span>
              {step.description ? (
                <span className="text-xs text-muted-foreground">{step.description}</span>
              ) : null}
            </span>
            {i < steps.length - 1 ? (
              <span
                aria-hidden="true"
                className={cn(
                  'mx-1 hidden h-0.5 w-6 rounded-full sm:block',
                  done ? 'bg-primary' : 'bg-border',
                )}
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
