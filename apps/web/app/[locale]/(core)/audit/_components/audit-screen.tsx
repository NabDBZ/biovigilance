'use client';

import { MODULE_CODES } from '@biovigil/contracts';
import {
  Badge,
  Button,
  Callout,
  cn,
  EmptyState,
  ICON_PROPS,
  PageHeader,
  Section,
  TONE_SOFT,
} from '@biovigil/ui';
import { CircleCheck, Download, Link2, OctagonAlert, ShieldCheck, Shuffle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { useSession } from '../../_shell/session';
import { ErrorAlert, Loading, SuccessNotice, useApi } from '../../documents/_components/common';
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
      <PageHeader title={t('title')} description={t('intro')} />
      <SuccessNotice>{notice}</SuccessNotice>
      {error ? <ErrorAlert error={error} /> : null}
      {!canRead ? <Callout tone="info">{t('noAccess')}</Callout> : null}
      {perms.has('core.audit.verify_chain') ? (
        <Section
          id={`${id}-chain`}
          title={t('chain.title')}
          description={t('chain.intro')}
          icon={<Link2 {...ICON_PROPS} />}
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              data-testid="verify-chain"
              onClick={() => void run(async () => setChain(await auditApi.verifyChain()))}
            >
              <ShieldCheck {...ICON_PROPS} />
              {t('chain.verify')}
            </Button>
            {chain ? (
              <p
                className={cn(
                  'inline-flex items-center gap-2 rounded-md border px-3 py-2 font-semibold',
                  chain.ok ? TONE_SOFT.success : TONE_SOFT.danger,
                )}
                data-testid="chain-result"
              >
                {chain.ok ? (
                  <CircleCheck {...ICON_PROPS} className="size-5 shrink-0" />
                ) : (
                  <OctagonAlert {...ICON_PROPS} className="size-5 shrink-0" />
                )}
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
        </Section>
      ) : null}
      {canRead ? (
        <section aria-labelledby={`${id}-search`} className="flex flex-col gap-3">
          <h2
            id={`${id}-search`}
            className="font-display text-xl font-semibold text-primary-strong"
          >
            {t('search.title')}
          </h2>
          <div className="rounded-lg border border-border bg-sunken/60 p-4 sm:p-5">
            <AuditFiltersForm
              value={filters}
              onSubmit={(f) => {
                setMore([]);
                setCursor(null);
                setFilters(f);
              }}
            />
          </div>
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
                  <Download {...ICON_PROPS} />
                  {t('export.button', { format: format.toUpperCase() })}
                </Button>
              ))}
            </div>
          ) : null}
          {events.loading && !events.data ? <Loading /> : null}
          {events.error ? <ErrorAlert error={events.error} /> : null}
          {events.data && items.length === 0 ? (
            <EmptyState
              illustration="search"
              title={t('timeline.empty')}
              description={t('search.emptyHint')}
            />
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
        <Section
          id={`${id}-review`}
          title={t('review.title')}
          description={t('review.intro')}
          icon={<Shuffle {...ICON_PROPS} />}
        >
          <form
            className="flex flex-wrap items-end gap-3"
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
                    <Badge tone="warning">
                      {t('review.targeted', { action: tActions(x.action), count: x.count })}
                    </Badge>
                  </li>
                ))}
              </ul>
              <AuditEventsTable events={sample.sample} caption={t('review.caption')} />
            </div>
          ) : null}
        </Section>
      ) : null}
    </div>
  );
}
