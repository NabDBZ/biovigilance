'use client';

import { MODULE_CODES } from '@biovigil/contracts';
import { Button } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { useSession } from '../../_shell/session';
import { ErrorAlert, Loading, useApi } from '../../documents/_components/common';
import { fieldClass, labelClass } from '../../documents/_components/form';
import type { AuditEventView } from '../../documents/_lib/api-client';
import {
  AUDIT_ACTIONS,
  auditApi,
  type AuditFilters,
  type ChainVerification,
} from '../_lib/audit-api';
import { AuditEventsTable } from './audit-timeline';

/** Formulaire des filtres de la piste d'audit. */
export function AuditFiltersForm({
  value,
  onSubmit,
}: {
  value: AuditFilters;
  onSubmit: (f: AuditFilters) => void;
}) {
  const t = useTranslations('core.audit');
  const tActions = useTranslations('core.documents.detail.audit.actions');
  const id = useId();
  const [f, setF] = useState<AuditFilters>(value);
  const set = (k: keyof AuditFilters, v: string) => setF((s) => ({ ...s, [k]: v || undefined }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(f);
  };
  const text = (k: keyof AuditFilters, type = 'text') => (
    <div className="flex flex-col gap-1">
      <label htmlFor={`${id}-${k}`} className={labelClass}>
        {t(`filters.${k}`)}
      </label>
      <input
        id={`${id}-${k}`}
        type={type}
        className={fieldClass}
        value={f[k] ?? ''}
        onChange={(e) => set(k, e.target.value)}
      />
    </div>
  );
  return (
    <form onSubmit={submit} className="flex flex-col gap-3" aria-label={t('filters.label')}>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-module`} className={labelClass}>
            {t('filters.module')}
          </label>
          <select
            id={`${id}-module`}
            className={fieldClass}
            value={f.module ?? ''}
            onChange={(e) => set('module', e.target.value)}
          >
            <option value="">{t('filters.any')}</option>
            {MODULE_CODES.map((m) => (
              <option key={m} value={m}>
                {m.toUpperCase()}
              </option>
            ))}
          </select>
        </div>
        {text('entityType')}
        {text('entityId')}
        {text('actorId')}
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-action`} className={labelClass}>
            {t('filters.action')}
          </label>
          <select
            id={`${id}-action`}
            className={fieldClass}
            value={f.action ?? ''}
            onChange={(e) => set('action', e.target.value)}
          >
            <option value="">{t('filters.any')}</option>
            {AUDIT_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {tActions(a)}
              </option>
            ))}
          </select>
        </div>
        {text('from', 'date')}
        {text('to', 'date')}
      </div>
      <div>
        <Button type="submit" data-testid="audit-search">
          {t('filters.submit')}
        </Button>
      </div>
    </form>
  );
}

/** Écran E14 « Piste d'audit » : recherche multicritère, chaîne, export, revue. */
export function AuditScreen() {
  const t = useTranslations('core.audit');
  const id = useId();
  const { state } = useSession();
  const perms = state.status === 'ready' ? state.permissions : new Set<string>();
  const canRead = perms.has('core.audit.read');
  const [filters, setFilters] = useState<AuditFilters>({});
  const [more, setMore] = useState<AuditEventView[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const events = useApi(
    () => (canRead ? auditApi.events(filters) : Promise.resolve(undefined)),
    [canRead, JSON.stringify(filters)],
  );
  const [chain, setChain] = useState<ChainVerification>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<unknown>();
  const [review, setReview] = useState({ from: '', to: '', size: '25' });
  const [sample, setSample] = useState<Awaited<ReturnType<typeof auditApi.sample>>>();
  const tActions = useTranslations('core.documents.detail.audit.actions');

  const run = async (fn: () => Promise<void>) => {
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(e);
    }
  };
  const items = [...(events.data?.items ?? []), ...more];
  const next = cursor === null ? events.data?.nextCursor : cursor || undefined;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground">{t('intro')}</p>
      </div>
      <p role="status" className="text-sm text-success empty:hidden">
        {notice}
      </p>
      {error ? <ErrorAlert error={error} /> : null}
      {!canRead ? <p className="text-sm text-muted-foreground">{t('noAccess')}</p> : null}
      {perms.has('core.audit.verify_chain') ? (
        <section aria-labelledby={`${id}-chain`} className="rounded-lg border border-border p-4">
          <h2 id={`${id}-chain`} className="text-lg font-semibold">
            {t('chain.title')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('chain.intro')}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              data-testid="verify-chain"
              onClick={() => void run(async () => setChain(await auditApi.verifyChain()))}
            >
              {t('chain.verify')}
            </Button>
            {chain ? (
              <p
                className={chain.ok ? 'text-sm text-success' : 'text-sm text-danger'}
                data-testid="chain-result"
              >
                {chain.ok
                  ? t('chain.ok', {
                      from: chain.checkedFrom,
                      to: chain.checkedTo,
                      anchors: chain.anchorsMatched,
                    })
                  : t('chain.broken', { seq: chain.firstBrokenSeq ?? '?' })}
              </p>
            ) : null}
          </div>
        </section>
      ) : null}
      {canRead ? (
        <section aria-labelledby={`${id}-search`} className="flex flex-col gap-3">
          <h2 id={`${id}-search`} className="text-lg font-semibold">
            {t('search.title')}
          </h2>
          <AuditFiltersForm
            value={filters}
            onSubmit={(f) => {
              setMore([]);
              setCursor(null);
              setFilters(f);
            }}
          />
          {perms.has('core.audit.export') ? (
            <div className="flex flex-wrap gap-2">
              {(['csv', 'jsonl'] as const).map((format) => (
                <Button
                  key={format}
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void run(async () => {
                      const r = await auditApi.exportEvents(filters, format);
                      setNotice(t('export.done', { id: r.exportId, format: format.toUpperCase() }));
                    })
                  }
                >
                  {t('export.button', { format: format.toUpperCase() })}
                </Button>
              ))}
            </div>
          ) : null}
          {events.loading && !events.data ? <Loading /> : null}
          {events.error ? <ErrorAlert error={events.error} /> : null}
          {events.data && items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('timeline.empty')}</p>
          ) : null}
          {items.length > 0 ? (
            <AuditEventsTable events={items} caption={t('search.caption')} />
          ) : null}
          {next ? (
            <div>
              <Button
                variant="secondary"
                onClick={() =>
                  void run(async () => {
                    const page = await auditApi.events(filters, next);
                    setMore((m) => [...m, ...page.items]);
                    setCursor(page.nextCursor ?? '');
                  })
                }
              >
                {t('search.more')}
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}
      {canRead ? (
        <section aria-labelledby={`${id}-review`} className="rounded-lg border border-border p-4">
          <h2 id={`${id}-review`} className="text-lg font-semibold">
            {t('review.title')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('review.intro')}</p>
          <form
            className="mt-2 flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () =>
                setSample(await auditApi.sample(review.from, review.to, Number(review.size) || 25)),
              );
            }}
          >
            {(['from', 'to'] as const).map((k) => (
              <div key={k} className="flex flex-col gap-1">
                <label htmlFor={`${id}-review-${k}`} className={labelClass}>
                  {t(`filters.${k}`)}
                </label>
                <input
                  id={`${id}-review-${k}`}
                  type="date"
                  required
                  className={fieldClass}
                  value={review[k]}
                  onChange={(e) => setReview((r) => ({ ...r, [k]: e.target.value }))}
                />
              </div>
            ))}
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-review-size`} className={labelClass}>
                {t('review.size')}
              </label>
              <input
                id={`${id}-review-size`}
                type="number"
                min={1}
                max={200}
                className={fieldClass}
                value={review.size}
                onChange={(e) => setReview((r) => ({ ...r, size: e.target.value }))}
              />
            </div>
            <Button type="submit" data-testid="review-sample">
              {t('review.draw')}
            </Button>
          </form>
          {sample ? (
            <div className="mt-3 flex flex-col gap-2" data-testid="review-result">
              <p className="text-sm">
                {t('review.summary', { population: sample.population, seed: sample.seed })}
              </p>
              <ul className="flex flex-wrap gap-3 text-sm">
                {sample.targeted.map((x) => (
                  <li key={x.action}>
                    {t('review.targeted', { action: tActions(x.action), count: x.count })}
                  </li>
                ))}
              </ul>
              <AuditEventsTable events={sample.sample} caption={t('review.caption')} />
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
