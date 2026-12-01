'use client';

import type { DocumentVersionStatus } from '@biovigil/contracts';
import {
  Callout,
  Countdown,
  DISPLAY_TIME_ZONE,
  LoadingState,
  StatusBadge,
  type CountdownInfo,
  type DossierStatus,
} from '@biovigil/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import { ApiError } from '../_lib/api-client';

/** État d'un chargement asynchrone. */
export interface AsyncState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

/** Charge une ressource de l'API et la recharge à la demande (`reload`). */
export function useApi<T>(load: () => Promise<T>, deps: DependencyList): AsyncState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loadRef.current().then(
      (value) => {
        if (cancelled) return;
        setData(value);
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
  'CONFLICT',
  'FORBIDDEN',
  'NOT_FOUND',
  'VALIDATION',
  'REASON_REQUIRED',
  'INVALID_STATE',
  'LOCKED',
  'HASH_MISMATCH',
  'REAUTH_REQUIRED',
  'REAUTH_FAILED',
  'NETWORK',
  'CONTRACT',
] as const;
type KnownError = (typeof KNOWN_ERRORS)[number];

/** Code d'erreur d'une exception (code du contrat, ou `generic`). */
export function errorCode(error: unknown): string {
  return error instanceof ApiError ? error.code : 'generic';
}

/** Message d'erreur traduit, annoncé aux technologies d'assistance (`role="alert"`). */
export function ErrorAlert({ error, children }: { error: unknown; children?: React.ReactNode }) {
  const t = useTranslations('core.documents.common.errors');
  const code = errorCode(error);
  const message = (KNOWN_ERRORS as readonly string[]).includes(code)
    ? t(code as KnownError)
    : t('generic', { code });
  return (
    <Callout tone="danger" role="alert" data-error-code={code} title={message}>
      {children}
    </Callout>
  );
}

/** Indicateur de chargement (région vivante polie). */
export function Loading() {
  const t = useTranslations('core.documents.common');
  return <LoadingState label={t('loading')} />;
}

const STATUS_TO_DOSSIER: Record<DocumentVersionStatus, DossierStatus> = {
  draft: 'draft',
  in_review: 'in_review',
  approved: 'approved',
  signed: 'signed',
  submitted: 'submitted',
  superseded: 'closed',
  obsolete: 'cancelled',
};

/** Badge d'état d'une version (libellé traduit ; la couleur ne fait que le renforcer). */
export function VersionStatusBadge({ status }: { status: DocumentVersionStatus }) {
  const t = useTranslations('core.documents.versionStatus');
  return (
    <span data-testid="version-status-badge" data-version-status={status}>
      <StatusBadge status={STATUS_TO_DOSSIER[status]} label={t(status)} />
    </span>
  );
}

/** Formate un instant en heure de l'Est, avec le fuseau explicite (« HE » / « ET »). */
export function useDateTime(): (iso: string | undefined) => string {
  const locale = useLocale();
  const t = useTranslations('core');
  return useCallback(
    (iso) => {
      if (!iso) return t('documents.common.none');
      const date = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-CA' : 'en-CA', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: DISPLAY_TIME_ZONE,
      }).format(new Date(iso));
      return t('documents.common.dateTime', { date, zone: t('timezone.eastern') });
    },
    [locale, t],
  );
}

/** Compte à rebours d'une échéance (`Countdown`), libellés FR/EN. */
export function DeadlineCountdown({ dueAt }: { dueAt: string }) {
  const t = useTranslations('core.countdown');
  const format = useDateTime();
  const labels = (info: CountdownInfo) => {
    const date = format(info.dueAtIso);
    if (info.state === 'overdue')
      return { short: t('overdue'), full: t('srOverdue', { days: info.days, date }) };
    if (info.state === 'due_today')
      return { short: t('dueToday'), full: t('srDueToday', { date }) };
    return {
      short: t('remaining', { days: info.days }),
      full: t('srRemaining', { days: info.days, date }),
    };
  };
  return <Countdown dueAt={dueAt} labels={labels} />;
}

/**
 * Confirmation d'une action réussie (région vivante polie, masquée tant qu'elle est vide) :
 * encadré vert avec icône, texte en clair.
 */
export function SuccessNotice({ children }: { children?: React.ReactNode }) {
  return (
    <p
      role="status"
      className="flex items-center gap-2 rounded-md border border-success/30 border-l-4 border-l-success bg-success-soft px-4 py-2.5 font-semibold text-success empty:hidden"
    >
      {children}
    </p>
  );
}
