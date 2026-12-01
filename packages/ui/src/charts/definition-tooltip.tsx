'use client';
/**
 * Infobulle « Définition » d'un indicateur (lot M8-11, REQ-M8-003) : bouton accessible
 * (`aria-expanded`, `aria-controls`), contenu en `role="region"` (formule, source, période,
 * exclusions, version et empreinte), ouvert au clic ou au clavier (Entrée, Espace), fermé par
 * Échap ; le contenu reste dans le flux (jamais seulement au survol).
 */
import { useId, useState, type KeyboardEvent } from 'react';
import { cn } from '../lib/cn.js';

/** Contenu de la définition. */
export interface DefinitionInfo {
  code: string;
  version: number;
  title: string;
  formula: string;
  source: string;
  period: string;
  exclusions: string;
  /** Empreinte tronquée de la définition. */
  hash?: string | undefined;
  /** Statut lisible (ex. « approuvée », « proposée »). */
  statusLabel?: string | undefined;
}

/** Libellés de l'infobulle. */
export interface DefinitionLabels {
  button: string;
  formula: string;
  source: string;
  period: string;
  exclusions: string;
  version: string;
  hash: string;
}

/** Propriétés de l'infobulle. */
export interface DefinitionTooltipProps {
  info: DefinitionInfo;
  labels: DefinitionLabels;
  className?: string;
}

const ICON = 'ⓘ\u00a0';

/** Infobulle « Définition ». */
export function DefinitionTooltip({ info, labels, className }: DefinitionTooltipProps) {
  const id = useId().replace(/:/g, '');
  const [open, setOpen] = useState(false);
  const versionText = `v${info.version}${info.statusLabel ? ` (${info.statusLabel})` : ''}`;
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && open) {
      setOpen(false);
      e.stopPropagation();
    }
  };
  return (
    <span className={cn('inline-block align-baseline', className)} onKeyDown={onKey}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-6 items-center rounded border border-border-strong px-1.5 text-xs text-primary hover:bg-primary-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
      >
        <span aria-hidden="true">{ICON}</span>
        {labels.button}
        <span className="sr-only"> — {info.code}</span>
      </button>
      <div
        id={`${id}-panel`}
        role="region"
        aria-label={`${labels.button} ${info.code}`}
        hidden={!open}
        className="mt-1 max-w-prose rounded-md border border-border bg-surface p-2 text-sm shadow-sm"
      >
        <p className="font-semibold">
          {info.code} — {info.title}
        </p>
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          <dt className="text-muted-foreground">{labels.formula}</dt>
          <dd>{info.formula}</dd>
          <dt className="text-muted-foreground">{labels.source}</dt>
          <dd>{info.source}</dd>
          <dt className="text-muted-foreground">{labels.period}</dt>
          <dd>{info.period}</dd>
          <dt className="text-muted-foreground">{labels.exclusions}</dt>
          <dd>{info.exclusions}</dd>
          <dt className="text-muted-foreground">{labels.version}</dt>
          <dd>{versionText}</dd>
          {info.hash ? (
            <>
              <dt className="text-muted-foreground">{labels.hash}</dt>
              <dd className="font-mono text-xs">{info.hash}</dd>
            </>
          ) : null}
        </dl>
      </div>
    </span>
  );
}
