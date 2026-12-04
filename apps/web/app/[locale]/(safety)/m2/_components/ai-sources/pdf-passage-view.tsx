'use client';

/**
 * Rendu PDF d'une source avec pdf.js (pdfjs-dist@6.5.438, même version que l'extraction côté API,
 * Apache-2.0) : ouverture sur la page exacte du passage, passage surligné dans la couche texte à
 * partir des décalages enregistrés, navigation entre pages et zoom (IA-01 §6, lot L6).
 *
 * pdf.js n'est chargé que dans le navigateur (import dynamique), avec son travailleur dédié.
 */
import type { AiSourcePassageDetail } from '@biovigil/contracts/ai';
import { Button, Callout, cn, controlClasses, ICON_PROPS, LoadingState } from '@biovigil/ui';
import { ChevronLeft, ChevronRight, LocateFixed, ZoomIn, ZoomOut } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type * as PdfJsModule from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import './ai-sources.css';
import { applyTextLayerHighlight } from './highlight-dom';
import {
  buildPageText,
  isTextItem,
  mapRangeToItems,
  pageHighlightRange,
  type TextItemLike,
} from './model';

/** Niveaux de zoom proposés (facteur d'échelle de pdf.js). */
export const ZOOM_LEVELS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3] as const;
const DEFAULT_ZOOM = 3;

type PdfJs = typeof PdfJsModule;
let pdfjsPromise: Promise<PdfJs> | null = null;

/** Charge pdf.js une seule fois et déclare son travailleur. */
function loadPdfJs(): Promise<PdfJs> {
  pdfjsPromise ??= import('pdfjs-dist').then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString();
    return pdfjs;
  });
  return pdfjsPromise;
}

export interface PdfPassageViewProps {
  /** URL du PDF (lecture avec les cookies de session). */
  url: string;
  detail: AiSourcePassageDetail;
  /** Le PDF n'a pas pu être chargé : la visionneuse se replie sur le texte enregistré. */
  onFailed: () => void;
}

/** Page PDF avec le passage cité surligné. */
export function PdfPassageView({ url, detail, onFailed }: PdfPassageViewProps) {
  const t = useTranslations('m2.ai_draft.sources.viewer');
  const { passage } = detail;
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(passage.pageStart);
  const [pageInput, setPageInput] = useState(String(passage.pageStart));
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [rendering, setRendering] = useState(true);
  const [mismatch, setMismatch] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const onFailedRef = useRef(onFailed);
  onFailedRef.current = onFailed;
  const fieldId = useId();

  // Chargement du document.
  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | undefined;
    setPdf(null);
    loadPdfJs()
      .then((pdfjs) => {
        if (cancelled) return null;
        const task = pdfjs.getDocument({ url, withCredentials: true });
        destroy = () => void task.destroy();
        return task.promise;
      })
      .then(
        (doc) => {
          if (!cancelled && doc) setPdf(doc);
        },
        () => {
          if (!cancelled) onFailedRef.current();
        },
      );
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [url]);

  // Rendu de la page courante : canevas, couche texte, surlignage.
  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    let cancelRender: (() => void) | undefined;
    setRendering(true);
    void (async () => {
      try {
        const pdfjs = await loadPdfJs();
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;
        const scale = ZOOM_LEVELS[zoom] ?? 1;
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const layer = textLayerRef.current;
        const box = pageRef.current;
        if (!canvas || !layer || !box) return;
        const ratio = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * ratio);
        canvas.height = Math.floor(viewport.height * ratio);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        box.style.width = `${Math.floor(viewport.width)}px`;
        box.style.setProperty('--scale-factor', String(scale));
        box.style.setProperty('--total-scale-factor', String(scale));
        const task = page.render({
          canvas,
          viewport,
          ...(ratio !== 1 ? { transform: [ratio, 0, 0, ratio, 0, 0] } : {}),
        });
        cancelRender = () => task.cancel();
        await task.promise;
        const content = await page.getTextContent();
        if (cancelled) return;
        layer.replaceChildren();
        const textLayer = new pdfjs.TextLayer({
          textContentSource: content,
          container: layer,
          viewport,
        });
        await textLayer.render();
        if (cancelled) return;
        const items: TextItemLike[] = [];
        for (const item of content.items) if (isTextItem(item)) items.push(item);
        const pageText = buildPageText(items);
        const recorded = detail.pages.find((p) => p.pageNumber === pageNumber);
        setMismatch(recorded !== undefined && recorded.text !== pageText);
        const range = pageHighlightRange(passage, pageNumber, pageText.length);
        const first = range
          ? applyTextLayerHighlight(textLayer.textDivs, mapRangeToItems(items, range), {
              start: t('mark_start'),
              end: t('mark_end'),
            })
          : null;
        if (first && typeof first.scrollIntoView === 'function') {
          first.scrollIntoView({ block: 'center', inline: 'nearest' });
        }
        setRendering(false);
      } catch (error) {
        if (cancelled || (error as { name?: string })?.name === 'RenderingCancelledException') {
          return;
        }
        onFailedRef.current();
      }
    })();
    return () => {
      cancelled = true;
      cancelRender?.();
    };
  }, [pdf, pageNumber, zoom, passage, detail.pages, t]);

  const total = pdf?.numPages ?? passage.pageEnd;
  const goTo = (n: number) => {
    const next = Math.min(Math.max(1, Math.round(n)), total);
    setPageNumber(next);
    setPageInput(String(next));
  };
  const submitPage = (event: FormEvent) => {
    event.preventDefault();
    const n = Number(pageInput);
    if (Number.isFinite(n)) goTo(n);
    else setPageInput(String(pageNumber));
  };
  const percent = Math.round((ZOOM_LEVELS[zoom] ?? 1) * 100);
  const onPassagePage = pageNumber >= passage.pageStart && pageNumber <= passage.pageEnd;

  if (!pdf) return <LoadingState label={t('pdf.loading')} />;

  return (
    <div className="flex flex-col gap-3">
      <div
        role="toolbar"
        aria-label={t('pdf.toolbar')}
        className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-sunken p-2"
      >
        <Button
          variant="secondary"
          size="sm"
          onClick={() => goTo(pageNumber - 1)}
          disabled={pageNumber <= 1}
          aria-label={t('pdf.previous')}
          className="w-11 px-0"
        >
          <ChevronLeft {...ICON_PROPS} />
        </Button>
        <form onSubmit={submitPage} className="flex items-center gap-2">
          <label htmlFor={fieldId} className="text-sm text-muted-foreground">
            {t('pdf.page_field')}
          </label>
          <input
            id={fieldId}
            type="number"
            inputMode="numeric"
            min={1}
            max={total}
            value={pageInput}
            onChange={(e) => setPageInput(e.target.value)}
            onBlur={submitPage}
            className={cn(controlClasses, 'w-20 text-center')}
          />
          <span className="text-sm text-muted-foreground">{t('pdf.page_of', { total })}</span>
        </form>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => goTo(pageNumber + 1)}
          disabled={pageNumber >= total}
          aria-label={t('pdf.next')}
          className="w-11 px-0"
        >
          <ChevronRight {...ICON_PROPS} />
        </Button>
        <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setZoom((z) => Math.max(0, z - 1))}
          disabled={zoom <= 0}
          aria-label={t('pdf.zoom_out')}
          className="w-11 px-0"
        >
          <ZoomOut {...ICON_PROPS} />
        </Button>
        <span className="min-w-24 text-center text-sm tabular-nums" aria-live="polite">
          {t('pdf.zoom_level', { percent })}
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setZoom((z) => Math.min(ZOOM_LEVELS.length - 1, z + 1))}
          disabled={zoom >= ZOOM_LEVELS.length - 1}
          aria-label={t('pdf.zoom_in')}
          className="w-11 px-0"
        >
          <ZoomIn {...ICON_PROPS} />
        </Button>
        {!onPassagePage ? (
          <Button variant="ghost" size="sm" onClick={() => goTo(passage.pageStart)}>
            <LocateFixed {...ICON_PROPS} />
            {t('pdf.back_to_passage')}
          </Button>
        ) : null}
      </div>
      {mismatch ? <Callout tone="warning" title={t('pdf.text_mismatch')} /> : null}
      {rendering ? (
        <LoadingState size="inline" label={t('pdf.rendering', { page: pageNumber })} />
      ) : null}
      <div
        role="region"
        aria-label={t('pdf.region', { page: pageNumber })}
        tabIndex={0}
        className="max-h-[60vh] overflow-auto rounded-lg border border-border-strong bg-sunken p-3 focus-visible:outline-2 focus-visible:outline-focus"
        data-testid="pdf-scroll"
      >
        <div ref={pageRef} className="bv-pdf-page" data-page-number={pageNumber}>
          <canvas ref={canvasRef} aria-hidden="true" />
          <div ref={textLayerRef} className="textLayer" />
        </div>
      </div>
    </div>
  );
}
