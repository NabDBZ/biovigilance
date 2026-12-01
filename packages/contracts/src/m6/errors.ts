/**
 * Erreurs typées de l'API M6 : chaque motif métier (`reason`) se projette sur un code normalisé
 * du socle (`BiovigilErrorCode`, M0 §7.1.1) et sur une clé i18n. Les détails ne portent que des
 * identifiants et des codes (jamais de PII ni de contenu E2B).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { jsonValueSchema } from '../common.js';
import { biovigilErrorCodeSchema, type BiovigilErrorCode } from '../errors.js';

/** Motifs d'erreur de l'API M6 et leur code normalisé. */
export const M6_ERROR_REASONS = {
  /** Même `sourceModule` + `sourceRef` déjà reçu avec un contenu différent (INT-02). */
  IDEMPOTENCY_CONFLICT: 'CONFLICT',
  /** Le compte de service appelant n'appartient pas au `sourceModule` déclaré. */
  SOURCE_MODULE_MISMATCH: 'FORBIDDEN',
  /** Version de document inconnue. */
  DOCUMENT_VERSION_NOT_FOUND: 'NOT_FOUND',
  /** Version de document non signée ou non figée (`approved`/`signed` exigé). */
  DOCUMENT_VERSION_NOT_SIGNED: 'INVALID_STATE',
  /** Échéance amont inconnue. */
  DEADLINE_NOT_FOUND: 'NOT_FOUND',
  /** L'échéance amont n'appartient pas au module source (INT-03). */
  DEADLINE_NOT_OWNED: 'FORBIDDEN',
  /** Échéance amont déjà close (`met`, `waived`, `superseded`). */
  DEADLINE_CLOSED: 'INVALID_STATE',
  /** Dossier inconnu. */
  DOSSIER_NOT_FOUND: 'NOT_FOUND',
  /** Numéro de dossier déjà enregistré. */
  DOSSIER_CODE_TAKEN: 'CONFLICT',
  /** Canal non permis pour l'autorité (ex. courriel vers Canada Vigilance, REQ-M6-024). */
  CHANNEL_NOT_ALLOWED: 'VALIDATION',
  /** Canal non configuré ou désactivé (`M6ChannelConfig.enabled = false`). */
  CHANNEL_DISABLED: 'INVALID_STATE',
  /** Barrière du mode direct non levée (§11.1) ; `details.missing` liste les conditions. */
  DIRECT_MODE_BLOCKED: 'INVALID_STATE',
  /** Signature `submitted` d'une autre source pour une `Submission` non E2B (INT-04). */
  SUBMITTED_SIGNATURE_NOT_ALLOWED: 'VALIDATION',
  /** Une signature `submitted` existe déjà pour la `Submission` (INT-04). */
  SUBMISSION_ALREADY_SIGNED: 'CONFLICT',
  /** Soumission inconnue. */
  SUBMISSION_NOT_FOUND: 'NOT_FOUND',
  /** Paquet inconnu. */
  PACKAGE_NOT_FOUND: 'NOT_FOUND',
  /** Paquet signé : immuable (WORM). */
  PACKAGE_LOCKED: 'LOCKED',
  /** Transition de paquet invalide (ex. signer un paquet non `validated`). */
  PACKAGE_INVALID_STATE: 'INVALID_STATE',
  /** Constats de gravité `error` non résolus : la signature est bloquée. */
  VALIDATION_ERRORS_PENDING: 'INVALID_STATE',
  /** Avertissements non acceptés (justification `regulatory_affairs` exigée). */
  WARNINGS_NOT_ACCEPTED: 'INVALID_STATE',
  /** Seul un avertissement peut être accepté. */
  FINDING_NOT_ACCEPTABLE: 'INVALID_STATE',
  /** Le fichier XML REP ne passe pas le schéma ou les règles I06, I09, I10, I11. */
  REP_XML_INVALID: 'VALIDATION',
  /** SHA-256 recalculé différent du manifeste signé (REQ-M6-037). */
  PACKAGE_HASH_MISMATCH: 'HASH_MISMATCH',
  /** Une transaction est déjà en vol pour ce dossier (REQ-M6-010). */
  DOSSIER_TRANSMISSION_IN_FLIGHT: 'CONFLICT',
  /** Transmission inconnue. */
  TRANSMISSION_NOT_FOUND: 'NOT_FOUND',
  /** Transition de transmission invalide (§3.3). */
  TRANSMISSION_INVALID_STATE: 'INVALID_STATE',
  /** Renvoi refusé : pas de renvoi automatique après MDN (REQ-M6-011). */
  RESEND_NOT_ALLOWED: 'INVALID_STATE',
  /** Accusé inconnu. */
  ACKNOWLEDGEMENT_NOT_FOUND: 'NOT_FOUND',
  /** Accusé déjà rapproché d'une autre transmission. */
  ACKNOWLEDGEMENT_ALREADY_MATCHED: 'CONFLICT',
  /** Certificat non conforme (X.509 v3, Issuer/Subject complets, validité 1 à 3 ans, REQ-M6-005). */
  CERTIFICATE_INVALID: 'VALIDATION',
  /** Empreinte de certificat déjà enregistrée. */
  CERTIFICATE_DUPLICATE: 'CONFLICT',
  /** Panne inconnue ou déjà close. */
  OUTAGE_INVALID_STATE: 'INVALID_STATE',
  /** Le canal de repli est identique au canal en panne ou non permis. */
  FALLBACK_CHANNEL_INVALID: 'VALIDATION',
  /** Signature d'un envoi au BSC sans `qp_rsd` (§4). */
  SIGNER_NOT_AUTHORIZED: 'FORBIDDEN',
  /** Message AS2 entrant non signé ou signature invalide. */
  AS2_SIGNATURE_INVALID: 'VALIDATION',
  /** Profil de l'entreprise absent (données de départ non chargées). */
  COMPANY_PROFILE_NOT_FOUND: 'NOT_FOUND',
  /** Contact inconnu ou supprimé. */
  CONTACT_NOT_FOUND: 'NOT_FOUND',
  /** Demande de numéro de dossier inconnue. */
  DOSSIER_ID_REQUEST_NOT_FOUND: 'NOT_FOUND',
  /** Demande de numéro de dossier plus de 8 semaines avant le dépôt prévu (REQ-M6-016). */
  DOSSIER_ID_REQUEST_TOO_EARLY: 'VALIDATION',
  /** Constat de validation inconnu. */
  FINDING_NOT_FOUND: 'NOT_FOUND',
  /** Destinataires du canal non configurés (vides par défaut ; aucune adresse réelle préréglée). */
  RECIPIENTS_NOT_CONFIGURED: 'INVALID_STATE',
  /** Rapprochement inconnu. */
  RECONCILIATION_NOT_FOUND: 'NOT_FOUND',
  /** Rapprochement déjà revu. */
  RECONCILIATION_ALREADY_REVIEWED: 'CONFLICT',
  /** Preuve de portail sans numéro de confirmation valide (REQ-M6-029). */
  CONFIRMATION_NUMBER_REQUIRED: 'VALIDATION',
  /** Envoi par télécopieur sans rapport de transmission (REQ-M6-024). */
  FAX_REPORT_REQUIRED: 'VALIDATION',
  /** Démarche externe inconnue (données de départ non chargées). */
  ENROLLMENT_NOT_FOUND: 'NOT_FOUND',
  /** Panne inconnue. */
  OUTAGE_NOT_FOUND: 'NOT_FOUND',
} as const satisfies Record<string, BiovigilErrorCode>;

/** Motif d'erreur de l'API M6. */
export type M6ErrorReason = keyof typeof M6_ERROR_REASONS;

/** Liste des motifs d'erreur. */
export const M6_ERROR_REASON_CODES = Object.keys(M6_ERROR_REASONS) as [
  M6ErrorReason,
  ...M6ErrorReason[],
];

/** Schéma d'un {@link M6ErrorReason}. */
export const m6ErrorReasonSchema = z.enum(M6_ERROR_REASON_CODES);

/** Clé i18n d'un motif d'erreur (`m6.errors.<reason>`). */
export function m6ErrorI18nKey(reason: M6ErrorReason): string {
  return `m6.errors.${reason.toLowerCase()}`;
}

/** Détails d'une erreur M6 : `reason` obligatoire, puis identifiants et codes seulement. */
export const m6ErrorDetailsSchema = z
  .object({ reason: m6ErrorReasonSchema })
  .catchall(jsonValueSchema);

/** Corps de réponse d'erreur de l'API M6 (forme `ErrorResponse` du socle, `reason` typé). */
export const m6ErrorResponseSchema = z
  .object({
    error: z
      .object({
        code: biovigilErrorCodeSchema,
        i18nKey: z.string().min(1),
        details: m6ErrorDetailsSchema,
        correlationId: z.string().min(1),
      })
      .strict()
      .refine((e) => M6_ERROR_REASONS[e.details.reason] === e.code, {
        message: 'le code doit correspondre au motif (M6_ERROR_REASONS)',
        path: ['code'],
      }),
  })
  .strict();
/** Corps de réponse d'erreur de l'API M6. */
export type M6ErrorResponse = z.infer<typeof m6ErrorResponseSchema>;
