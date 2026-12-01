'use client';

import type { SearchQuery } from '@biovigil/contracts';
import { Button } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { Link, usePathname, useRouter } from '../../../../../i18n/navigation';
import { ErrorAlert, Loading, useApi, useDateTime } from '../../documents/_components/common';
import { fieldClass, labelClass } from '../../documents/_components/form';
import {
  paramsFromQuery,
  queryFromParams,
  searchApi,
  snippetSegments,
  type SearchHit,
} from '../_lib/search-api';

const FACET_KEYS = ['docType', 'status', 'module', 'language'] as const;
type FacetKey = (typeof FACET_KEYS)[number];
/** Facette → champ filtrable de la requête. */
const FACET_FIELD: Partial<Record<FacetKey, 'types' | 'status' | 'modules'>> = {
  docType: 'types',
  status: 'status',
  module: 'modules',
};

/** Extrait surligné (segments ; aucun HTML injecté). */
export function Snippet({ snippet }: { snippet: string }) {
  return (
    <p className="text-sm text-muted-foreground">
      {snippetSegments(snippet).map((s, i) =>
        s.mark ? (
          <mark key={i} className="rounded bg-warning-soft px-0.5 text-foreground">
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </p>
  );
}

/** Écran E12 « Recherche » : barre, filtres, facettes, tri, résultats, recherches sauvegardées. */
export function SearchScreen() {
  const t = useTranslations('core.search');
  const id = useId();
  const format = useDateTime();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const query = useMemo(() => queryFromParams(new URLSearchParams(params.toString())), [params]);
  const [draft, setDraft] = useState(query.q ?? '');
  const [din, setDin] = useState((query.dins ?? []).join(','));
  const [more, setMore] = useState<SearchHit[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [saveName, setSaveName] = useState('');
  const [shared, setShared] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    setDraft(query.q ?? '');
    setDin((query.dins ?? []).join(','));
    setMore([]);
    setCursor(undefined);
  }, [query]);
  const hasQuery = Object.keys(query).length > 0;
  const results = useApi(
    () => (hasQuery ? searchApi.search(query) : Promise.resolve(undefined)),
    [paramsFromQuery(query)],
  );
  const saved = useApi(() => searchApi.saved(), []);

  const go = (next: SearchQuery) => {
    const qs = paramsFromQuery(next);
    router.push(qs ? `${pathname}?${qs}` : pathname);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const dins = din
      .split(/[\s,]+/)
      .map((d) => d.trim())
      .filter((d) => /^\d{8}$/.test(d));
    const { q: _q, dins: _d, ...rest } = query;
    go({ ...rest, ...(draft.trim() ? { q: draft.trim() } : {}), ...(dins.length ? { dins } : {}) });
  };
  const toggleFacet = (key: FacetKey, value: string) => {
    const field = FACET_FIELD[key];
    if (!field) {
      go({ ...query, language: query.language === value ? undefined : (value as 'fr' | 'en') });
      return;
    }
    const current = (query[field] as string[] | undefined) ?? [];
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    go({ ...query, [field]: next.length ? next : undefined });
  };
  const isActive = (key: FacetKey, value: string) => {
    const field = FACET_FIELD[key];
    if (!field) return query.language === value;
    return ((query[field] as string[] | undefined) ?? []).includes(value);
  };
  const loadMore = async () => {
    const next = cursor ?? results.data?.nextCursor;
    if (!next) return;
    try {
      const page = await searchApi.search(query, next);
      setMore((m) => [...m, ...page.items]);
      setCursor(page.nextCursor ?? '');
    } catch (e) {
      setError(e);
    }
  };
  const save = async () => {
    setError(undefined);
    try {
      await searchApi.save(saveName, query, shared);
      setNotice(t('saved.done', { name: saveName.trim() }));
      setSaveName('');
      saved.reload();
    } catch (e) {
      setError(e);
    }
  };
  const remove = async (savedId: string, name: string) => {
    setError(undefined);
    try {
      await searchApi.remove(savedId);
      setNotice(t('saved.removed', { name }));
      saved.reload();
    } catch (e) {
      setError(e);
    }
  };

  const items = [...(results.data?.items ?? []), ...more];
  const nextAvailable = cursor === undefined ? results.data?.nextCursor : cursor || undefined;
  const facetLabel = (key: FacetKey, value: string) => {
    const k = `facetValues.${key}.${value}`;
    return t.has(k as never) ? t(k as never) : value;
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground">{t('intro')}</p>
      </div>
      <form
        role="search"
        aria-label={t('formLabel')}
        onSubmit={submit}
        className="flex flex-col gap-3"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-q`} className={labelClass}>
            {t('query')}
          </label>
          <input
            id={`${id}-q`}
            type="search"
            className={fieldClass}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-describedby={`${id}-q-hint`}
            data-testid="search-input"
          />
          <p id={`${id}-q-hint`} className="text-sm text-muted-foreground">
            {t('syntaxHint')}
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-din`} className={labelClass}>
              {t('din')}
            </label>
            <input
              id={`${id}-din`}
              className={fieldClass}
              inputMode="numeric"
              value={din}
              onChange={(e) => setDin(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-lang`} className={labelClass}>
              {t('language')}
            </label>
            <select
              id={`${id}-lang`}
              className={fieldClass}
              value={query.language ?? 'auto'}
              onChange={(e) =>
                go({
                  ...query,
                  language: e.target.value === 'auto' ? undefined : (e.target.value as 'fr' | 'en'),
                })
              }
            >
              <option value="auto">{t('languages.auto')}</option>
              <option value="fr">{t('languages.fr')}</option>
              <option value="en">{t('languages.en')}</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-sort`} className={labelClass}>
              {t('sort')}
            </label>
            <select
              id={`${id}-sort`}
              className={fieldClass}
              value={query.sort ?? 'relevance'}
              onChange={(e) =>
                go({ ...query, sort: e.target.value as NonNullable<SearchQuery['sort']> })
              }
            >
              <option value="relevance">{t('sorts.relevance')}</option>
              <option value="date_desc">{t('sorts.date_desc')}</option>
              <option value="date_asc">{t('sorts.date_asc')}</option>
            </select>
          </div>
        </div>
        <div>
          <Button type="submit" data-testid="search-submit">
            {t('submit')}
          </Button>
        </div>
      </form>

      <p role="status" className="text-sm text-success empty:hidden">
        {notice}
      </p>
      {error ? <ErrorAlert error={error} /> : null}

      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <aside className="flex flex-col gap-4" aria-label={t('facetsLabel')}>
          {results.data
            ? FACET_KEYS.map((key) => {
                const values = results.data?.facets[key] ?? [];
                if (values.length === 0) return null;
                return (
                  <fieldset key={key} className="flex flex-col gap-1">
                    <legend className={labelClass}>{t(`facets.${key}`)}</legend>
                    {values.map((f) => (
                      <label key={f.value} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="size-4"
                          checked={isActive(key, f.value)}
                          onChange={() => toggleFacet(key, f.value)}
                        />
                        <span>
                          {facetLabel(key, f.value)} ({f.count})
                        </span>
                      </label>
                    ))}
                  </fieldset>
                );
              })
            : null}
          <section aria-labelledby={`${id}-saved`} className="flex flex-col gap-2">
            <h2 id={`${id}-saved`} className="text-lg font-semibold">
              {t('saved.title')}
            </h2>
            {saved.error ? <ErrorAlert error={saved.error} /> : null}
            {saved.data && saved.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('saved.empty')}</p>
            ) : null}
            <ul className="flex flex-col gap-1 text-sm" data-testid="saved-searches">
              {(saved.data ?? []).map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/search?${paramsFromQuery(s.query)}`}
                    className="font-medium text-primary-strong underline"
                  >
                    {s.name}
                  </Link>
                  {s.shared ? (
                    <span className="text-xs text-muted-foreground">{t('saved.sharedBadge')}</span>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t('saved.remove', { name: s.name })}
                    onClick={() => void remove(s.id, s.name)}
                  >
                    {t('saved.removeShort')}
                  </Button>
                </li>
              ))}
            </ul>
            {hasQuery ? (
              <div className="flex flex-col gap-2 rounded-md border border-border p-3">
                <label htmlFor={`${id}-save-name`} className={labelClass}>
                  {t('saved.name')}
                </label>
                <input
                  id={`${id}-save-name`}
                  className={fieldClass}
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                />
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={shared}
                    onChange={(e) => setShared(e.target.checked)}
                  />
                  {t('saved.shared')}
                </label>
                <Button
                  size="sm"
                  disabled={!saveName.trim()}
                  onClick={() => void save()}
                  data-testid="save-search"
                >
                  {t('saved.save')}
                </Button>
              </div>
            ) : null}
          </section>
        </aside>

        <section aria-labelledby={`${id}-results`} className="flex flex-col gap-3">
          <h2 id={`${id}-results`} className="text-lg font-semibold">
            {results.data
              ? t('resultsCount', { count: results.data.total ?? items.length })
              : t('results')}
          </h2>
          {!hasQuery ? <p className="text-sm text-muted-foreground">{t('empty')}</p> : null}
          {results.loading && hasQuery ? <Loading /> : null}
          {results.error ? <ErrorAlert error={results.error} /> : null}
          {results.data && items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('noResults')}</p>
          ) : null}
          <ol className="flex flex-col gap-3" data-testid="search-results">
            {items.map((h) => (
              <li
                key={`${h.source.module}/${h.source.type}/${h.source.id}`}
                className="rounded-lg border border-border p-3"
                data-testid="search-hit"
              >
                <Link href={h.urlPath} className="font-semibold text-primary-strong underline">
                  {h.title}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {[
                    t(`modules.${h.source.module}`),
                    h.docType ? facetLabel('docType', h.docType) : undefined,
                    h.status ? facetLabel('status', h.status) : undefined,
                    h.occurredAt ? format(h.occurredAt) : undefined,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {h.snippet ? <Snippet snippet={h.snippet} /> : null}
              </li>
            ))}
          </ol>
          {nextAvailable ? (
            <div>
              <Button variant="secondary" onClick={() => void loadMore()}>
                {t('more')}
              </Button>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
