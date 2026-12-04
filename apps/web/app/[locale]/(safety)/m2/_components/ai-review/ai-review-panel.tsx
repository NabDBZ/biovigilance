'use client';

/**
 * Rédaction assistée du RSA dans l'espace de travail du rapport (IA-01 §1 et §7, lot L7) :
 * bouton « Préparer un brouillon avec l'assistant », confirmation des sources, avancement par
 * section, liste des sections avec leur statut, relecture et QA d'une section, barrière avant la
 * mise en revue. Rien n'est rendu sans la permission de lecture ni, hors rapport déjà assisté,
 * sans le flag `m2.ai.asr_drafting.enabled`.
 */
import {
  AI_DRAFT_REQUEST_PERMISSION,
  AI_REVIEW_PERMISSION,
  type AiDraftRunView,
  type AiReviewSectionView,
  type AiReviewView,
} from '@biovigil/contracts/ai';
import type { CitationAttrs, EditorContentJson } from '@biovigil/documents/editor';
import { Button, Callout, StatusBadge } from '@biovigil/ui';
import { Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { documentsApi } from '../../../../(core)/documents/_lib/api-client';
import {
  canPrepareDraft,
  canReadAiReview,
  draftedSections,
  isRunActive,
  runProgress,
  sectionDocument,
  sectionNumber,
  type AiReportLike,
} from '../../_lib/ai-review';
import { M2ApiError, m2AiApi } from '../../_lib/api-client';
import { ErrorAlert, Loading, Section, useApi } from '../common';
import { SectionReview, STATUS_BADGE } from './section-review';
import { SourcesDialog } from './sources-dialog';

const POLL_MS = 2_000;

/** Rapport tel que le panneau le lit. */
export interface AiReviewReport extends AiReportLike {
  id: string;
  documentId: string | null;
}

/** Propriétés du panneau. */
export interface AiReviewPanelProps {
  report: AiReviewReport;
  permissions: ReadonlySet<string>;
  meId: string | undefined;
  /** Ouvre la visionneuse de sources (lot L6) ; `sectionId` sert à journaliser l'ouverture. */
  onOpenCitation: (citation: CitationAttrs, sectionId: AiReviewSectionView['sectionId']) => void;
  /** Incrémenté par l'écran quand une citation a été ouverte (compteurs à relire). */
  refreshKey: number;
  /** Le brouillon du document a changé (régénération, bibliographie, nouveau brouillon). */
  onDocumentChanged: () => void;
}

/** Avancement d'une exécution, interrogé jusqu'à son état final. */
function DraftProgress({
  reportId,
  runId,
  onDone,
}: {
  reportId: string;
  runId: string;
  onDone: () => void;
}) {
  const t = useTranslations('m2.ai_review');
  const [run, setRun] = useState<AiDraftRunView>();
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const r = await m2AiApi.run(reportId, runId);
        if (cancelled) return;
        setRun(r);
        setError(undefined);
        if (isRunActive(r)) timer = setTimeout(() => void tick(), POLL_MS);
        else onDone();
      } catch (e) {
        if (cancelled) return;
        setError(e);
        timer = setTimeout(() => void tick(), POLL_MS * 2);
      }
    };
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une boucle par exécution
  }, [reportId, runId]);
  if (!run) return error ? <ErrorAlert error={error} /> : <Loading />;
  const rows = runProgress(run);
  return (
    <div className="flex flex-col gap-3" data-testid="ai-draft-progress" data-run-state={run.state}>
      <h3 className="font-semibold">{t('progress.title')}</h3>
      <p role="status" aria-live="polite" data-testid="ai-run-state">
        {t(`progress.runStates.${run.state}`)}
      </p>
      {isRunActive(run) ? (
        <p className="text-sm text-muted-foreground">{t('progress.note')}</p>
      ) : null}
      <ul className="grid gap-1 text-sm sm:grid-cols-2">
        {rows.map((row) => (
          <li key={row.sectionId} data-section-id={row.sectionId} data-state={row.state}>
            {t('progress.row', {
              number: sectionNumber(row.sectionId),
              state: t(`progress.sectionStates.${row.state}`),
            })}
          </li>
        ))}
      </ul>
      {error ? <ErrorAlert error={error} /> : null}
    </div>
  );
}

/** Mention inscrite au manifeste de chaque signature du rapport (IA-01 §7, REQ-IA-012). */
function DisclosureNote({ disclosure }: { disclosure: NonNullable<AiReviewView['disclosure']> }) {
  const t = useTranslations('m2.ai_review.disclosure');
  return (
    <Callout tone="info" title={t('title')} data-testid="ai-disclosure">
      <p>{t('intro')}</p>
      <p className="mt-1 font-medium" lang={disclosure.language}>
        {disclosure.text}
      </p>
    </Callout>
  );
}

/** Barrière avant la mise en revue. */
function GateCallout({ gate }: { gate: AiReviewView['gate'] }) {
  const t = useTranslations('m2.ai_review.gate');
  if (gate.ready) {
    return (
      <Callout tone="success" title={t('title')} data-testid="ai-gate" data-ready="true">
        {t('ready')}
      </Callout>
    );
  }
  return (
    <Callout tone="warning" title={t('title')} data-testid="ai-gate" data-ready="false">
      <p>{t('blocked')}</p>
      <ul className="ml-5 list-disc">
        {gate.blockers.map((b) => (
          <li key={`${b.code}:${b.sectionId ?? ''}`} data-blocker={b.code}>
            {t(`blockers.${b.code}`, {
              section: b.sectionId ? sectionNumber(b.sectionId) : '',
            })}
          </li>
        ))}
      </ul>
    </Callout>
  );
}

/** Panneau de rédaction assistée et de relecture (monté par `ReportWorkspace`). */
export function AiReviewPanel(props: AiReviewPanelProps) {
  if (!canReadAiReview(props.permissions)) return null;
  return <AiReviewPanelInner {...props} />;
}

function AiReviewPanelInner({
  report,
  permissions,
  meId,
  onOpenCitation,
  refreshKey,
  onDocumentChanged,
}: AiReviewPanelProps) {
  const t = useTranslations('m2.ai_review');
  const [tick, setTick] = useState(0);
  const reload = () => setTick((n) => n + 1);
  const review = useApi(() => m2AiApi.review(report.id), [report.id, tick, refreshKey]);
  const [override, setOverride] = useState<AiReviewView | null>(null);
  const [dialog, setDialog] = useState(false);
  /** Exécution suivie dans cette page (son état final reste affiché) ; `polling` tant qu'active. */
  const [followed, setFollowed] = useState<{ id: string; polling: boolean } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [docTick, setDocTick] = useState(0);
  const [bibError, setBibError] = useState<unknown>();
  const content = useApi(async () => {
    if (!report.documentId) return null;
    const d = await documentsApi.getDocument(report.documentId);
    const v = await documentsApi.getVersionContent(d.currentVersion.id);
    return v.tiptapJson as EditorContentJson;
  }, [report.documentId, docTick, tick]);

  useEffect(() => setOverride(null), [review.data]);
  const view = override ?? review.data;

  const sections = useMemo(() => (view ? draftedSections(view) : []), [view]);
  const current = sections.find((s) => s.sectionId === selected) ?? sections[0];
  const sectionDoc = useMemo(
    () => (current ? sectionDocument(content.data, current.sectionId) : null),
    [content.data, current],
  );

  if (review.loading && !view) return null;
  if (review.error) {
    // Sans droit ou flag éteint côté serveur : l'écran du rapport reste utilisable sans l'assistant.
    if (review.error instanceof M2ApiError && review.error.status === 403) return null;
    return <ErrorAlert error={review.error} />;
  }
  if (!view || (!view.enabled && !view.aiAssisted)) return null;

  const latest = view.latestRun;
  const progressRunId = followed?.id ?? (latest && isRunActive(latest) ? latest.id : null);
  const running = followed ? followed.polling : isRunActive(latest);
  const editable = ['compiled', 'drafting'].includes(report.status);
  const showPrepare = canPrepareDraft({ enabled: view.enabled, permissions, report, running });
  const canRegenerate =
    view.enabled && editable && !running && permissions.has(AI_DRAFT_REQUEST_PERMISSION);
  const canReview = permissions.has(AI_REVIEW_PERMISSION) && editable;

  const changed = (next: AiReviewView | null) => {
    if (next) setOverride(next);
    else reload();
    onDocumentChanged();
    setDocTick((n) => n + 1);
  };

  const bibliography = async () => {
    setBibError(undefined);
    try {
      changed(await m2AiApi.bibliography(report.id));
    } catch (e) {
      setBibError(e);
    }
  };

  return (
    <Section title={t('title')}>
      <div className="flex flex-col gap-6" data-testid="ai-review">
        <p>{t('intro')}</p>
        {showPrepare ? (
          <div>
            <Button onClick={() => setDialog(true)} data-testid="ai-prepare">
              <Sparkles aria-hidden="true" />
              {t('prepare')}
            </Button>
          </div>
        ) : null}
        {dialog ? (
          <SourcesDialog
            reportId={report.id}
            open={dialog}
            onClose={() => setDialog(false)}
            onStarted={(run) => {
              setDialog(false);
              setFollowed({ id: run.id, polling: true });
            }}
          />
        ) : null}
        {progressRunId ? (
          <DraftProgress
            reportId={report.id}
            runId={progressRunId}
            onDone={() => {
              setFollowed({ id: progressRunId, polling: false });
              reload();
              onDocumentChanged();
              setDocTick((n) => n + 1);
            }}
          />
        ) : null}

        {view.aiAssisted ? <GateCallout gate={view.gate} /> : null}
        {view.aiAssisted && view.disclosure ? (
          <DisclosureNote disclosure={view.disclosure} />
        ) : null}

        {sections.length === 0 ? (
          view.aiAssisted ? (
            <p className="text-sm">{t('sections.empty')}</p>
          ) : null
        ) : (
          <div className="grid gap-6 md:grid-cols-[16rem_minmax(0,1fr)]">
            <nav aria-label={t('sections.title')}>
              <h3 className="mb-2 font-semibold">{t('sections.title')}</h3>
              <p className="mb-3 text-sm text-muted-foreground">{t('sections.intro')}</p>
              <ul className="flex flex-col gap-2" data-testid="ai-section-list">
                {sections.map((s) => {
                  const active = s.sectionId === current?.sectionId;
                  return (
                    <li key={s.sectionId}>
                      <button
                        type="button"
                        aria-current={active ? 'true' : undefined}
                        onClick={() => setSelected(s.sectionId)}
                        data-section-id={s.sectionId}
                        className={
                          'flex min-h-11 w-full flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-left ' +
                          'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ' +
                          (active ? 'border-primary bg-primary-soft' : 'border-border bg-surface')
                        }
                      >
                        <span className="font-medium">
                          {t('section', { number: sectionNumber(s.sectionId) })}
                        </span>
                        {s.status ? (
                          <StatusBadge
                            status={STATUS_BADGE[s.status]}
                            label={t(`statuses.${s.status}`)}
                          />
                        ) : (
                          <span className="text-sm text-muted-foreground">
                            {t('progress.sectionStates.manual_required')}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
            {current ? (
              <SectionReview
                key={current.sectionId}
                reportId={report.id}
                documentId={report.documentId}
                section={current}
                sectionDocument={sectionDoc}
                permissions={permissions}
                meId={meId}
                canRegenerate={canRegenerate}
                onChanged={changed}
                onOpenCitation={(c) => onOpenCitation(c, current.sectionId)}
              />
            ) : null}
          </div>
        )}

        {canReview && view.aiAssisted ? (
          <div>
            <Button
              variant="secondary"
              onClick={() => void bibliography()}
              data-testid="ai-bibliography"
            >
              {t('actions.bibliography')}
            </Button>
          </div>
        ) : null}
        {bibError ? <ErrorAlert error={bibError} /> : null}
      </div>
    </Section>
  );
}
