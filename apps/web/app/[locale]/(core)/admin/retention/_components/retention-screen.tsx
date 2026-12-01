'use client';

import { m0Api, pageSchema } from '@biovigil/contracts';
import {
  Badge,
  Button,
  buttonClasses,
  EmptyState,
  ICON_PROPS,
  PageHeader,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { Download } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { z } from 'zod';
import { useSession } from '../../../_shell/session';
import {
  ErrorAlert,
  Loading,
  SuccessNotice,
  useApi,
  useDateTime,
} from '../../../documents/_components/common';
import { fieldClass, labelClass } from '../../../documents/_components/form';
import { apiBaseUrl, parseInput, request } from '../../../documents/_lib/api-client';

const eligibleSchema = z.array(
  z.object({
    id: z.string(),
    number: z.string(),
    title: z.string(),
    retentionClass: z.string(),
    retentionUntil: z.string().nullable(),
  }),
);
const classSchema = z.array(
  z
    .object({
      code: z.string(),
      version: z.number(),
      titleFr: z.string(),
      titleEn: z.string(),
      legalBasis: z.string(),
      durationYears: z.number().nullable(),
      endAction: z.string(),
      approvedAt: z.string().nullable(),
    })
    .passthrough(),
);

export const retentionApi = {
  eligible: async () => request('GET', '/retention/eligible', { schema: eligibleSchema }),
  classes: async () => request('GET', '/retention-classes', { schema: classSchema }),
  holds: async () => request('GET', '/legal-holds', { schema: z.array(m0Api.legalHoldViewSchema) }),
  disposals: async () =>
    request('GET', '/disposals', {
      query: { limit: 100 },
      schema: pageSchema(m0Api.disposalViewSchema),
    }),
  placeHold: async (documentIds: string[], reason: string) =>
    request('POST', '/legal-holds', {
      body: parseInput(m0Api.legalHoldBodySchema, { scope: { documentIds }, reason }),
      schema: m0Api.legalHoldViewSchema,
    }),
  releaseHold: async (id: string, reason: string) =>
    request('POST', `/legal-holds/${encodeURIComponent(id)}/release`, {
      body: parseInput(m0Api.reasonBodySchema, { reason }),
      schema: m0Api.legalHoldViewSchema,
    }),
  requestDisposal: async (documentIds: string[], justification: string) =>
    request('POST', '/disposals', {
      body: parseInput(m0Api.disposalBodySchema, { documentIds, justification }),
      schema: m0Api.disposalViewSchema,
    }),
};

/** Écran E17 « Conservation et destruction » (`/admin/retention`). */
export function RetentionScreen() {
  const t = useTranslations('core.retention');
  const locale = useLocale();
  const id = useId();
  const format = useDateTime();
  const { state } = useSession();
  const perms = state.status === 'ready' ? state.permissions : new Set<string>();
  const canRequest = perms.has('core.disposal.request');
  const canHold = perms.has('core.legal_hold.manage');
  const classes = useApi(() => retentionApi.classes(), []);
  const eligible = useApi(
    () => (canRequest ? retentionApi.eligible() : Promise.resolve(undefined)),
    [canRequest],
  );
  const disposals = useApi(
    () => (canRequest ? retentionApi.disposals() : Promise.resolve(undefined)),
    [canRequest],
  );
  const holds = useApi(
    () => (canHold ? retentionApi.holds() : Promise.resolve(undefined)),
    [canHold],
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<unknown>();
  const run = async (fn: () => Promise<void>) => {
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(e);
    }
  };
  const toggle = (docId: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(docId)) n.delete(docId);
      else n.add(docId);
      return n;
    });

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader title={t('title')} description={t('intro')} />
      <SuccessNotice>{notice}</SuccessNotice>
      {error ? <ErrorAlert error={error} /> : null}

      <section aria-labelledby={`${id}-classes`} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2
            id={`${id}-classes`}
            className="font-display text-xl font-semibold text-primary-strong"
          >
            {t('classes.title')}
          </h2>
          <a
            className={buttonClasses('secondary', 'sm')}
            href={`${apiBaseUrl()}/api/v1/m0/retention-classes?format=csv`}
            data-testid="retention-csv"
          >
            <Download {...ICON_PROPS} />
            {t('classes.export')}
          </a>
        </div>
        {classes.loading && !classes.data ? <Loading /> : null}
        {classes.error ? <ErrorAlert error={classes.error} /> : null}
        {classes.data ? (
          <Table data-testid="retention-classes">
            <TableCaption>{t('classes.caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('classes.code')}</TableHead>
                <TableHead scope="col">{t('classes.label')}</TableHead>
                <TableHead scope="col">{t('classes.duration')}</TableHead>
                <TableHead scope="col">{t('classes.basis')}</TableHead>
                <TableHead scope="col">{t('classes.version')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {classes.data.map((c) => (
                <TableRow key={c.code}>
                  <TableCell className="font-mono text-sm">{c.code}</TableCell>
                  <TableCell className="font-semibold">
                    {locale === 'en' ? c.titleEn : c.titleFr}
                  </TableCell>
                  <TableCell>
                    {c.durationYears === null
                      ? t('classes.permanent')
                      : t('classes.years', { count: c.durationYears })}
                  </TableCell>
                  <TableCell>{c.legalBasis}</TableCell>
                  <TableCell>
                    <Badge tone={c.approvedAt ? 'success' : 'warning'} icon>
                      {t('classes.versionLine', {
                        version: c.version,
                        approved: c.approvedAt ? format(c.approvedAt) : t('classes.notApproved'),
                      })}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </section>

      {canRequest ? (
        <section aria-labelledby={`${id}-eligible`} className="flex flex-col gap-2">
          <h2
            id={`${id}-eligible`}
            className="font-display text-xl font-semibold text-primary-strong"
          >
            {t('eligible.title')}
          </h2>
          {eligible.data && eligible.data.length === 0 ? (
            <EmptyState size="compact" title={t('eligible.empty')} />
          ) : null}
          <ul className="flex flex-col gap-1 text-sm" data-testid="eligible-documents">
            {(eligible.data ?? []).map((d) => (
              <li key={d.id}>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={selected.has(d.id)}
                    onChange={() => toggle(d.id)}
                  />
                  {t('eligible.line', {
                    number: d.number,
                    title: d.title,
                    until: d.retentionUntil ? format(d.retentionUntil) : '—',
                  })}
                </label>
              </li>
            ))}
          </ul>
          <div className="flex max-w-xl flex-col gap-1">
            <label htmlFor={`${id}-reason`} className={labelClass}>
              {t('reason')}
            </label>
            <input
              id={`${id}-reason`}
              className={fieldClass}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={selected.size === 0 || reason.trim().length < 3}
              data-testid="request-disposal"
              onClick={() =>
                void run(async () => {
                  const d = await retentionApi.requestDisposal([...selected], reason);
                  setNotice(t('requested', { number: d.number }));
                  setSelected(new Set());
                  eligible.reload();
                  disposals.reload();
                })
              }
            >
              {t('requestDisposal')}
            </Button>
            {canHold ? (
              <Button
                variant="secondary"
                disabled={selected.size === 0 || reason.trim().length < 3}
                data-testid="place-hold"
                onClick={() =>
                  void run(async () => {
                    await retentionApi.placeHold([...selected], reason);
                    setNotice(t('holdPlaced'));
                    setSelected(new Set());
                    eligible.reload();
                    holds.reload();
                  })
                }
              >
                {t('placeHold')}
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}

      {canHold && holds.data ? (
        <section aria-labelledby={`${id}-holds`} className="flex flex-col gap-2">
          <h2 id={`${id}-holds`} className="font-display text-xl font-semibold text-primary-strong">
            {t('holds.title')}
          </h2>
          {holds.data.length === 0 ? <EmptyState size="compact" title={t('holds.empty')} /> : null}
          <ul className="flex flex-col gap-2 text-sm" data-testid="legal-holds">
            {holds.data.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-2">
                <span>
                  {t('holds.line', {
                    reason: h.reason,
                    at: format(h.placedAt),
                    count: h.scope.documentIds?.length ?? 0,
                  })}
                </span>
                {h.releasedAt ? (
                  <span className="text-muted-foreground">
                    {t('holds.released', { at: format(h.releasedAt) })}
                  </span>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={reason.trim().length < 3}
                    onClick={() =>
                      void run(async () => {
                        await retentionApi.releaseHold(h.id, reason);
                        setNotice(t('holdReleased'));
                        holds.reload();
                        eligible.reload();
                      })
                    }
                  >
                    {t('releaseHold')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {canRequest && disposals.data ? (
        <section aria-labelledby={`${id}-disposals`} className="flex flex-col gap-2">
          <h2
            id={`${id}-disposals`}
            className="font-display text-xl font-semibold text-primary-strong"
          >
            {t('disposals.title')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('disposals.signatureNote')}</p>
          {disposals.data.items.length === 0 ? (
            <EmptyState size="compact" title={t('disposals.empty')} />
          ) : null}
          <ul className="flex flex-col gap-1 text-sm" data-testid="disposals">
            {disposals.data.items.map((d) => (
              <li key={d.id}>
                {t('disposals.line', {
                  number: d.number,
                  status: t(`disposals.statuses.${d.status}`),
                  count: d.documentIds.length,
                })}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
