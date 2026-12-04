/**
 * Vues synthétiques de la relecture IA (IA-01 lot L7) pour les tests web : produit fictif
 * « Velquorastat », identifiants inventés, aucune donnée réelle.
 */
import type { UUID } from '@biovigil/contracts';
import {
  AI_QA_DEFAULT_CHECKLIST,
  aiReviewViewSchema,
  type AiReviewSectionView,
  type AiReviewView,
} from '@biovigil/contracts/ai';

export const uid = (n: number) =>
  `0190a7a0-0000-7000-8000-${n.toString(16).padStart(12, '0')}` as UUID;
export const REPORT_ID = uid(1);
export const DOCUMENT_ID = uid(2);
export const RUN_ID = uid(3);
export const AUTHOR_ID = uid(10);
export const QA_ID = uid(11);
const AT = '2026-12-04T15:00:00.000Z';

/** Section synthétique (Brouillon IA par défaut, liste de contrôle par défaut). */
export function sectionView(over: Partial<AiReviewSectionView> = {}): AiReviewSectionView {
  return {
    sectionId: 'asr.6.5',
    status: 'ai_draft',
    lastGeneratedAt: AT,
    lastGenerationState: 'generated',
    reviewedBy: null,
    reviewedAt: null,
    qaBy: null,
    qaAt: null,
    unresolvedSuggestions: 0,
    citations: { total: 2, opened: 2 },
    changedSinceQa: false,
    checklist: AI_QA_DEFAULT_CHECKLIST.map((i) => ({
      code: i.code,
      auto: i.auto ?? null,
      label: null,
      state: i.auto ? ('passed' as const) : ('manual' as const),
      details: [],
    })),
    history: [],
    ...over,
  };
}

/** Vue synthétique d'un rapport assisté (validée par le contrat). */
export function reviewView(over: Partial<AiReviewView> = {}): AiReviewView {
  return aiReviewViewSchema.parse({
    reportId: REPORT_ID,
    enabled: true,
    aiAssisted: true,
    latestRun: {
      id: RUN_ID,
      kind: 'full',
      state: 'completed',
      sections: ['asr.6.5'],
      done: ['asr.6.5'],
    },
    disclosure: null,
    sections: [sectionView()],
    gate: { ready: false, blockers: [{ code: 'section_not_qa_done', sectionId: 'asr.6.5' }] },
    ...over,
  });
}
