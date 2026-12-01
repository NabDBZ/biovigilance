'use client';

import {
  Badge,
  Countdown,
  DISPLAY_TIME_ZONE,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type BadgeTone,
} from '@biovigil/ui';
import { useLocale, useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DependencyList,
  type ReactNode,
} from 'react';
import { Link } from '../../../../i18n/navigation';
import { M6ApiError, m6Api, type M6BoardItem } from '../_lib/api-client';

/** État d'un chargement. */
export interface AsyncState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

/** Charge une ressource et la recharge à la demande. */
export function useApi<T>(load: () => Promise<T>, deps: DependencyList): AsyncState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const ref = useRef(load);
  ref.current = load;
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    ref.current().then(
      (v) => {
        if (cancelled) return;
        setData(v);
        setError(undefined);
        setLoading(false);
      },
      (e: unknown) => {
        if (cancelled) return;
        setError(e);
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dépendances fournies par l'appelant
  }, [tick, ...deps]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { data, error, loading, reload };
}

const KNOWN_ERRORS = [
  'FORBIDDEN',
  'NOT_FOUND',
  'NETWORK',
  'CONTRACT',
  'VALIDATION',
  'INVALID_STATE',
  'CONFLICT',
  'LOCKED',
  'REASON_REQUIRED',
  'REAUTH_FAILED',
];

/** Message d'erreur (code normalisé, sans détail technique). */
export function ErrorAlert({ error }: { error: unknown }) {
  const t = useTranslations('m6.common.errors');
  const raw = error instanceof M6ApiError ? error.code : 'UNKNOWN';
  const code = KNOWN_ERRORS.includes(raw) ? raw : 'UNKNOWN';
  return (
    <p role="alert" className="rounded-md border border-danger bg-danger/10 p-3 text-sm">
      {t(code as 'UNKNOWN')}
    </p>
  );
}

/** Indicateur de chargement accessible. */
export function Loading() {
  const t = useTranslations('m6.common');
  return (
    <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
      {t('loading')}
    </p>
  );
}

/** Message d'état annoncé (enregistrement, etc.). */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="rounded-md border border-border-strong bg-muted p-2 text-sm">
      {children}
    </p>
  );
}

/** En-tête de page. */
export function PageHeader({ title, intro }: { title: string; intro?: string }) {
  return (
    <header className="flex flex-col gap-1">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {intro ? <p className="text-sm text-muted-foreground">{intro}</p> : null}
    </header>
  );
}

/** Date et heure en heure de l'Est. */
export function DateTime({
  iso,
  dateOnly,
}: {
  iso: string | null | undefined;
  dateOnly?: boolean;
}) {
  const locale = useLocale();
  if (!iso) return <span>—</span>;
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  const text = new Intl.DateTimeFormat(locale === 'en' ? 'en-CA' : 'fr-CA', {
    timeZone: DISPLAY_TIME_ZONE,
    dateStyle: 'medium',
    ...(dateOnly || iso.length === 10 ? {} : { timeStyle: 'short' }),
  }).format(d);
  return <time dateTime={iso}>{text}</time>;
}

/** Échéance avec compte à rebours (jours civils HE ; heures restantes sous 48 h). */
export function Due({ dueAt }: { dueAt: string | null | undefined }) {
  const t = useTranslations('m6.countdown');
  if (!dueAt) return <span>{t('none')}</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <DateTime iso={dueAt} />
      <Countdown
        dueAt={dueAt}
        labels={(info) => ({
          short: t(`${info.state}.short`, { days: info.days }),
          full: t(`${info.state}.full`, { days: info.days }),
        })}
      />
    </span>
  );
}

const STATUS_TONES: Record<string, BadgeTone> = {
  accepted: 'success',
  acknowledged: 'success',
  production: 'success',
  signed: 'success',
  validated: 'success',
  active: 'success',
  clean: 'success',
  failed_transport: 'danger',
  hc_validation_failed: 'danger',
  rejected: 'danger',
  validation_failed: 'danger',
  expired: 'danger',
  revoked: 'danger',
  anomalies: 'warning',
  open: 'warning',
  manual_pending: 'warning',
  suspended: 'warning',
};

/** Pastille d'état (libellé traduit ; le texte porte l'information, pas seulement la couleur). */
export function StatusPill({ status }: { status: string }) {
  const t = useTranslations('m6.statuses');
  return <Badge tone={STATUS_TONES[status] ?? 'neutral'}>{t(status as 'queued')}</Badge>;
}

/** Autorité traduite. */
export function useAuthorityLabel() {
  const t = useTranslations('m6.authorities');
  return (a: string | undefined) => (a ? t(a as 'HC_CV') : '—');
}

/** Canal traduit. */
export function useChannelLabel() {
  const t = useTranslations('m6.channels');
  return (c: string | undefined) => (c ? t(c as 'email') : '—');
}

/** Navigation entre les écrans de M6 (une seule entrée de la coquille : `/submissions`). */
const LINKS = [
  ['overview', '/submissions'],
  ['dashboard', '/submissions/dashboard'],
  ['profile', '/submissions/profile'],
  ['dossiers', '/submissions/dossiers'],
  ['enrollments', '/submissions/enrollments'],
  ['transmissions', '/submissions/transmissions'],
  ['queue', '/submissions/queue'],
  ['outages', '/submissions/outages'],
  ['reconciliation', '/submissions/reconciliation'],
] as const;

/** Barre de navigation de M6. */
export function M6Nav({ current }: { current?: (typeof LINKS)[number][0] }) {
  const t = useTranslations('m6.nav');
  return (
    <nav aria-label={t('label')} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {LINKS.map(([key, href]) => (
        <Link
          key={key}
          href={href}
          className="underline"
          {...(current === key ? { 'aria-current': 'page' as const } : {})}
        >
          {t(key)}
        </Link>
      ))}
    </nav>
  );
}

/**
 * Tableau de suivi : état, échéance (compte à rebours), responsable et prochaine action de
 * chaque élément (`GET /board`). Aucune PII : libellés, codes et identifiants.
 */
export function BoardTable({ items, caption }: { items: M6BoardItem[]; caption: string }) {
  const t = useTranslations('m6.board');
  const labelOf = useAuthorityLabel();
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('empty')}</p>;
  }
  return (
    <Table data-testid="board">
      <TableCaption>{caption}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{t('kind')}</TableHead>
          <TableHead scope="col">{t('label')}</TableHead>
          <TableHead scope="col">{t('status')}</TableHead>
          <TableHead scope="col">{t('due')}</TableHead>
          <TableHead scope="col">{t('owner')}</TableHead>
          <TableHead scope="col">{t('nextAction')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((i) => (
          <TableRow key={`${i.kind}-${i.id}`} data-testid="board-row">
            <TableCell>{t(`kinds.${i.kind}`)}</TableCell>
            <TableCell>
              <Link href={i.href} className="underline">
                {i.label}
              </Link>
              {i.authority ? <span className="block text-xs">{labelOf(i.authority)}</span> : null}
            </TableCell>
            <TableCell>
              <StatusPill status={i.status} />
            </TableCell>
            <TableCell>
              <Due dueAt={i.dueAt} />
            </TableCell>
            <TableCell>{i.owner.role ? t(`owners.${i.owner.role}` as 'owners.qa') : '—'}</TableCell>
            <TableCell>{t(`actions.${i.nextAction}`)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Classes partagées des champs de formulaire (focus visible, ≥ 40 px). */
export const fieldClass =
  'min-h-10 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground ' +
  'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';

export const labelClass = 'text-sm font-medium';

/** Section du tableau de suivi chargée depuis l'API. */
export function BoardSection({ section, caption }: { section?: string; caption: string }) {
  const board = useApi(() => m6Api.board(section), [section]);
  if (board.loading) return <Loading />;
  if (board.error || !board.data) return <ErrorAlert error={board.error} />;
  return <BoardTable items={board.data.items} caption={caption} />;
}
