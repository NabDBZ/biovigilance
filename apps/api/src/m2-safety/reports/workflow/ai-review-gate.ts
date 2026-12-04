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
  /** Mention à inscrire au manifeste de signature ; `null` sans exécution de l'assistant. */
  signatureDisclosure(reportId: string): Promise<string | null>;
}
