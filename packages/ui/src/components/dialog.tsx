'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { Button } from './button.js';

export interface DialogProps {
  open: boolean;
  /** Appelé à la fermeture (bouton, touche Échap ou clic sur le fond). */
  onClose: () => void;
  /** Titre traduit, annoncé à l'ouverture (aria-labelledby). */
  title: ReactNode;
  /** Description traduite facultative (aria-describedby). */
  description?: ReactNode;
  /** Libellé traduit du bouton de fermeture. */
  closeLabel: string;
  children?: ReactNode;
  /** Pied de dialogue (actions). */
  footer?: ReactNode;
  className?: string;
}

/**
 * Dialogue modal minimal fondé sur l'élément natif `<dialog>` (`showModal`) : piège du focus,
 * fermeture par Échap et retour du focus sont fournis par le navigateur (WCAG 2.1.2, 2.4.3).
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  closeLabel,
  children,
  footer,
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
        'm-auto w-full max-w-lg rounded-lg border border-border bg-surface p-0 text-foreground shadow-xl',
        'backdrop:bg-overlay',
        className,
      )}
    >
      <div className="flex flex-col gap-4 p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 id={titleId} className="text-lg font-semibold">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="text-sm text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>
            {closeLabel}
          </Button>
        </div>
        {children}
        {footer ? <div className="flex justify-end gap-2">{footer}</div> : null}
      </div>
    </dialog>
  );
}
