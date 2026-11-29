/**
 * Contrat de la file d'envoi de M6 (lot M6-12) entre l'API (qui détient la machine à états des
 * transmissions, §3.3) et le travailleur (`apps/worker/src/m6/queue`, BullMQ).
 *
 * Règles (REQ-M6-010, REQ-M6-011) :
 * - une seule transmission **en vol** par dossier : la suivante reste `queued` (`deferred`) ;
 * - idempotence : une tâche par (transmission, tentative) ; la clé d'idempotence de la
 *   transmission (`submissionId:packageVersion:channel`) ne change jamais entre les reprises ;
 * - reprises automatiques **limitées au transport avant réception** (au plus 3, délai
 *   exponentiel) ; jamais après le MDN : sans accusé, une tâche « contacter le CESG » est créée,
 *   aucun renvoi.
 *
 * @packageDocumentation
 */
import { M6_MAX_TRANSPORT_RETRIES } from '@biovigil/contracts/m6';

/** Nom de la file BullMQ des transmissions. */
export const M6_TRANSMISSION_QUEUE = 'biovigil-m6-transmissions';

/** Résultat d'un traitement de transmission. */
export type M6DispatchOutcome =
  /** Envoyée (HTTP 2xx) : attend le MDN / les accusés. */
  | { kind: 'sent'; transmissionId: string }
  /** Mode paquet : tâche d'envoi manuel créée (`manual_pending`). */
  | { kind: 'manual'; transmissionId: string }
  /** Une autre transmission est en vol pour le dossier : reste `queued`. */
  | { kind: 'deferred'; transmissionId: string; blockedBy: string }
  /** Erreur de transport avant réception : reprise prévue. */
  | {
      kind: 'retry';
      transmissionId: string;
      attempt: number;
      nextRetryAt: string;
      errorCode: string;
    }
  /** Échec définitif (reprises épuisées ou erreur non reprenable). */
  | { kind: 'failed'; transmissionId: string; errorCode: string }
  /** Rien à faire (état non traitable, reprise pas encore due). */
  | { kind: 'skipped'; transmissionId: string; status: string };

/** Transmission prête à être traitée (balayage périodique). */
export interface M6DispatchCandidate {
  transmissionId: string;
  dossierId?: string;
  /** Tentative à traiter (1 = premier envoi). */
  attempt: number;
  /** Prochaine reprise due (ISO), pour une transmission `failed_transport`. */
  nextRetryAt?: string;
}

/** Processeur des transmissions (implémenté par `TransmissionService` de l'API). */
export interface M6TransmissionProcessor {
  /** Traite une transmission `queued` ou `failed_transport` due. */
  dispatch(transmissionId: string): Promise<M6DispatchOutcome>;
  /** Transmissions à traiter : en file (la plus ancienne par dossier) et reprises dues. */
  listDispatchable(): Promise<M6DispatchCandidate[]>;
}

/** Délai de base des reprises (1 min). */
export const M6_RETRY_BASE_MS = 60_000;

/**
 * Délai avant la reprise `attempt` (2 = première reprise) : 1 min, 4 min, 16 min.
 * Au-delà de {@link M6_MAX_TRANSPORT_RETRIES} reprises : `undefined` (échec définitif).
 */
export function retryDelayMs(attempt: number): number | undefined {
  const retry = attempt - 1;
  if (retry < 1 || retry > M6_MAX_TRANSPORT_RETRIES) return undefined;
  return M6_RETRY_BASE_MS * 4 ** (retry - 1);
}

/** Identifiant de tâche BullMQ idempotent (transmission × tentative). */
export function transmissionJobId(transmissionId: string, attempt: number): string {
  return `m6-tx-${transmissionId}-a${attempt}`;
}
