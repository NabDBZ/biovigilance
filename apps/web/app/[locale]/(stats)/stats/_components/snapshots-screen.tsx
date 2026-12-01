'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  Badge,
  type BadgeTone,
  Button,
  EmptyState,
  PageHeader,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import {
  apiBaseUrl,
  m8Api,
  type M8ExecReportData,
  type M8ExportData,
  type M8SnapshotData,
} from '../_lib/api-client';
import { seriesLabel } from '../_lib/chart-data';
import { AsyncBoundary, useApi, useSeriesTranslator } from './common';

const STATUS_TONE: Record<string, BadgeTone> = {
  draft: 'neutral',
  frozen: 'info',
  in_review: 'warning',
  signed: 'success',
  distributed: 'success',
  superseded: 'neutral',
};

/** « du → au » d'un instantané. */
function rangeText(s: { periodFrom: string; periodTo: string }): string {
  return `${s.periodFrom} → ${s.periodTo}`;
}

/** Définition utilisée : code, version, empreinte tronquée. */
function manifestText(m: { code: string; version: number; hashSha256: string }): string {
  return `${m.code} v${m.version} ${m.hashSha256.slice(0, 12)}`;
}

function useDate() {
  const locale = useLocale();
  return (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'America/Toronto',
    }).format(new Date(iso));
}

/** Détail d'un instantané : état, empreinte, signature, définitions, valeurs figées et export. */
function SnapshotDetail({ id }: { id: string }) {
  const t = useTranslations('m8');
  const date = useDate();
  const tr = useSeriesTranslator();
  const state = useApi(() => m8Api.snapshot(id), [id]);
  const [format, setFormat] = useState<'csv' | 'xlsx' | 'pdfa'>('csv');
  const [audience, setAudience] = useState<'internal' | 'external'>('internal');
  const [exported, setExported] = useState<M8ExportData>();
  const [failed, setFailed] = useState(false);
  const locale = useLocale() as 'fr' | 'en';
  const field =
    'mt-1 block w-full min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground hover:border-primary focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';

  const runExport = async (s: M8SnapshotData) => {
    setFailed(false);
    try {
      setExported(
        await m8Api.createExport({
          metrics: s.metrics,
          filters: { from: s.periodFrom, to: s.periodTo, granularity: 'month', asOf: s.asOf },
          format,
          audience,
          locale,
        }),
      );
    } catch {
      setFailed(true);
    }
  };

  return (
    <AsyncBoundary state={state}>
      {(s) => (
        <section
          aria-labelledby="snapshot-detail-title"
          className="space-y-4 rounded-md border border-border bg-surface p-4"
          data-testid="snapshot-detail"
        >
          <h2
            id="snapshot-detail-title"
            className="font-display text-xl font-semibold text-primary-strong"
          >
            {s.number} — {s.title}
          </h2>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">{t('snapshots.status')}</dt>
              <dd>
                <Badge tone={STATUS_TONE[s.status] ?? 'neutral'}>
                  {t(`snapshots.statuses.${s.status}`)}
                </Badge>
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t('snapshots.period')}</dt>
              <dd>{rangeText(s)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t('snapshots.asOf')}</dt>
              <dd>{date(s.asOf)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t('snapshots.threshold')}</dt>
              <dd>{s.smallCellThreshold}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">{t('snapshots.hash')}</dt>
              <dd className="break-all font-mono text-xs" data-testid="snapshot-hash">
                {s.hashSha256 ?? t('ui.unavailable')}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t('snapshots.signature')}</dt>
              <dd>{s.signatureId ? t('snapshots.signed') : t('snapshots.notSigned')}</dd>
            </div>
          </dl>

          {s.definitionsManifest ? (
            <details>
              <summary className="cursor-pointer text-sm font-medium text-primary">
                {t('snapshots.definitionsManifest')}
              </summary>
              <ul className="mt-1 space-y-0.5 text-sm">
                {s.definitionsManifest.map((m) => (
                  <li key={m.code} className="font-mono text-xs">
                    {manifestText(m)}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          {s.payload ? (
            <details>
              <summary className="cursor-pointer text-sm font-medium text-primary">
                {t('snapshots.frozenValues')}
              </summary>
              <Table>
                <TableCaption>{t('snapshots.frozenValues')}</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('definitions.code')}</TableHead>
                    <TableHead>{t('series.source')}</TableHead>
                    <TableHead>{t('chart.category')}</TableHead>
                    <TableHead>{t('series.value')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {s.payload.flatMap((m) =>
                    m.series.flatMap((ser) =>
                      ser.points.map((p) => (
                        <TableRow key={`${m.definition.code}-${ser.key}-${p.bucket}`}>
                          <TableCell>{m.definition.code}</TableCell>
                          <TableCell>{seriesLabel(ser.key, tr)}</TableCell>
                          <TableCell>{p.bucket}</TableCell>
                          <TableCell className="tabular-nums">
                            {p.suppressed ? (p.display ?? '< N') : (p.value ?? t('ui.unavailable'))}
                          </TableCell>
                        </TableRow>
                      )),
                    ),
                  )}
                </TableBody>
              </Table>
            </details>
          ) : null}

          <form
            aria-label={t('snapshots.export')}
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void runExport(s);
            }}
          >
            <label className="text-sm">
              {t('snapshots.exportFormat')}
              <select
                className={field}
                value={format}
                onChange={(e) => setFormat(e.target.value as typeof format)}
              >
                {(['csv', 'xlsx', 'pdfa'] as const).map((f) => (
                  <option key={f} value={f}>
                    {t(`snapshots.formats.${f}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              {t('snapshots.exportAudience')}
              <select
                className={field}
                value={audience}
                onChange={(e) => setAudience(e.target.value as typeof audience)}
              >
                {(['internal', 'external'] as const).map((a) => (
                  <option key={a} value={a}>
                    {t(`snapshots.audiences.${a}`)}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit">{t('snapshots.export')}</Button>
          </form>
          {exported ? (
            <p role="status" data-testid="export-result" className="text-sm">
              <a
                className="text-primary underline"
                href={`${apiBaseUrl()}${exported.fileUrl}`}
                download
              >
                {t('snapshots.exportDone', {
                  name: exported.fileName,
                  sha: exported.sha256.slice(0, 12),
                })}
              </a>
              {exported.smallCellApplied ? ` ${t('snapshots.exportMasked')}` : ''}
            </p>
          ) : null}
          {failed ? (
            <p role="alert" className="text-sm text-danger">
              {t('ui.error')}
            </p>
          ) : null}
        </section>
      )}
    </AsyncBoundary>
  );
}

/** Rapports mensuels à la direction. */
function ExecReports({ reports }: { reports: M8ExecReportData[] }) {
  const t = useTranslations('m8');
  const date = useDate();
  if (reports.length === 0) return <EmptyState size="compact" title={t('snapshots.reportEmpty')} />;
  return (
    <Table>
      <TableCaption>{t('snapshots.reportCaption')}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t('snapshots.reportMonth')}</TableHead>
          <TableHead>{t('snapshots.status')}</TableHead>
          <TableHead>{t('snapshots.reportSnapshot')}</TableHead>
          <TableHead>{t('snapshots.reportSignatures')}</TableHead>
          <TableHead>{t('snapshots.reportDistributed')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {reports.map((r) => (
          <TableRow key={r.id}>
            <TableCell>{r.periodMonth}</TableCell>
            <TableCell>
              <Badge tone={STATUS_TONE[r.status] ?? 'neutral'}>
                {t(`snapshots.statuses.${r.status}`)}
              </Badge>
            </TableCell>
            <TableCell className="font-mono text-xs">{r.snapshotNumber}</TableCell>
            <TableCell>
              {r.signatures.length > 0
                ? r.signatures.map((s) => t(`snapshots.meanings.${s.meaning}`)).join(', ')
                : t('ui.unavailable')}
            </TableCell>
            <TableCell>{r.distributedAt ? date(r.distributedAt) : t('ui.unavailable')}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Écran E4 : instantanés (liste, état, signature, export) et rapport mensuel du mois. */
export function SnapshotsScreen() {
  const t = useTranslations('m8');
  const date = useDate();
  const list = useApi(() => m8Api.snapshots(), []);
  const reports = useApi(() => m8Api.execReports(), []);
  const [selected, setSelected] = useState<string>();

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('snapshots.title')}
        description={
          <span className="flex flex-col gap-2">
            <span>{t('snapshots.intro')}</span>
            <span className="text-sm">
              <Badge tone="info" icon>
                {t('ui.readOnly')}
              </Badge>
            </span>
          </span>
        }
      />

      <section aria-labelledby="snapshots-list-title" className="space-y-2">
        <h2
          id="snapshots-list-title"
          className="font-display text-xl font-semibold text-primary-strong"
        >
          {t('snapshots.listCaption')}
        </h2>
        <AsyncBoundary state={list}>
          {(data) =>
            data.items.length === 0 ? (
              <EmptyState size="compact" title={t('snapshots.empty')} />
            ) : (
              <Table>
                <TableCaption>{t('snapshots.listCaption')}</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('snapshots.number')}</TableHead>
                    <TableHead>{t('snapshots.name')}</TableHead>
                    <TableHead>{t('snapshots.kind')}</TableHead>
                    <TableHead>{t('snapshots.audience')}</TableHead>
                    <TableHead>{t('snapshots.status')}</TableHead>
                    <TableHead>{t('snapshots.period')}</TableHead>
                    <TableHead>{t('snapshots.asOf')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell>
                        <button
                          type="button"
                          className="font-mono text-xs text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                          aria-pressed={selected === s.id}
                          onClick={() => setSelected(s.id)}
                        >
                          {s.number}
                        </button>
                      </TableCell>
                      <TableCell>{s.title}</TableCell>
                      <TableCell>{t(`snapshots.kinds.${s.kind}`)}</TableCell>
                      <TableCell>{t(`snapshots.audiences.${s.audience}`)}</TableCell>
                      <TableCell>
                        <Badge tone={STATUS_TONE[s.status] ?? 'neutral'}>
                          {t(`snapshots.statuses.${s.status}`)}
                        </Badge>
                      </TableCell>
                      <TableCell>{rangeText(s)}</TableCell>
                      <TableCell>{date(s.asOf)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          }
        </AsyncBoundary>
      </section>

      {selected ? <SnapshotDetail id={selected} /> : null}

      <section aria-labelledby="reports-title" className="space-y-2">
        <h2 id="reports-title" className="font-display text-xl font-semibold text-primary-strong">
          {t('snapshots.reportTitle')}
        </h2>
        <AsyncBoundary state={reports}>
          {(data) => <ExecReports reports={data.items} />}
        </AsyncBoundary>
        <p className="text-sm text-muted-foreground">{t('snapshots.reportM5')}</p>
      </section>
    </div>
  );
}
