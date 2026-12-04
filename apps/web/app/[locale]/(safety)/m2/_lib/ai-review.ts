/**
 * Logique d'affichage de la relecture du brouillon de l'assistant (IA-01 lot L7), sans React :
 * visibilité du bouton « Préparer un brouillon », étape d'une section, actions permises, liste de
 * contrôle QA et motifs de la barrière. Le contrôle d'accès réel reste fait par l'API.
 *
 * @packageDocumentation
 */
import {
  AI_DRAFT_READ_PERMISSION,
  AI_DRAFT_REPORT_FORMAT,
  AI_DRAFT_REPORT_STATUSES,
  AI_DRAFT_REQUEST_PERMISSION,
  AI_QA_DEFAULT_CHECKLIST,
  AI_QA_PERMISSION,
  AI_REVIEW_PERMISSION,
  AI_REVIEW_SECTION_STATUSES,
  type AiDraftRunView,
  type AiQaChecklistResult,
  type AiReviewSectionView,
  type AiReviewView,
} from '@biovigil/contracts/ai';
import { findSectionRange } from '@biovigil/documents/editor/ai-draft';

/** Rapport tel que le voit l'écran (sous-ensemble de la fiche de M2). */
export interface AiReportLike {
  format: string;
  status: string;
}

/** Vrai si l'écran peut lire l'état de relecture (permission de lecture de l'assistant). */
export function canReadAiReview(permissions: ReadonlySet<string>): boolean {
  return permissions.has(AI_DRAFT_READ_PERMISSION);
}

/**
 * Le bouton « Préparer un brouillon avec l'assistant » n'est montré que si le flag est actif, que
 * l'utilisateur peut demander un brouillon et que le rapport est un RSA de Santé Canada compilé ou
 * en rédaction, sans exécution en cours.
 */
export function canPrepareDraft(input: {
  enabled: boolean;
  permissions: ReadonlySet<string>;
  report: AiReportLike;
  running: boolean;
}): boolean {
  return (
    input.enabled &&
    input.permissions.has(AI_DRAFT_REQUEST_PERMISSION) &&
    input.report.format === AI_DRAFT_REPORT_FORMAT &&
    (AI_DRAFT_REPORT_STATUSES as readonly string[]).includes(input.report.status) &&
    !input.running
  );
}

/** Vrai si une exécution de l'assistant est en file ou en cours. */
export function isRunActive(run: { state: string } | null | undefined): boolean {
  return run?.state === 'queued' || run?.state === 'running';
}

/** Numéro affiché d'une section (`asr.6.5` → `6.5`). */
export function sectionNumber(sectionId: string): string {
  return sectionId.replace(/^asr\./, '');
}

/** Index de l'étape courante (StepIndicator) ; `qa_done` = toutes les étapes terminées. */
export function sectionStep(status: AiReviewSectionView['status']): number {
  if (!status) return 0;
  const i = AI_REVIEW_SECTION_STATUSES.indexOf(status);
  return status === 'qa_done' ? AI_REVIEW_SECTION_STATUSES.length : i;
}

/** Action de relecture possible sur une section. */
export type AiReviewAction = 'startReview' | 'markReviewed' | 'markQa' | 'reopen';

/** Actions montrées pour une section, selon son statut, les permissions et la personne. */
export function sectionActions(
  section: AiReviewSectionView,
  permissions: ReadonlySet<string>,
  meId: string | undefined,
): AiReviewAction[] {
  const review = permissions.has(AI_REVIEW_PERMISSION);
  const qa = permissions.has(AI_QA_PERMISSION);
  const out: AiReviewAction[] = [];
  switch (section.status) {
    case 'ai_draft':
      if (review) out.push('startReview', 'markReviewed');
      break;
    case 'in_review':
      if (review) out.push('markReviewed');
      break;
    case 'reviewed':
      // Séparation des tâches : la QA est faite par une autre personne que le relecteur.
      if (qa && section.reviewedBy !== meId) out.push('markQa');
      if (review) out.push('reopen');
      break;
    case 'qa_done':
      if (review) out.push('reopen');
      break;
    default:
      break;
  }
  return out;
}

/** Vrai si la personne a relu la section et ne peut donc pas en faire la QA. */
export function blockedBySegregation(
  section: AiReviewSectionView,
  permissions: ReadonlySet<string>,
  meId: string | undefined,
): boolean {
  return (
    section.status === 'reviewed' &&
    permissions.has(AI_QA_PERMISSION) &&
    !!meId &&
    section.reviewedBy === meId
  );
}

/** Vrai si « QA faite » peut être envoyé : contrôles automatiques réussis, tout coché. */
export function checklistReady(
  items: readonly AiQaChecklistResult[],
  confirmed: ReadonlySet<string>,
): boolean {
  return items.length > 0 && items.every((i) => i.state !== 'failed' && confirmed.has(i.code));
}

/** Codes de la liste de contrôle par défaut : leurs libellés sont dans les messages i18n. */
const DEFAULT_CHECKLIST_CODES: ReadonlySet<string> = new Set(
  AI_QA_DEFAULT_CHECKLIST.map((i) => i.code),
);

/** Vrai si un code a un libellé dans les messages i18n (sinon : libellé du registre). */
export function hasDefaultLabel(code: string): boolean {
  return DEFAULT_CHECKLIST_CODES.has(code);
}

/** État par section d'une exécution en cours (`pending` tant qu'elle n'est pas traitée). */
export function runProgress(
  run: Pick<AiDraftRunView, 'sections' | 'results'>,
): { sectionId: string; state: 'pending' | 'generated' | 'manual_required' | 'failed' }[] {
  return run.sections.map((sectionId) => {
    const result = [...run.results].reverse().find((r) => r.sectionId === sectionId);
    return { sectionId, state: result?.state ?? 'pending' };
  });
}

/** Sections de la vue à afficher : celles que l'assistant a traitées au moins une fois. */
export function draftedSections(view: AiReviewView): AiReviewSectionView[] {
  return view.sections.filter((s) => s.status !== null || s.lastGenerationState !== null);
}

/**
 * Blocs d'une section du document, en document autonome (panneau Sources de la section) ;
 * `null` si la section est absente.
 */
export function sectionDocument<D extends { type?: string; content?: unknown[] }>(
  doc: D | null | undefined,
  sectionId: string,
): D | null {
  if (!doc) return null;
  const range = findSectionRange(doc as never, sectionId);
  if (!range) return null;
  return { type: 'doc', content: (doc.content ?? []).slice(range.start + 1, range.end) } as D;
}
