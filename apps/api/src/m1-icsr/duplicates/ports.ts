/**
 * Ports du dépistage de doublons (M1-18) consommés par les connecteurs de réception
 * (littérature M1-38, partenaires M1-16) : le dépistage ne dépend pas de leur code.
 *
 * @packageDocumentation
 */
import type { TxRequestContext, UUID } from '@biovigil/contracts';

/** Résultat du dépistage d'un intake valide. */
export interface DuplicateScreenResult {
  /** Nombre de candidats retenus (score ≥ seuil de revue). */
  candidates: number;
  /** Cas du meilleur candidat : jamais fusionné sans décision à deux personnes. */
  topCaseId?: UUID;
}

/** Dépisteur de doublons (implémenté par `DuplicateService`). */
export interface DuplicateScreen {
  screenIntake(tctx: TxRequestContext, intakeId: UUID): Promise<DuplicateScreenResult>;
}
