'use client';

import type { UUID } from '@biovigil/contracts';
import { AI_REVIEW_PERMISSION, type AiReviewSectionView } from '@biovigil/contracts/ai';
import type { CitationAttrs, EditorContentJson } from '@biovigil/documents/editor';
import { DocumentEditor, type EditorLabels } from '@biovigil/documents/editor/react';
import {
  Badge,
  Button,
  buttonClasses,
  EmptyState,
  ICON_PROPS,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { Globe, PackageSearch } from 'lucide-react';
import { useLocale, useMessages, useTranslations } from 'next-intl';
import { useRef, useState, type FormEvent } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { useSession } from '../../../(core)/_shell/session';
import { documentsApi } from '../../../(core)/documents/_lib/api-client';
import { m2AiApi, m2Api, type M2Dossier, type M2InspectionPackage } from '../_lib/api-client';
import { AiReviewPanel } from './ai-review/ai-review-panel';
import { useCitationOpener } from './ai-sources';
import {
  CountdownLabel,
  ErrorAlert,
  Loading,
  PageHeader,
  Section,
  useApi,
  useFormatDateTime,
} from './common';

const HOURLY_RULES = new Set([
  'M2_HC_FOREIGN_ACTION_72H',
  'M2_HC_SIG_CHANGE_NOTIFY',
  'M2_HC_HPRC_URGENT_48H',
  'M2_FOREIGN_WATCH_CYCLE',
]);

/** Date civile d'il y a `n` jours (AAAA-MM-JJ). */
const dayOffset = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** Tableau des dossiers : état, échéance (compte à rebours), responsable, prochaine action. */
function DossierTable({ items }: { items: M2Dossier[] }) {
  const t = useTranslations('m2');
  return (
    <Table data-testid="dossiers">
      <TableCaption className="sr-only">{t('table.caption')}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t('table.dossier')}</TableHead>
          <TableHead>{t('table.status')}</TableHead>
          <TableHead>{t('table.deadline')}</TableHead>
          <TableHead>{t('table.owner')}</TableHead>
          <TableHead>{t('table.nextAction')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.length === 0 ? (
          <TableRow>
            <TableCell colSpan={5}>
              <EmptyState size="compact" title={t('table.empty')} />
            </TableCell>
          </TableRow>
        ) : (
          items.map((i) => (
            <TableRow key={i.id} className="align-top">
              <TableHead
                scope="row"
                className="h-auto py-3 font-normal whitespace-normal text-foreground"
              >
                <span className="block text-sm text-muted-foreground">
                  {t(`kinds.${i.kind}` as 'kinds.report')}
                </span>
                {i.kind === 'report' ? (
                  <Link
                    href={`/m2/reports/${i.id}`}
                    className="font-mono font-semibold text-primary-strong underline"
                  >
                    {i.number}
                  </Link>
                ) : (
                  <span className="font-mono font-semibold">{i.number}</span>
                )}
                <span className="block">{i.title}</span>
              </TableHead>
              <TableCell>
                <Badge tone="neutral" icon>
                  {t(`statuses.${i.status}` as 'statuses.draft')}
                </Badge>
              </TableCell>
              <TableCell>
                {i.dueAt && i.rule ? (
                  <span className="flex flex-col gap-1">
                    <span className="text-sm font-semibold">
                      {t(`rules.${i.rule}` as 'rules.M2_HC_ASR_DLP')}
                    </span>
                    <CountdownLabel dueAt={i.dueAt} hourly={i.hourly} />
                  </span>
                ) : (
                  '—'
                )}
              </TableCell>
              <TableCell>{t(`roles.${i.ownerRole}` as 'roles.pv_head')}</TableCell>
              <TableCell className="font-semibold">
                {t(`nextActions.${i.nextAction}` as 'nextActions.review')}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

/** Écran 1 : tableau de bord de M2 (`/m2`). */
export function DashboardScreen() {
  const t = useTranslations('m2');
  const dash = useApi(() => m2Api.dashboard(), []);
  const kpis = useApi(() => m2Api.kpis(dayOffset(-365), dayOffset(0)), []);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('screens.dashboard.title')} intro={t('screens.dashboard.intro')} />
      <nav aria-label={t('screens.dashboard.title')} className="flex flex-wrap gap-3">
        <Link href="/m2/inspection" className={buttonClasses('secondary')}>
          <PackageSearch {...ICON_PROPS} />
          {t('screens.dashboard.inspection')}
        </Link>
        <Link href="/m2/foreign-watch" className={buttonClasses('secondary')}>
          <Globe {...ICON_PROPS} />
          {t('screens.dashboard.foreignWatch')}
        </Link>
      </nav>
      {dash.loading ? <Loading /> : null}
      {dash.error ? <ErrorAlert error={dash.error} /> : null}
      {dash.data ? (
        <>
          <Section title={t('screens.dashboard.counters')}>
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="counters">
              {Object.entries(dash.data.counters).map(([k, v]) => (
                <li
                  key={k}
                  className="flex flex-col gap-1 rounded-lg border border-border bg-surface p-4 shadow-card"
                >
                  <span className="text-sm font-semibold text-muted-foreground">
                    {t(`counters.${k}` as 'counters.reportsOpen')}
                  </span>
                  <span
                    className={
                      Number(v) > 0 && k.toLowerCase().includes('overdue')
                        ? 'font-display text-3xl font-semibold text-danger tabular-nums'
                        : 'font-display text-3xl font-semibold text-primary-strong tabular-nums'
                    }
                  >
                    {v}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
          <Section title={t('screens.dashboard.dossiers')}>
            <p className="text-sm text-muted-foreground">{t('common.timezone')}</p>
            <DossierTable items={dash.data.dossiers} />
          </Section>
        </>
      ) : null}
      {kpis.data ? (
        <Section title={t('kpis.title')}>
          <ul className="grid gap-2 md:grid-cols-2" data-testid="kpis">
            {kpis.data.kpis.map((k) => (
              <li
                key={k.code}
                className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface px-4 py-3"
              >
                <span>{t(`kpis.${k.code}` as 'kpis.schedule_gaps')}</span>
                <span className="font-semibold whitespace-nowrap text-primary-strong tabular-nums">
                  {k.rate !== null
                    ? `${Math.round(k.rate * 100)} %`
                    : t('kpis.value', { numerator: k.numerator, denominator: k.denominator })}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}

/** Rédaction du rapport : aperçu dans l'éditeur TipTap de M0 et lien vers l'édition. */
function ReportDocument({
  documentId,
  onOpenCitation,
}: {
  documentId: string;
  /** Ouvre la visionneuse de sources (lot L6) depuis un appel de citation du brouillon. */
  onOpenCitation: (citation: CitationAttrs) => void;
}) {
  const t = useTranslations('m2.screens.report');
  const locale = useLocale() === 'en' ? 'en' : 'fr';
  const tEditor = useTranslations('core.editor');
  const tDocs = useTranslations('core.documents');
  const messages = useMessages() as unknown as { core: Record<string, Record<string, unknown>> };
  const doc = useApi(async () => {
    const d = await documentsApi.getDocument(documentId);
    return { doc: d, content: await documentsApi.getVersionContent(d.currentVersion.id) };
  }, [documentId]);
  if (doc.loading) return <Loading />;
  if (doc.error || !doc.data) return <ErrorAlert error={doc.error} />;
  const version = doc.data.doc.currentVersion;
  const core = messages.core;
  const labels = {
    content: core['editor']?.['content'],
    readOnly: tEditor('readOnly', {
      version: version.version,
      status: tDocs(`versionStatus.${version.status}` as 'versionStatus.draft'),
    }),
    toolbar: core['editor']?.['toolbar'],
    mergeField: core['editor']?.['mergeField'],
    namespaces: core['mergeFields']?.['namespaces'],
  } as unknown as EditorLabels;
  return (
    <div className="flex flex-col gap-2">
      <Link href={`/documents/${documentId}/edit`} className="text-sm underline">
        {t('openEditor')}
      </Link>
      <DocumentEditor
        content={doc.data.content.tiptapJson as EditorContentJson}
        status={version.status}
        fields={[]}
        values={{}}
        labels={labels}
        citation={{ onOpen: onOpenCitation, locale }}
      />
    </div>
  );
}

const NO_PERMISSIONS: ReadonlySet<string> = new Set();

/** Écran 4 : espace de travail d'un rapport (`/m2/reports/[id]`). */
export function ReportWorkspace({ id }: { id: string }) {
  const t = useTranslations('m2');
  const report = useApi(() => m2Api.report(id), [id]);
  const { state } = useSession();
  const permissions = state.status === 'ready' ? state.permissions : NO_PERMISSIONS;
  const meId = state.status === 'ready' ? state.me.id : undefined;
  // Visionneuse de sources (lot L6) : une seule, partagée par l'éditeur et le panneau Sources.
  // Chaque citation affichée est journalisée (« citation ouverte par le relecteur », IA-01 §7).
  const openedFrom = useRef<AiReviewSectionView['sectionId'] | null>(null);
  const [openedTick, setOpenedTick] = useState(0);
  const [docTick, setDocTick] = useState(0);
  const sources = useCitationOpener({
    onViewed: (c) => {
      if (!permissions.has(AI_REVIEW_PERMISSION)) return;
      const sectionId = openedFrom.current;
      m2AiApi
        .citationOpened(id, {
          passageId: c.passageId as UUID | null,
          sourceDocumentId: c.sourceDocumentId as UUID | null,
          sourceType: c.sourceType,
          sha256: c.sha256,
          ...(sectionId ? { sectionId } : {}),
        })
        .then(
          () => setOpenedTick((n) => n + 1),
          () => undefined,
        );
    },
  });
  const openFromEditor = (c: CitationAttrs) => {
    openedFrom.current = null;
    sources.onOpen(c);
  };
  if (report.loading) return <Loading />;
  if (report.error || !report.data) return <ErrorAlert error={report.error} />;
  const r = report.data;
  const open = r.deadlines.filter((d) => d.status === 'open');
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <Link href="/m2" className="text-sm underline">
        {t('common.back')}
      </Link>
      <PageHeader
        title={t('screens.report.title', { number: r.number })}
        intro={t('screens.report.period', { from: r.periodStart, to: r.periodEnd })}
      />
      <dl className="grid grid-cols-2 gap-2 text-sm md:grid-cols-3">
        <div>
          <dt className="text-xs text-muted-foreground">{t('table.status')}</dt>
          <dd data-testid="report-status">{t(`statuses.${r.status}` as 'statuses.draft')}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{t('screens.report.conclusion')}</dt>
          <dd>
            {t(
              `screens.report.sigChange.${r.sigChangeConclusion}` as 'screens.report.sigChange.none',
            )}
          </dd>
        </div>
      </dl>
      <p className="text-sm">{t('screens.report.submitNote')}</p>
      <Section title={t('screens.report.deadlines')}>
        <ul className="flex flex-col gap-2" data-testid="report-deadlines">
          {open.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-4">
              <span>{t(`rules.${d.rule}` as 'rules.M2_HC_ASR_DLP')}</span>
              <CountdownLabel dueAt={d.dueAt} hourly={HOURLY_RULES.has(d.rule)} />
            </li>
          ))}
        </ul>
      </Section>
      <AiReviewPanel
        report={r}
        permissions={permissions}
        meId={meId}
        refreshKey={openedTick}
        onDocumentChanged={() => setDocTick((n) => n + 1)}
        onOpenCitation={(c, sectionId) => {
          openedFrom.current = sectionId;
          sources.onOpen(c);
        }}
      />
      <Section title={t('screens.report.document')}>
        {r.documentId ? (
          <ReportDocument key={docTick} documentId={r.documentId} onOpenCitation={openFromEditor} />
        ) : (
          <p className="text-sm">{t('screens.report.noDocument')}</p>
        )}
      </Section>
      {sources.viewer}
    </div>
  );
}

/** Écran 15 : paquet d'inspection (`/m2/inspection`). */
export function InspectionScreen() {
  const t = useTranslations('m2');
  const fmt = useFormatDateTime();
  const [from, setFrom] = useState(dayOffset(-365));
  const [to, setTo] = useState(dayOffset(0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [pkg, setPkg] = useState<M2InspectionPackage>();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const { jobId } = await m2Api.generateInspection({ from, to });
      setPkg(await m2Api.inspection(jobId));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <Link href="/m2" className="text-sm underline">
        {t('common.back')}
      </Link>
      <PageHeader title={t('screens.inspection.title')} intro={t('screens.inspection.intro')} />
      <form onSubmit={(e) => void submit(e)} className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col text-sm">
          {t('screens.inspection.from')}
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground hover:border-primary focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            required
          />
        </label>
        <label className="flex flex-col text-sm">
          {t('screens.inspection.to')}
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground hover:border-primary focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            required
          />
        </label>
        <Button type="submit" disabled={busy}>
          {busy ? t('screens.inspection.generating') : t('screens.inspection.generate')}
        </Button>
      </form>
      {error ? <ErrorAlert error={error} /> : null}
      {pkg ? (
        <Section title={t('screens.inspection.result')}>
          <p role="status" data-testid="package-status">
            {t(`screens.inspection.status.${pkg.status}`)}
          </p>
          <table className="w-full text-left text-sm" data-testid="package-items">
            <caption className="sr-only">{t('screens.inspection.items')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('screens.inspection.kind')}</th>
                <th scope="col">{t('screens.inspection.number')}</th>
                <th scope="col">{t('screens.inspection.itemStatus')}</th>
                <th scope="col">{t('screens.inspection.at')}</th>
              </tr>
            </thead>
            <tbody>
              {pkg.items.map((i) => (
                <tr key={`${i.kind}-${i.number}`} className="border-t border-border">
                  <td>{t(`inspectionKinds.${i.kind}` as 'inspectionKinds.signal')}</td>
                  <td>{i.number}</td>
                  <td>{t(`statuses.${i.status}` as 'statuses.draft')}</td>
                  <td>{fmt(i.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      ) : null}
    </div>
  );
}

/** Écran 10 : veille des autorités étrangères (`/m2/foreign-watch`). */
export function ForeignWatchScreen() {
  const t = useTranslations('m2');
  const fmt = useFormatDateTime();
  const list = useApi(() => m2Api.authorities(), []);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <Link href="/m2" className="text-sm underline">
        {t('common.back')}
      </Link>
      <PageHeader title={t('screens.foreignWatch.title')} intro={t('screens.foreignWatch.intro')} />
      {list.loading ? <Loading /> : null}
      {list.error ? <ErrorAlert error={list.error} /> : null}
      {list.data ? (
        <table className="w-full text-left text-sm" data-testid="authorities">
          <caption className="sr-only">{t('screens.foreignWatch.title')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('screens.foreignWatch.authority')}</th>
              <th scope="col">{t('screens.foreignWatch.method')}</th>
              <th scope="col">{t('screens.foreignWatch.lastRun')}</th>
              <th scope="col">{t('screens.foreignWatch.next')}</th>
              <th scope="col">{t('screens.foreignWatch.state')}</th>
            </tr>
          </thead>
          <tbody>
            {list.data.items.map((a) => (
              <tr key={a.id} className="border-t border-border align-top">
                <th scope="row" className="py-2 font-normal">
                  <span className="font-semibold">{a.code}</span>
                  <span className="block text-xs">{a.name}</span>
                </th>
                <td className="py-2">{t(`methods.${a.method}`)}</td>
                <td className="py-2">
                  {a.lastRunAt
                    ? `${fmt(a.lastRunAt)} — ${t(`statuses.${a.lastRunStatus ?? 'ok'}` as 'statuses.ok')}`
                    : t('screens.foreignWatch.never')}
                </td>
                <td className="py-2">
                  {a.nextDueAt ? <CountdownLabel dueAt={a.nextDueAt} hourly /> : '—'}
                </td>
                <td className="py-2">
                  {a.active ? t('screens.foreignWatch.active') : t('screens.foreignWatch.inactive')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}
