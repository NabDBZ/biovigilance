'use client';

import { CircleQuestionMark } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { ICON_PROPS } from '../lib/tones.js';

export interface HelpHintProps {
  /** Nom accessible du bouton (« Qu'est-ce que le jour 0 ? »). */
  label: string;
  /** Explication en une ou deux phrases simples. */
  children: ReactNode;
  className?: string;
}

/**
 * Bulle « ? » qui explique un terme réglementaire (motif « divulgation » WAI-ARIA) : bouton de
 * 44 px, ouverture au clic ou au clavier, fermeture par Échap (focus rendu) ou clic extérieur.
 */
export function HelpHint({ label, children, className }: HelpHintProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  return (
    <span ref={root} className={cn('relative inline-flex align-middle', className)}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="-m-2.5 inline-flex size-11 items-center justify-center rounded-full text-primary hover:text-primary-hover"
      >
        <span className="inline-flex size-6 items-center justify-center rounded-full bg-primary-soft">
          <CircleQuestionMark {...ICON_PROPS} className="size-5" />
        </span>
      </button>
      <span
        id={id}
        role="note"
        hidden={!open}
        className="absolute top-full left-1/2 z-40 mt-3 w-72 -translate-x-1/2 rounded-md border border-border bg-surface p-4 text-left text-sm font-normal text-foreground normal-case shadow-raised"
      >
        {children}
      </span>
    </span>
  );
}
