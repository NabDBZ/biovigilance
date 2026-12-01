'use client';

import {
  Callout,
  DeadlineChip,
  type DeadlineUrgency,
  LoadingState,
  PageHeader as UiPageHeader,
  Section as UiSection,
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
import { M4ApiError } from '../_lib/api-client';
import { countdown } from '../_lib/countdown';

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

/** Horloge rafraîchie chaque minute (compte à rebours à la minute). */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Date et heure (heure de l'Est). */
export function useFormatDateTime() {
  const locale = useLocale();
  return (iso: string | null | undefined) => {
    if (!iso) return '—';
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-CA' : 'fr-CA', {
      timeZone: 'America/Toronto',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  };
}

/** Urgence affichée selon le ton du compte à rebours. */
const URGENCY: Record<string, DeadlineUrgency> = {
  ok: 'later',
  warning: 'soon',
  danger: 'overdue',
};

/** Compte à rebours d'une échéance (à la minute pour les règles en heures). */
export function CountdownLabel({ dueAt, hourly }: { dueAt: string; hourly: boolean }) {
  const t = useTranslations('m4.countdown');
  const fmt = useFormatDateTime();
  const now = useNow();
  const c = countdown(dueAt, now, hourly);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <DeadlineChip
        urgency={URGENCY[c.tone] ?? 'later'}
        label={
          <span data-testid="countdown">
            {t(c.key, { hours: c.hours, minutes: c.minutes, days: c.days })}
          </span>
        }
      />
      <span className="text-sm text-muted-foreground">{t('due', { at: fmt(dueAt) })}</span>
    </span>
  );
}

/** Message d'erreur (code ou motif métier traduit, sans détail technique). */
export function ErrorAlert({ error }: { error: unknown }) {
  const t = useTranslations('m4.errors');
  const reason = error instanceof M4ApiError ? (error.reason ?? error.code) : 'UNKNOWN';
  const known = [
    'FORBIDDEN',
    'NOT_FOUND',
    'NETWORK',
    'CONTRACT',
    'M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY',
  ].includes(reason);
  return (
    <Callout tone="danger" role="alert" title={t(known ? (reason as 'UNKNOWN') : 'UNKNOWN')} />
  );
}

/** Indicateur de chargement accessible. */
export function Loading() {
  const t = useTranslations('m4.common');
  return <LoadingState label={t('loading')} />;
}

/** En-tête de page. */
export function PageHeader({ title, intro }: { title: string; intro?: string }) {
  return <UiPageHeader title={title} description={intro} />;
}

/** Section titrée. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <UiSection title={title} aria-label={title} variant="plain">
      {children}
    </UiSection>
  );
}
