/**
 * Erreurs normalisées de BioVigil (M0 §7.1.1).
 *
 * Règle non négociable (`CLAUDE.md` §2) : le message d'une erreur ne contient jamais de PII.
 * Le message vaut le code ; le texte affiché vient de la clé i18n ; les détails ne portent que
 * des identifiants, des codes et des chemins.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { jsonValueSchema, type JsonValue } from './common.js';

/** Codes d'erreur normalisés. */
export const BIOVIGIL_ERROR_CODES = [
  /** Requête sans identité (aucune session valide) : 401 ; distinct de `REAUTH_REQUIRED`. */
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'VALIDATION',
  'REASON_REQUIRED',
  'INVALID_STATE',
  /** Réauthentification exigée par une signature électronique (`esign`) seulement. */
  'REAUTH_REQUIRED',
  'REAUTH_FAILED',
  'HASH_MISMATCH',
  'LOCKED',
  'RETENTION_HOLD',
  'TRANSFER_NOT_AUTHORIZED',
  'RULE_UNKNOWN',
] as const;

/** Code d'erreur normalisé. */
export type BiovigilErrorCode = (typeof BIOVIGIL_ERROR_CODES)[number];

/** Schéma d'un {@link BiovigilErrorCode}. */
export const biovigilErrorCodeSchema = z.enum(BIOVIGIL_ERROR_CODES);

/** Statut HTTP associé à chaque code d'erreur (filtre d'erreurs de l'API, lot M0-09). */
export const ERROR_HTTP_STATUS: Readonly<Record<BiovigilErrorCode, number>> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  VALIDATION: 400,
  REASON_REQUIRED: 400,
  INVALID_STATE: 409,
  REAUTH_REQUIRED: 401,
  REAUTH_FAILED: 401,
  HASH_MISMATCH: 409,
  LOCKED: 423,
  RETENTION_HOLD: 409,
  TRANSFER_NOT_AUTHORIZED: 403,
  RULE_UNKNOWN: 400,
};

/** Erreur métier de BioVigil ; le message vaut le code et ne contient jamais de PII. */
export class BiovigilError extends Error {
  /**
   * @param code code normalisé
   * @param i18nKey clé i18n du message affiché (FR/EN)
   * @param details détails techniques sans PII (identifiants, codes, chemins)
   */
  constructor(
    public code: BiovigilErrorCode,
    public i18nKey: string,
    public details?: Record<string, JsonValue>,
  ) {
    super(code);
    this.name = 'BiovigilError';
  }

  /** Statut HTTP correspondant au code. */
  get httpStatus(): number {
    return ERROR_HTTP_STATUS[this.code];
  }

  /** Corps de réponse REST normalisé. */
  toResponse(correlationId: string): ErrorResponse {
    return {
      error: {
        code: this.code,
        i18nKey: this.i18nKey,
        ...(this.details ? { details: this.details } : {}),
        correlationId,
      },
    };
  }
}

/** Vrai si la valeur est une {@link BiovigilError} (y compris d'une autre copie du paquet). */
export function isBiovigilError(value: unknown): value is BiovigilError {
  return (
    value instanceof BiovigilError ||
    (value instanceof Error &&
      value.name === 'BiovigilError' &&
      (BIOVIGIL_ERROR_CODES as readonly string[]).includes(value.message))
  );
}

/** Schéma du corps de réponse d'erreur REST (`/api/v1/**`). */
export const errorResponseSchema = z
  .object({
    error: z
      .object({
        code: biovigilErrorCodeSchema,
        i18nKey: z.string().min(1),
        details: z.record(z.string(), jsonValueSchema).optional(),
        correlationId: z.string().min(1),
      })
      .strict(),
  })
  .strict();

/** Corps de réponse d'erreur REST. */
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
