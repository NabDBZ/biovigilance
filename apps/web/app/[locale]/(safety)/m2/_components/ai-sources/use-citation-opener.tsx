'use client';

/**
 * Relie la marque TipTap `citation` (`onOpen`, clic, Entrée ou Espace) à la visionneuse de
 * sources (IA-01 §6, lot L6).
 *
 * ```tsx
 * const sources = useCitationOpener();
 * <DocumentEditor extensions={[Citation.configure({ locale, onOpen: sources.onOpen })]} … />
 * <AiSourcesPanel document={doc} reportId={id} onOpenCitation={sources.onOpen} />
 * {sources.viewer}
 * ```
 */
import type { CitationAttrs } from '@biovigil/documents/editor';
import { useCallback, useState, type ReactElement } from 'react';
import { AiSourceViewer, type AiSourceViewerProps } from './source-viewer';

/** Options de {@link useCitationOpener} (transmises à la visionneuse). */
export type CitationOpenerOptions = Pick<
  AiSourceViewerProps,
  'loadPassage' | 'pdfUrlFor' | 'onViewed'
>;

/** Résultat de {@link useCitationOpener}. */
export interface CitationOpener {
  /** À passer à `Citation.configure({ onOpen })` et à `AiSourcesPanel.onOpenCitation` (stable). */
  onOpen: (citation: CitationAttrs) => void;
  /** Ferme la visionneuse (stable). */
  close: () => void;
  /** Citation affichée, ou `null`. */
  citation: CitationAttrs | null;
  /** Visionneuse à monter une fois dans l'écran. */
  viewer: ReactElement;
}

/** Ouvre la visionneuse de sources sur la citation choisie dans l'éditeur ou le panneau. */
export function useCitationOpener(options: CitationOpenerOptions = {}): CitationOpener {
  const [citation, setCitation] = useState<CitationAttrs | null>(null);
  const onOpen = useCallback((attrs: CitationAttrs) => setCitation(attrs), []);
  const close = useCallback(() => setCitation(null), []);
  const viewer = (
    <AiSourceViewer citation={citation} open={citation !== null} onClose={close} {...options} />
  );
  return { onOpen, close, citation, viewer };
}
