/**
 * Protection des renseignements personnels : chiffrement en enveloppe, masquage, index aveugles,
 * effacement cryptographique, et contrôle de communication hors Québec (M0 §7.1.12 ;
 * implémentation `packages/security` ; Loi 25, art. 17).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { countryCodeSchema } from './referentials.js';
import {
  isoDateSchema,
  uuidSchema,
  type EntityRef,
  type RequestContext,
  type UUID,
} from './common.js';

/** Finalité d'un déchiffrement (auditée `view_pii`). */
export const PII_DECRYPT_PURPOSES = ['display_unmasked', 'export', 'e2b_generation'] as const;
/** Finalité d'un déchiffrement. */
export type PiiDecryptPurpose = (typeof PII_DECRYPT_PURPOSES)[number];

/** Nature d'une valeur à masquer. */
export const PII_MASK_KINDS = ['name', 'initials', 'dob', 'contact'] as const;
/** Nature d'une valeur à masquer. */
export type PiiMaskKind = (typeof PII_MASK_KINDS)[number];

/** Durée d'un démasquage, en minutes (M0 §4.1). */
export const PII_UNMASK_DURATION_MINUTES = 15;

/** Chiffrement et masquage des PII. */
export interface PiiCrypto {
  encrypt(scope: EntityRef, plaintext: string): Promise<Uint8Array>;
  /** Audit `view_pii`. */
  decrypt(
    ctx: RequestContext,
    scope: EntityRef,
    ciphertext: Uint8Array,
    purpose: PiiDecryptPurpose,
  ): Promise<string>;
  mask(value: string, kind: PiiMaskKind): string;
  /** HMAC-SHA-256 d'une valeur normalisée. */
  blindIndex(value: string, field: string): string;
  /** Effacement cryptographique (destruction de la clé de données). */
  shred(ctx: RequestContext, scope: EntityRef, disposalId: UUID): Promise<void>;
}

/** Contrôle de toute communication de PII vers une organisation (Loi 25, art. 17). */
export interface TransferGuard {
  /** Lève `TRANSFER_NOT_AUTHORIZED` sans `DataTransferAuthorization` valide (EFVP + entente). */
  assertAllowed(
    ctx: RequestContext,
    input: { organizationId: UUID; containsPii: boolean; purpose: string },
  ): Promise<{ authorizationId?: UUID }>;
}

/** Entrée de création d'une autorisation de communication hors Québec (`DataTransferAuthorization`). */
export const dataTransferAuthorizationInputSchema = z
  .object({
    organizationId: uuidSchema,
    destinationCountry: countryCodeSchema,
    destinationProvince: z.string().max(3).optional(),
    purpose: z.string().min(1).max(500),
    efvpDocumentId: uuidSchema,
    agreementDocumentId: uuidSchema,
    /** Défaut : date du jour (HE). */
    validFrom: isoDateSchema.optional(),
    validTo: isoDateSchema.optional(),
  })
  .strict();
/** Entrée de création d'une autorisation de communication hors Québec. */
export type DataTransferAuthorizationInput = z.infer<typeof dataTransferAuthorizationInputSchema>;
