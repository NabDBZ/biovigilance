'use client';

/**
 * Composants communs des écrans de M3 : chargement, erreurs, cellule d'échéance avec compte à
 * rebours, tableau des dossiers (état, échéance, responsable, prochaine action), mention du NCBI
 * (REQ-M3-020) sur les écrans qui montrent des données PubMed.
 */
import {
  Countdown,
  DISPLAY_TIME_ZONE,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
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
import { Link } from '../../../../../i18n/navigation';
import { M3ApiError, type DashboardItem } from '../_lib/api-client';

/**
 * Traductions de M3 à clés dynamiques (énumérations des contrats : états, rôles, actions…). Les
 * clés existent dans `packages/i18n/messages/{fr,en}/m3.json` (test de complétude des écrans).
 */
export function useM3T(namespace: 'm3' | `m3.${string}` = 'm3') {
  const t = useTranslations(namespace as 'm3');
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

/** Zone d'état (chargement ou erreur traduite). */
export function Status({ loading, error }: { loading: boolean; error: unknown }) {
  const t = useM3T('m3.common');
  if (loading) return <p role="status">{t('loading')}</p>;
  if (error) {
    const code = error instanceof M3ApiError ? error.code : 'generic';
    const known = [
      'FORBIDDEN',
      'NOT_FOUND',
      'VALIDATION',
      'CONFLICT',
      'INVALID_STATE',
      'NETWORK',
      'CONTRACT',
    ];
    return (
      <p role="alert" className="text-red-800">
        {t(`errors.${known.includes(code) ? code : 'generic'}`)}
      </p>
    );
  }
  return null;
}

/** Date et heure en heure de l'Est. */
export function DateTime({ iso, dateOnly }: { iso: string; dateOnly?: boolean }) {
  const locale = useLocale();
  const d = new Date(dateOnly ? `${iso}T12:00:00Z` : iso);
  const text = new Intl.DateTimeFormat(locale === 'en' ? 'en-CA' : 'fr-CA', {
    timeZone: DISPLAY_TIME_ZONE,
    dateStyle: 'medium',
    ...(dateOnly ? {} : { timeStyle: 'short' }),
  }).format(d);
  return <time dateTime={iso}>{text}</time>;
}

/** Échéance avec compte à rebours. */
export function Due({ dueAt }: { dueAt: string | null }) {
  const t = useM3T('m3.common.countdown');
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

/** Tableau des dossiers : état, échéance (compte à rebours), responsable, prochaine action. */
export function DossierTable({ items, caption }: { items: DashboardItem[]; caption: string }) {
  const t = useM3T('m3');
  return (
    <Table>
      <TableCaption>{caption}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t('dossiers.kind')}</TableHead>
          <TableHead>{t('dossiers.label')}</TableHead>
          <TableHead>{t('dossiers.state')}</TableHead>
          <TableHead>{t('dossiers.due')}</TableHead>
          <TableHead>{t('dossiers.owner')}</TableHead>
          <TableHead>{t('dossiers.nextAction')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((i) => (
          <TableRow key={`${i.kind}-${i.id}`} data-testid="dossier-row">
            <TableCell>{t(`kinds.${i.kind}`)}</TableCell>
            <TableCell>
              <Link href={i.href} className="underline">
                {i.label}
              </Link>
            </TableCell>
            <TableCell>{t(`states.${i.state}`)}</TableCell>
            <TableCell>
              <Due dueAt={i.dueAt} />
            </TableCell>
            <TableCell>{t(`roles.${i.ownerRole}`)}</TableCell>
            <TableCell>{t(`actions.${i.nextAction}`)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Mention de non-responsabilité et avis de droit d'auteur du NCBI (REQ-M3-020). */
export function NcbiNotice() {
  const t = useM3T('m3.common');
  return (
    <footer className="mt-8 border-t pt-4 text-sm text-slate-700" data-testid="ncbi-notice">
      <p>{t('ncbiNotice')}</p>
    </footer>
  );
}

/** Gabarit d'un écran de M3 (titre, sous-navigation, contenu). */
export function M3Page({
  title,
  children,
  pubmed,
}: {
  title: string;
  children: ReactNode;
  pubmed?: boolean;
}) {
  const t = useM3T('m3.nav');
  const links: [string, string][] = [
    ['/m3', 'dashboard'],
    ['/m3/strategies', 'strategies'],
    ['/m3/runs', 'runs'],
    ['/m3/screening/l1', 'screeningL1'],
    ['/m3/cases', 'cases'],
    ['/m3/period-summary', 'periodSummary'],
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
      {pubmed ? <NcbiNotice /> : null}
    </div>
  );
}
