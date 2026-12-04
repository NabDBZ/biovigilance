'use client';

/**
 * Visionneuse de sources (« d'où vient cette phrase ? », IA-01 §6, lot L6) : dialogue modal
 * accessible qui affiche le passage cité, à la page exacte, surligné, avec son fil de section et
 * un contrôle d'intégrité visible.
 *
 * - PDF (monographie, article en libre accès, copie filigranée M3) : pdf.js, page exacte,
 *   surlignage par les décalages enregistrés, navigation et zoom ;
 * - résumé PubMed : texte, rubrique surlignée, lien vers PubMed, mention NCBI (REQ-M3-020) ;
 * - avis de Santé Canada : texte, lien d'origine, date de récupération ;
 * - donnée interne : agrégat, valeur et empreinte de l'instantané.
 *
 * Dialogue natif (`Dialog` de `@biovigil/ui`) : focus piégé, Échap ; le focus revient à
 * l'élément qui a ouvert la visionneuse (la citation dans l'éditeur).
 */
import type { AiSourceDocument, AiSourcePassageDetail } from '@biovigil/contracts/ai';
import type { CitationAttrs } from '@biovigil/documents/editor';
import {
  Badge,
  Button,
  Callout,
  DescriptionList,
  Dialog,
  ICON_PROPS,
  LoadingState,
} from '@biovigil/ui';
import { ChevronRight, ExternalLink, RotateCcw } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import './ai-sources.css';
import {
  defaultPdfLocator,
  errorCodeOf,
  loadPassageDetail,
  type PassageLoader,
  type PdfLocator,
} from './api';
import {
  buildSectionTrail,
  checkCitationIntegrity,
  pageHighlightRange,
  parseAggregateQuote,
  splitHighlight,
  viewerModeOf,
  type IntegrityResult,
} from './model';
import { PdfPassageView } from './pdf-passage-view';

/** Propriétés de la visionneuse. */
export interface AiSourceViewerProps {
  /** Citation à afficher (attributs de la marque `citation`) ; `null` quand rien n'est ouvert. */
  citation: CitationAttrs | null;
  open: boolean;
  onClose: () => void;
  /** Lecture du détail d'un passage (défaut : API de M2, avec cache). */
  loadPassage?: PassageLoader;
  /** URL du PDF d'une source (défaut : fichier de la source si elle vient d'un PDF). */
  pdfUrlFor?: PdfLocator;
  /**
   * Appelé quand la source d'une citation a été affichée (le lot L7 peut journaliser « citation
   * ouverte par le relecteur », IA-01 §7).
   */
  onViewed?: (citation: CitationAttrs) => void;
}

const DISPLAY_TIME_ZONE = 'America/Toronto';

function useDateFormat() {
  const locale = useLocale();
  return (iso: string) =>
    new Intl.DateTimeFormat(locale === 'en' ? 'en-CA' : 'fr-CA', {
      timeZone: DISPLAY_TIME_ZONE,
      dateStyle: 'long',
    }).format(new Date(iso));
}

function useLanguageName() {
  const locale = useLocale();
  return (code: string) => {
    try {
      return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code;
    } catch {
      return code;
    }
  };
}

/** Visionneuse de sources (dialogue modal). */
export function AiSourceViewer({
  citation,
  open,
  onClose,
  loadPassage = loadPassageDetail,
  pdfUrlFor = defaultPdfLocator,
  onViewed,
}: AiSourceViewerProps) {
  const t = useTranslations('m2.ai_draft.sources.viewer');

  // Retour du focus à l'élément qui a ouvert la visionneuse (capturé avant `showModal`).
  const returnFocus = useRef<Element | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current && typeof document !== 'undefined') {
    returnFocus.current = document.activeElement;
  }
  wasOpen.current = open;
  useEffect(() => {
    if (open) return;
    const el = returnFocus.current;
    returnFocus.current = null;
    if (el instanceof HTMLElement && el.isConnected) el.focus();
  }, [open]);

  return (
    <Dialog
      open={open && citation !== null}
      onClose={onClose}
      title={citation ? t('title', { label: citation.label }) : t('loading')}
      closeLabel={t('close')}
      className="max-h-[calc(100dvh-2rem)] max-w-5xl overflow-y-auto"
    >
      {open && citation ? (
        <ViewerBody
          key={`${citation.passageId ?? 'agg'}:${citation.sha256}:${citation.quote}`}
          citation={citation}
          loadPassage={loadPassage}
          pdfUrlFor={pdfUrlFor}
          onViewed={onViewed}
        />
      ) : null}
    </Dialog>
  );
}

interface BodyProps {
  citation: CitationAttrs;
  loadPassage: PassageLoader;
  pdfUrlFor: PdfLocator;
  onViewed: ((citation: CitationAttrs) => void) | undefined;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; code: string }
  | { status: 'ready'; detail: AiSourcePassageDetail };

function ViewerBody({ citation, loadPassage, pdfUrlFor, onViewed }: BodyProps) {
  const t = useTranslations('m2.ai_draft.sources.viewer');
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const onViewedRef = useRef(onViewed);
  onViewedRef.current = onViewed;
  const passageId = citation.passageId;

  useEffect(() => {
    if (passageId === null) {
      onViewedRef.current?.(citation);
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    loadPassage(passageId).then(
      (detail) => {
        if (cancelled) return;
        setState({ status: 'ready', detail });
        onViewedRef.current?.(citation);
      },
      (error: unknown) => {
        if (!cancelled) setState({ status: 'error', code: errorCodeOf(error) });
      },
    );
    return () => {
      cancelled = true;
    };
    // `citation` est stable pour un même corps (clé du composant).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passageId, loadPassage, attempt]);

  if (citation.sourceType === 'snapshot_aggregate' || passageId === null) {
    return <AggregateView citation={citation} />;
  }
  if (state.status === 'loading') return <LoadingState label={t('loading')} />;
  if (state.status === 'error') {
    return <LoadError code={state.code} onRetry={() => setAttempt((n) => n + 1)} />;
  }
  return <PassageView citation={citation} detail={state.detail} pdfUrlFor={pdfUrlFor} />;
}

function LoadError({ code, onRetry }: { code: string; onRetry: () => void }) {
  const t = useTranslations('m2.ai_draft.sources.viewer');
  if (code === 'NOT_FOUND') {
    return (
      <Callout tone="warning" role="alert" title={t('errors.not_found_title')}>
        {t('errors.not_found')}
      </Callout>
    );
  }
  if (code === 'FORBIDDEN') {
    return (
      <Callout tone="danger" role="alert" title={t('errors.forbidden_title')}>
        {t('errors.forbidden')}
      </Callout>
    );
  }
  return (
    <Callout
      tone="danger"
      role="alert"
      title={t('errors.failed_title')}
      action={
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RotateCcw {...ICON_PROPS} />
          {t('retry')}
        </Button>
      }
    >
      {t('errors.failed')}
    </Callout>
  );
}

/** Fil de section : `Monographie X (rév. …) › Part I › … · p. 9`. */
export function SectionTrailView({
  document,
  passage,
}: {
  document: Pick<AiSourceDocument, 'type' | 'title' | 'language' | 'origin'>;
  passage: { sectionPath: readonly string[]; pageStart: number; pageEnd: number };
}) {
  const t = useTranslations('m2.ai_draft.sources.viewer.trail');
  const trail = buildSectionTrail(document, passage);
  const root =
    trail.root.key === 'monograph_rev'
      ? t('monograph_rev', { title: trail.root.params.title, date: trail.root.params.date ?? '' })
      : t(trail.root.key, { title: trail.root.params.title });
  const page =
    trail.pageStart === trail.pageEnd
      ? t('page', { page: trail.pageStart })
      : t('pages', { start: trail.pageStart, end: trail.pageEnd });
  const items = [root, ...trail.sections];
  return (
    <nav aria-label={t('label')} data-testid="section-trail">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
        {items.map((label, i) => (
          <li key={`${i}-${label}`} className="inline-flex items-center gap-1.5">
            {i > 0 ? <ChevronRight aria-hidden="true" className="size-4 shrink-0" /> : null}
            <span
              className={i === items.length - 1 ? 'font-semibold text-foreground' : undefined}
              aria-current={i === items.length - 1 ? 'location' : undefined}
            >
              {label}
            </span>
          </li>
        ))}
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true">{'·'}</span>
          <span className="font-semibold text-foreground">{page}</span>
        </li>
      </ol>
    </nav>
  );
}

function IntegrityStatus({
  citation,
  detail,
}: {
  citation: CitationAttrs;
  detail: AiSourcePassageDetail;
}) {
  const t = useTranslations('m2.ai_draft.sources.viewer.integrity');
  const [result, setResult] = useState<IntegrityResult | null>(null);
  useEffect(() => {
    let cancelled = false;
    void checkCitationIntegrity(citation, detail).then(
      (r) => !cancelled && setResult(r),
      () =>
        !cancelled &&
        setResult({
          status: 'modified',
          hashMatches: false,
          rebuiltMatches: false,
          serverOk: detail.integrityOk,
          quoteFound: false,
        }),
    );
    return () => {
      cancelled = true;
    };
  }, [citation, detail]);

  if (!result) return <LoadingState size="inline" label={t('checking')} />;
  const verified = result.status === 'verified';
  return (
    <div role="status" className="flex flex-col gap-2" data-testid="integrity">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={verified ? 'success' : 'danger'} icon>
          {verified ? t('verified') : t('modified')}
        </Badge>
        <Badge tone={result.quoteFound ? 'success' : 'warning'} icon>
          {result.quoteFound ? t('quote_found') : t('quote_missing')}
        </Badge>
      </div>
      <p className="text-sm text-muted-foreground">
        {verified ? t('verified_detail') : t('modified_detail')}
      </p>
    </div>
  );
}

function PassageView({
  citation,
  detail,
  pdfUrlFor,
}: {
  citation: CitationAttrs;
  detail: AiSourcePassageDetail;
  pdfUrlFor: PdfLocator;
}) {
  const t = useTranslations('m2.ai_draft.sources.viewer');
  const tm3 = useTranslations('m3.common');
  const formatDate = useDateFormat();
  const languageName = useLanguageName();
  const { document, passage } = detail;
  const mode = viewerModeOf(document);
  const pdfUrl = mode === 'pdf' ? pdfUrlFor(document) : null;
  const [pdfFailed, setPdfFailed] = useState(false);
  const showPdf = pdfUrl !== null && !pdfFailed;
  const quoteId = useId();

  return (
    <div className="flex flex-col gap-5">
      <SectionTrailView document={document} passage={passage} />
      <IntegrityStatus citation={citation} detail={detail} />

      <section aria-labelledby={quoteId} className="flex flex-col gap-2">
        <h3 id={quoteId} className="text-lg font-semibold text-primary-strong">
          {t('quote_heading')}
        </h3>
        <blockquote
          lang={document.language}
          className="border-l-4 border-accent bg-accent-soft px-4 py-3 text-foreground"
        >
          {citation.quote}
        </blockquote>
      </section>

      {showPdf ? (
        <PdfPassageView url={pdfUrl} detail={detail} onFailed={() => setPdfFailed(true)} />
      ) : (
        <>
          {pdfFailed ? (
            <Callout tone="warning" title={t('errors.pdf_title')}>
              {t('errors.pdf')}
            </Callout>
          ) : null}
          <PageTextView detail={detail} pageHeadings={mode === 'pdf' || mode === 'text'} />
        </>
      )}

      {document.type === 'pubmed_abstract' || document.type === 'pmc_oa_article' ? (
        <div className="flex flex-col gap-2">
          {document.origin.pmid ? (
            <ExternalSourceLink
              href={`https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(document.origin.pmid)}/`}
              label={t('pubmed.open')}
              detail={t('pubmed.pmid', { pmid: document.origin.pmid })}
            />
          ) : null}
          <p className="text-xs text-muted-foreground" data-testid="ncbi-notice">
            {tm3('ncbiNotice')}
          </p>
        </div>
      ) : null}
      {document.type === 'hc_public_notice' && document.url ? (
        <ExternalSourceLink href={document.url} label={t('notice.open')} />
      ) : null}

      <DescriptionList
        columns={2}
        items={[
          { term: t('meta.retrieved'), description: formatDate(document.retrievedAt) },
          { term: t('meta.language'), description: languageName(document.language) },
          { term: t('meta.licence'), description: document.licence },
          {
            term: t('meta.fingerprint'),
            description: <code className="font-mono text-sm break-all">{passage.sha256}</code>,
          },
        ]}
      />
    </div>
  );
}

function ExternalSourceLink({
  href,
  label,
  detail,
}: {
  href: string;
  label: string;
  detail?: string;
}) {
  const t = useTranslations('m2.ai_draft.sources.viewer');
  return (
    <p className="flex flex-wrap items-center gap-2">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-primary underline underline-offset-4 hover:text-primary-hover"
      >
        <ExternalLink {...ICON_PROPS} />
        {label}
        <span className="bv-sr-only">{t('new_tab')}</span>
      </a>
      {detail ? <span className="text-sm text-muted-foreground">{detail}</span> : null}
    </p>
  );
}

/** Texte enregistré des pages du passage, passage surligné (résumé, avis, repli du PDF). */
export function PageTextView({
  detail,
  pageHeadings,
}: {
  detail: Pick<AiSourcePassageDetail, 'pages' | 'passage' | 'document'>;
  pageHeadings: boolean;
}) {
  const t = useTranslations('m2.ai_draft.sources.viewer');
  const markRef = useRef<HTMLElement>(null);
  const headingId = useId();
  useEffect(() => {
    const el = markRef.current;
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' });
  }, []);
  const { passage, pages, document } = detail;
  const firstMarked = pages.find(
    (p) => pageHighlightRange(passage, p.pageNumber, p.text.length) !== null,
  )?.pageNumber;
  const lastMarked = [...pages]
    .reverse()
    .find((p) => pageHighlightRange(passage, p.pageNumber, p.text.length) !== null)?.pageNumber;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="text-lg font-semibold text-primary-strong">
        {t('passage_heading')}
      </h3>
      <p className="text-sm text-muted-foreground">{t('mark_hint')}</p>
      <div
        role="region"
        aria-labelledby={headingId}
        tabIndex={0}
        className="max-h-[50vh] overflow-auto rounded-lg border border-border-strong bg-surface p-4 focus-visible:outline-2 focus-visible:outline-focus"
        data-testid="page-text"
      >
        {pages.map((page) => {
          const parts = splitHighlight(
            page.text,
            pageHighlightRange(passage, page.pageNumber, page.text.length),
          );
          return (
            <div key={page.pageNumber} className="flex flex-col gap-1 not-first:mt-4">
              {pageHeadings ? (
                <h4 className="text-sm font-semibold text-muted-foreground">
                  {t('page_text_heading', { page: page.pageNumber })}
                </h4>
              ) : null}
              <p lang={document.language} className="whitespace-pre-wrap text-foreground">
                {parts.before}
                {parts.marked ? (
                  <>
                    {page.pageNumber === firstMarked ? (
                      <span className="bv-sr-only">{t('mark_start')}</span>
                    ) : null}
                    <mark
                      ref={page.pageNumber === firstMarked ? markRef : undefined}
                      className="bv-passage-mark"
                      data-passage-mark=""
                    >
                      {parts.marked}
                    </mark>
                    {page.pageNumber === lastMarked ? (
                      <span className="bv-sr-only">{t('mark_end')}</span>
                    ) : null}
                  </>
                ) : null}
                {parts.after}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Donnée interne : agrégat de l'instantané de compilation (aucun passage). */
function AggregateView({ citation }: { citation: CitationAttrs }) {
  const t = useTranslations('m2.ai_draft.sources.viewer');
  const { name, value } = parseAggregateQuote(citation.quote);
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label={t('trail.label')} data-testid="section-trail">
        <ol className="flex flex-wrap items-center gap-1.5 text-sm">
          <li className="font-semibold text-foreground" aria-current="location">
            {t('trail.snapshot_aggregate')}
          </li>
        </ol>
      </nav>
      <Callout tone="info" role="status" title={t('integrity.snapshot')}>
        {t('data.intro')}
      </Callout>
      <DescriptionList
        columns={1}
        items={[
          ...(name
            ? [
                {
                  term: t('data.name'),
                  description: <code className="font-mono text-base">{name}</code>,
                },
              ]
            : []),
          {
            term: t('data.value'),
            description: <span className="text-lg font-semibold">{value}</span>,
          },
          {
            term: t('data.hash'),
            description: <code className="font-mono text-sm break-all">{citation.sha256}</code>,
          },
        ]}
      />
    </div>
  );
}
