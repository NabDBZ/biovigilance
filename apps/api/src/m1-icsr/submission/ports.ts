/**
 * Ports de l'orchestration de soumission (lot M1-27) : appel synchrone à M6 (INT-02), dépôt du
 * XML (WORM) et lecture des accusés déposés par M6. Implémentations : HTTP (production), en
 * processus (banc d'essai), en mémoire (tests).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import type { M6CreateSubmissionBody, M6CreateSubmissionResponse } from '@biovigil/contracts/m6';

/** Réponse de `POST /api/v1/m6/submissions`. */
export interface M6CreateResult {
  status: number;
  body: M6CreateSubmissionResponse;
}

/** Client de M6 (compte de service de M1, `svc_m1_icsr`). */
export interface M6SubmissionClient {
  /** `POST /api/v1/m6/submissions` (synchrone, idempotent sur `sourceModule` + `sourceRef`). */
  create(body: M6CreateSubmissionBody): Promise<M6CreateResult>;
  /**
   * Bac à sable seulement : remet la soumission au canal CVP du simulateur. Absent hors bac à
   * sable (M6 garde la barrière du mode direct, §11.1).
   */
  sendSandbox?(submissionId: UUID): Promise<void>;
}

/** Fichier XML déposé (stockage WORM + version de document remise à M6). */
export interface DepositedMessage {
  attachmentId: UUID;
  documentVersionId: UUID;
  sha256: string;
}

/** Dépôt du XML d'un message. */
export interface MessageDocumentSink {
  deposit(
    ctx: RequestContext,
    input: { bytes: Uint8Array; filename: string; title: string; messageId: UUID },
  ): Promise<DepositedMessage>;
}

/**
 * Lecture du contenu d'un ACK : par `GET /api/v1/m6/acks/{ackId}/content` (contenu déchiffré,
 * compte de service de M1) quand `ackId` est connu, sinon le fichier déposé.
 */
export interface AckFileReader {
  read(ctx: RequestContext, ref: { ackId?: UUID; fileId: UUID }): Promise<string>;
}
