'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { ICON_PROPS, TONE_ICONS } from '../lib/tones.js';
import { Button } from './button.js';

export interface DialogProps {
  open: boolean;
  /** Appelé à la fermeture (bouton, touche Échap ou clic sur le fond). */
  onClose: () => void;
  /** Titre traduit, annoncé à l'ouverture (aria-labelledby). Pour une confirmation : une question. */
  title: ReactNode;
  /** Description traduite facultative (aria-describedby) : la conséquence, en une phrase. */
  description?: ReactNode;
  /** Libellé traduit du bouton de fermeture (nom accessible du bouton « × »). */
  closeLabel: string;
  children?: ReactNode;
  /** Pied de dialogue (actions : verbe explicite + « Annuler »). */
  footer?: ReactNode;
  /** `danger` : action irréversible (signature, soumission, annulation) signalée par une icône. */
  tone?: 'default' | 'warning' | 'danger';
  className?: string;
}

/**
 * Dialogue modal fondé sur l'élément natif `<dialog>` (`showModal`) : piège du focus, fermeture
 * par Échap et retour du focus sont fournis par le navigateur (WCAG 2.1.2, 2.4.3).
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  closeLabel,
  children,
  footer,
  tone = 'default',
  className,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const Icon = tone === 'default' ? null : TONE_ICONS[tone];

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={cn(
        'm-auto w-[calc(100%-2rem)] max-w-lg rounded-xl border border-border bg-surface p-0 text-foreground shadow-overlay',
        'backdrop:bg-overlay backdrop:backdrop-blur-[2px] open:animate-rise',
        className,
      )}
    >
      <div className="flex flex-col gap-5 p-6">
        <div className="flex items-start gap-4">
          {Icon ? (
            <span
              aria-hidden="true"
              className={cn(
                'inline-flex size-11 shrink-0 items-center justify-center rounded-full',
                tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-warning-soft text-warning',
              )}
            >
              <Icon {...ICON_PROPS} className="size-6" />
            </span>
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <h2
              id={titleId}
              className="font-display text-2xl font-semibold tracking-tight text-primary-strong"
            >
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label={closeLabel}
            className="-mt-2 -mr-2 w-11 px-0"
          >
            <X {...ICON_PROPS} />
          </Button>
        </div>
        {children}
        {footer ? (
          <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
            {footer}
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
