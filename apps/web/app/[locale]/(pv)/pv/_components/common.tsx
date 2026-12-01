'use client';

/**
 * Composants communs des écrans de M1 : traductions à clés dynamiques, chargement, erreurs, date
 * HE, compte à rebours à la minute, valeur PII masquée et gabarit d'écran (sous-navigation).
 */
import { Badge, DISPLAY_TIME_ZONE } from '@biovigil/ui';
import { useLocale, useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DependencyList,
  type ReactNode,
} from 'react';
import { Link } from '../../../../../i18n/navigation';
import { M1ApiError } from '../_lib/api-client';
import { minuteCountdown } from '../_lib/countdown';

/** Traductions de M1 à clés dynamiques (énumérations des contrats). */
export function useM1T(namespace: 'm1' | `m1.${string}` = 'm1') {
  const t = useTranslations(namespace as 'm1');
  return (key: string, values?: Record<string, string | number>) =>
    (t as unknown as (k: string, v?: Record<string, string | number>) => string)(key, values);
}

/** État d'un chargement. */
export function useApi<T>(load: () => Promise<T>, deps: DependencyList) {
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
        if (!cancelled) {
          setData(v);
          setError(undefined);
          setLoading(false);
        }
      },
      (e: unknown) => {
        if (!cancelled) {
          setError(e);
          setLoading(false);
        }
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps]);
  return { data, error, loading, reload: useCallback(() => setTick((n) => n + 1), []) };
}

const KNOWN_ERRORS = [
  'FORBIDDEN',
  'NOT_FOUND',
  'VALIDATION',
  'CONFLICT',
  'INVALID_STATE',
  'LOCKED',
  'NETWORK',
  'CONTRACT',
  'TRANSFER_NOT_AUTHORIZED',
];

/** Message d'erreur traduit. */
export function ErrorText({ error }: { error: unknown }) {
  const t = useM1T('m1.common');
  const code = error instanceof M1ApiError ? error.code : 'generic';
  return (
    <p role="alert" className="text-red-800">
      {t(`errors.${KNOWN_ERRORS.includes(code) ? code : 'generic'}`)}
    </p>
  );
}

/** Zone d'état (chargement ou erreur traduite). */
export function Status({ loading, error }: { loading: boolean; error: unknown }) {
  const t = useM1T('m1.common');
  if (loading) return <p role="status">{t('loading')}</p>;
  if (error) return <ErrorText error={error} />;
  return null;
}

/** Date et heure en heure de l'Est. */
export function DateTime({ iso }: { iso: string }) {
  const locale = useLocale();
  const text = new Intl.DateTimeFormat(locale === 'en' ? 'en-CA' : 'fr-CA', {
    timeZone: DISPLAY_TIME_ZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
  return <time dateTime={iso}>{text}</time>;
}

/** Instant courant, rafraîchi chaque minute (compte à rebours à la minute). */
function useMinuteNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Échéance : date HE et compte à rebours à la minute (jours, heures, minutes). */
export function Due({ dueAt }: { dueAt: string | null | undefined }) {
  const t = useM1T('m1.common.countdown');
  const now = useMinuteNow();
  if (!dueAt) return <span>{t('none')}</span>;
  const c = minuteCountdown(dueAt, now);
  const values = { days: c.days, hours: c.hours, minutes: c.minutes };
  const label = t(c.overdue ? 'overdue' : 'remaining', values);
  return (
    <span className="flex flex-wrap items-center gap-2" data-testid="due">
      <DateTime iso={dueAt} />
      <Badge tone={c.tone} className="tabular-nums" data-state={c.overdue ? 'overdue' : 'upcoming'}>
        {label}
      </Badge>
    </span>
  );
}

/** Valeur d'un champ PII : masquée par défaut (`{ masked: true }`), en clair après démasquage. */
export function PiiValue({ value }: { value: unknown }) {
  const t = useM1T('m1.common');
  if (value === undefined || value === null) return <span>{t('empty')}</span>;
  if (typeof value === 'object' && (value as { masked?: boolean }).masked) {
    return (
      <span className="font-mono" data-testid="pii-masked">
        {t('masked')}
      </span>
    );
  }
  return <span data-testid="pii-clear">{String(value)}</span>;
}

/** Gabarit d'un écran de M1 (sous-navigation, titre, contenu). */
export function PvPage({ title, children }: { title: string; children: ReactNode }) {
  const t = useM1T('m1.nav');
  const links: [string, string][] = [
    ['/pv/intake', 'intake'],
    ['/pv/cases', 'cases'],
    ['/pv/acks', 'acks'],
    ['/pv/literature', 'literature'],
    ['/pv/duplicates', 'duplicates'],
    ['/pv/imports', 'imports'],
    ['/pv/partners', 'partners'],
    ['/pv/exports', 'exports'],
    ['/pv/dashboard', 'dashboard'],
    ['/pv/settings', 'settings'],
    ['/pv/fallback', 'fallback'],
  ];
  return (
    <div className="mx-auto max-w-6xl">
      <nav aria-label={t('section')} className="mb-4">
        <ul className="flex flex-wrap gap-4">
          {links.map(([href, key]) => (
            <li key={href}>
              <Link href={href} className="underline">
                {t(key)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <h1 className="mb-4 text-2xl font-semibold">{title}</h1>
      {children}
    </div>
  );
}

/** Champ de formulaire étiqueté. */
export function Field({
  id,
  label,
  children,
  hint,
}: {
  id: string;
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <div className="mb-3 flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-slate-700">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Classe des champs de saisie. */
export const inputClass = 'rounded border border-slate-500 px-2 py-1';
