'use client';

/**
 * Composants communs des écrans de M1 : traductions à clés dynamiques, chargement, erreurs, date
 * HE, compte à rebours à la minute, valeur PII masquée et gabarit d'écran (sous-navigation).
 */
import {
  cn,
  controlClasses,
  DeadlineChip,
  DISPLAY_TIME_ZONE,
  FormField,
  ICON_PROPS,
  PageHeader,
  SubNav,
  type BadgeTone,
  type DeadlineUrgency,
} from '@biovigil/ui';
import {
  BookOpen,
  ChartColumn,
  Copy,
  FileOutput,
  Handshake,
  HeartPulse,
  Inbox,
  LifeBuoy,
  MailCheck,
  OctagonAlert,
  Settings2,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DependencyList,
  type ReactNode,
} from 'react';
import { Link, usePathname } from '../../../../../i18n/navigation';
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
    <p
      role="alert"
      className="flex items-start gap-2 rounded-md border border-danger/35 border-l-4 border-l-danger bg-danger-soft px-4 py-3 font-semibold text-danger"
    >
      <OctagonAlert {...ICON_PROPS} className="mt-0.5 size-5 shrink-0" />
      {t(`errors.${KNOWN_ERRORS.includes(code) ? code : 'generic'}`)}
    </p>
  );
}

/** Zone d'état (chargement ou erreur traduite). */
export function Status({ loading, error }: { loading: boolean; error: unknown }) {
  const t = useM1T('m1.common');
  if (loading)
    return (
      <p role="status" className="flex items-center gap-3 py-4 text-muted-foreground">
        <span
          aria-hidden="true"
          className="size-5 animate-spin rounded-full border-2 border-primary-soft border-t-primary"
        />
        {t('loading')}
      </p>
    );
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

function urgencyOf(overdue: boolean, tone: BadgeTone): DeadlineUrgency {
  if (overdue) return 'overdue';
  if (tone === 'danger') return 'today';
  if (tone === 'warning') return 'soon';
  if (tone === 'info') return 'upcoming';
  return 'later';
}

/** Échéance : puce (icône + compte à rebours à la minute, en clair) et date HE. */
export function Due({ dueAt }: { dueAt: string | null | undefined }) {
  const t = useM1T('m1.common.countdown');
  const now = useMinuteNow();
  if (!dueAt) return <span className="text-muted-foreground">{t('none')}</span>;
  const c = minuteCountdown(dueAt, now);
  const values = { days: c.days, hours: c.hours, minutes: c.minutes };
  const label = t(c.overdue ? 'overdue' : 'remaining', values);
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1" data-testid="due">
      <DeadlineChip
        urgency={urgencyOf(c.overdue, c.tone)}
        label={label}
        data-state={c.overdue ? 'overdue' : 'upcoming'}
      />
      <span className="text-sm text-muted-foreground">
        <DateTime iso={dueAt} />
      </span>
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

const SECTIONS: [string, string, LucideIcon][] = [
  ['/pv/intake', 'intake', Inbox],
  ['/pv/cases', 'cases', HeartPulse],
  ['/pv/acks', 'acks', MailCheck],
  ['/pv/literature', 'literature', BookOpen],
  ['/pv/duplicates', 'duplicates', Copy],
  ['/pv/imports', 'imports', Upload],
  ['/pv/partners', 'partners', Handshake],
  ['/pv/exports', 'exports', FileOutput],
  ['/pv/dashboard', 'dashboard', ChartColumn],
  ['/pv/settings', 'settings', Settings2],
  ['/pv/fallback', 'fallback', LifeBuoy],
];

/**
 * Gabarit d'un écran de M1 : sous-navigation à onglets de la pharmacovigilance, en-tête de page
 * (titre, explication en langage simple, action principale), contenu.
 */
export function PvPage({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const t = useM1T('m1.nav');
  const pathname = usePathname();
  return (
    <div className="flex flex-col gap-6">
      <SubNav
        label={t('section')}
        linkAs={Link}
        items={SECTIONS.map(([href, key, Icon]) => ({
          href,
          label: t(key),
          icon: <Icon {...ICON_PROPS} />,
          current: pathname === href || pathname.startsWith(`${href}/`),
        }))}
      />
      <PageHeader title={title} description={description} actions={actions} />
      <div className="flex flex-col gap-4">{children}</div>
    </div>
  );
}

/** Champ de formulaire étiqueté (`FormField` du système : étiquette, aide, mise en page). */
export function Field({
  id,
  label,
  children,
  hint,
  wide,
}: {
  id: string;
  label: string;
  children: ReactNode;
  hint?: string;
  /** Occupe toute la largeur d'une grille de champs. */
  wide?: boolean;
}) {
  return (
    <FormField
      id={id}
      label={label}
      hint={hint}
      className={cn(
        'mb-4 [&>input]:w-full [&>select]:w-full [&>textarea]:w-full',
        wide && 'col-span-full',
      )}
    >
      {children}
    </FormField>
  );
}

/** Classe des champs de saisie. */
export const inputClass = cn(controlClasses, 'w-auto');
