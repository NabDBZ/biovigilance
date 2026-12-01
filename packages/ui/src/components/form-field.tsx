import type { ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { ICON_PROPS, TONE_ICONS } from '../lib/tones.js';

/** Classes des champs de saisie (input, select, textarea) : 44 px, bord ≥ 3:1, focus visible. */
export const controlClasses = cn(
  'min-h-11 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground',
  'placeholder:text-muted-foreground hover:border-primary',
  'focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus',
  'aria-[invalid=true]:border-danger aria-[invalid=true]:bg-danger-soft/40',
  'disabled:cursor-not-allowed disabled:bg-sunken',
);

/** Valeur d'`aria-describedby` d'un champ selon son aide et son erreur. */
export function fieldDescribedBy(id: string, opts: { hint?: unknown; error?: unknown }) {
  const ids = [opts.hint ? `${id}-hint` : null, opts.error ? `${id}-error` : null].filter(Boolean);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

export interface FormFieldProps {
  /** Identifiant du contrôle (enfant), qui porte `id={id}`. */
  id: string;
  label: ReactNode;
  /** Aide en langage simple, sous l'étiquette. */
  hint?: ReactNode;
  /** Message d'erreur qui dit quoi faire. */
  error?: ReactNode;
  /** Mention « obligatoire » traduite, affichée après l'étiquette. */
  requiredLabel?: string;
  /** Bulle d'aide (`HelpHint`) à côté de l'étiquette. */
  help?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Champ de formulaire : étiquette visible, aide, erreur (icône + texte), mention obligatoire.
 * L'enfant porte `id`, `aria-describedby={fieldDescribedBy(id, …)}` et `aria-invalid`.
 */
export function FormField({
  id,
  label,
  hint,
  error,
  requiredLabel,
  help,
  children,
  className,
}: FormFieldProps) {
  const ErrorIcon = TONE_ICONS.danger;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <span className="flex items-center gap-2">
        <label htmlFor={id} className="font-semibold text-foreground">
          {label}
          {requiredLabel ? (
            <span className="ml-1 text-sm font-normal text-muted-foreground">
              ({requiredLabel})
            </span>
          ) : null}
        </label>
        {help}
      </span>
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {children}
      {error ? (
        <p
          id={`${id}-error`}
          className="flex items-start gap-1.5 text-sm font-semibold text-danger"
        >
          <ErrorIcon {...ICON_PROPS} className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
