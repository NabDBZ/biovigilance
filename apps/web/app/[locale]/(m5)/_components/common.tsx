'use client';

import { Badge, type BadgeTone } from '@biovigil/ui';
import { useLocale, useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DependencyList,
  type ReactNode,
} from 'react';
import { M5ApiError } from '../_lib/api-client';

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

/** Date (heure de l'Est) au format court de la langue. */
export function useFormatDate() {
  const locale = useLocale();
  return (iso: string | null | undefined) => {
    if (!iso) return '—';
    const d = iso.length === 10 ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-CA' : 'fr-CA', {
      timeZone: 'America/Toronto',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(d);
  };
}

/** Message d'erreur (code normalisé, sans détail technique). */
export function ErrorAlert({ error }: { error: unknown }) {
  const t = useTranslations('m5.common');
  const code = error instanceof M5ApiError ? error.code : 'UNKNOWN';
  const known = ['FORBIDDEN', 'NOT_FOUND', 'NETWORK', 'CONTRACT'].includes(code);
  return (
    <p role="alert" className="rounded-md border border-danger bg-danger/10 p-3 text-sm">
      {t(known ? (`errors.${code}` as 'errors.UNKNOWN') : 'errors.UNKNOWN')}
    </p>
  );
}

/** Indicateur de chargement accessible. */
export function Loading() {
  const t = useTranslations('m5.common');
  return (
    <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
      {t('loading')}
    </p>
  );
}

/** Pastille d'état. */
export function Pill({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return <Badge tone={tone}>{children}</Badge>;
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
