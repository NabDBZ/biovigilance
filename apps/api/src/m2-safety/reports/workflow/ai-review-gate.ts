/**
 * Port de la relecture IA (IA-01 §7, lot L7) consommé par le workflow du rapport :
 *
 * - **barrière avant `in_review`** : un rapport rédigé avec l'assistant ne passe en revue que si
 *   toutes ses sections IA sont *QA faite* (et inchangées depuis), si aucune suggestion n'est non
 *   résolue et si la bibliographie (annexe 7) a été réappliquée ;
 * - **manifeste de signature** : la mention « Rédaction assistée par IA : oui, modèle X,
 *   consignes Y » est inscrite avec chaque signature (`authored`, `reviewed`, `approved`) d'un
 *   rapport pour lequel une exécution de l'assistant existe. L'IA ne signe jamais.
 *
 * Décision QO-IA-07 (2026-12-04) : la mention reste **dans BioVigil seulement** (enregistrement de
 * signature `@biovigil/esign`, piste d'audit, écrans internes). Le workflow la passe comme raison
 * de la signature marquée `reasonRecordOnly` : elle n'est jamais rendue dans le rapport remis à
 * Santé Canada (page de signatures du DOCX et du PDF/A, propriétés du document).
 *
 * Implémenté par `AiReviewService` (`apps/api/src/ai/review`) ; absent (banc d'essai sans IA) :
 * aucune barrière ni mention.
 *
 * @packageDocumentation
 */
import type { RequestContext } from '@biovigil/contracts';

/** Port de la relecture IA. */
export interface AiReviewGatePort {
  /** Lève `VALIDATION` `m2.errors.ai_review_gate_blocked` si la barrière n'est pas levée. */
  assertReadyForReview(ctx: RequestContext, reportId: string): Promise<void>;
  /**
   * Mention à inscrire au manifeste de signature (raison réservée à l'enregistrement) ; `null`
   * sans exécution de l'assistant.
   */
  signatureDisclosure(reportId: string): Promise<string | null>;
}
