import { ArrowRight } from 'lucide-react';
import type { ElementType, ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { ICON_PROPS, TONE_ICONS, TONE_SOFT, TONE_STRONG, type Tone } from '../lib/tones.js';

export interface KpiTileProps {
  /** Ce que l'on compte, en langage simple (« En retard »). */
  label: ReactNode;
  /** Valeur (nombre ou texte court). */
  value: ReactNode;
  /** Précision sous la valeur (« dossiers à traiter en premier »). */
  hint?: ReactNode;
  /** Ton sémantique : l'icône du ton accompagne toujours la couleur. */
  tone?: Tone;
  /** Icône propre (sinon celle du ton). */
  icon?: ReactNode;
  /** Lien vers la liste correspondante : la tuile entière devient cliquable. */
  href?: string;
  /** Composant de lien (ex. `Link` de next-intl) ; `a` par défaut. */
  linkAs?: ElementType;
  className?: string;
}

/** Tuile d'indicateur : grand chiffre lisible, libellé clair, icône + couleur du ton. */
export function KpiTile({
  label,
  value,
  hint,
  tone = 'neutral',
  icon,
  href,
  linkAs: LinkAs = 'a',
  className,
}: KpiTileProps) {
  const Icon = TONE_ICONS[tone];
  const body = (
    <>
      <span className="flex items-center justify-between gap-3">
        <span className="text-base font-semibold text-foreground">{label}</span>
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex size-10 items-center justify-center rounded-full border [&_svg]:size-5',
            TONE_SOFT[tone],
          )}
        >
          {icon ?? <Icon {...ICON_PROPS} />}
        </span>
      </span>
      <span
        className={cn(
          'font-display text-4xl font-semibold tabular-nums',
          tone === 'neutral' ? 'text-primary-strong' : TONE_STRONG[tone],
        )}
      >
        {value}
      </span>
      {hint || href ? (
        <span className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>{hint}</span>
          {href ? (
            <ArrowRight
              {...ICON_PROPS}
              className="size-5 shrink-0 text-primary transition-transform duration-150 group-hover:translate-x-0.5"
            />
          ) : null}
        </span>
      ) : null}
    </>
  );
  const classes = cn(
    'group relative flex min-h-36 flex-col gap-2 overflow-hidden rounded-lg border border-border bg-surface p-4 text-foreground no-underline shadow-card sm:p-5',
    'before:absolute before:inset-x-0 before:top-0 before:h-1',
    tone === 'danger' && 'before:bg-danger',
    tone === 'warning' && 'before:bg-warning',
    tone === 'info' && 'before:bg-info',
    tone === 'success' && 'before:bg-success',
    tone === 'neutral' && 'before:bg-primary',
    href &&
      'transition-[box-shadow,transform,border-color] duration-200 ease-out hover:-translate-y-px hover:border-primary/40 hover:shadow-raised',
    className,
  );
  return href ? (
    <LinkAs href={href} className={classes}>
      {body}
    </LinkAs>
  ) : (
    <div className={classes}>{body}</div>
  );
}
