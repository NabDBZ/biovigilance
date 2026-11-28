/**
 * Signatures électroniques (M0 §7.1.5 ; implémentation `packages/esign`).
 *
 * Deux étapes : `createChallenge` fige le hachage de la cible et renvoie l'URL de
 * réauthentification OIDC (`prompt=login` + MFA) ; `sign` consomme le défi avec le jeton OIDC
 * frais (`auth_time` ≤ 120 s). BioVigil ne détient aucun mot de passe.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  bilingualTextSchema,
  entityRefSchema,
  isoInstantSchema,
  jsonValueSchema,
  sha256HexSchema,
  uuidSchema,
  type EntityRef,
  type IsoInstant,
  type JsonValue,
  type RequestContext,
  type TxClient,
  type UUID,
} from './common.js';

/** Significations d'une signature. */
export const SIGNATURE_MEANINGS = ['authored', 'reviewed', 'approved', 'submitted'] as const;
/** Signification d'une signature. */
export type SignatureMeaning = (typeof SIGNATURE_MEANINGS)[number];
/** Schéma d'une {@link SignatureMeaning}. */
export const signatureMeaningSchema = z.enum(SIGNATURE_MEANINGS);

/** Âge maximal de l'authentification OIDC accepté pour signer, en secondes. */
export const ESIGN_MAX_AUTH_AGE_SECONDS = 120;

/** Cible d'une signature : une version de document, ou un instantané d'entité canonicalisé par M0. */
export type SignatureTarget =
  | { kind: 'document_version'; documentVersionId: UUID }
  /** M0 canonicalise, chiffre les PII et hache l'instantané (calculé côté serveur). */
  | { kind: 'entity_snapshot'; entity: EntityRef; snapshot: JsonValue };

/** Schéma d'une {@link SignatureTarget}. */
export const signatureTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('document_version'), documentVersionId: uuidSchema }).strict(),
  z
    .object({
      kind: z.literal('entity_snapshot'),
      entity: entityRefSchema,
      snapshot: jsonValueSchema,
    })
    .strict(),
]);

/** Défi de signature (usage unique). */
export interface SignatureChallenge {
  challengeId: UUID;
  targetHash: string;
  meaning: SignatureMeaning;
  /** Énoncé de la signification affiché au signataire. */
  statement: { fr: string; en: string };
  expiresAt: IsoInstant;
  reauthUrl: string;
}

/** Schéma d'un {@link SignatureChallenge}. */
export const signatureChallengeSchema = z
  .object({
    challengeId: uuidSchema,
    targetHash: sha256HexSchema,
    meaning: signatureMeaningSchema,
    statement: bilingualTextSchema,
    expiresAt: isoInstantSchema,
    reauthUrl: z.string().url(),
  })
  .strict();

/** Format compact d'un jeton OIDC (JWT). */
export const idTokenSchema = z
  .string()
  .max(16384)
  .regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/, 'jeton OIDC compact attendu');

/** Entrée de `EsignService.createChallenge`. */
export interface CreateChallengeInput {
  target: SignatureTarget;
  meaning: SignatureMeaning;
  stepId?: UUID;
}

/** Schéma d'un {@link CreateChallengeInput}. */
export const createChallengeInputSchema = z
  .object({
    target: signatureTargetSchema,
    meaning: signatureMeaningSchema,
    stepId: uuidSchema.optional(),
  })
  .strict();

/** Entrée de `EsignService.sign`. */
export interface SignInput {
  challengeId: UUID;
  idToken: string;
  reason?: string;
}

/** Schéma d'un {@link SignInput}. */
export const signInputSchema = z
  .object({
    challengeId: uuidSchema,
    idToken: idTokenSchema,
    reason: z.string().max(2000).optional(),
  })
  .strict();

/** Vue d'une signature apposée. */
export interface SignatureView {
  id: UUID;
  signerUserId: UUID;
  signerPrintedName: string;
  signerTitle?: string;
  meaning: SignatureMeaning;
  statement: { fr: string; en: string };
  signedAt: IsoInstant;
  signedHash: string;
  reason?: string;
  invalidatedAt?: IsoInstant;
}

/** Schéma d'une {@link SignatureView}. */
export const signatureViewSchema = z
  .object({
    id: uuidSchema,
    signerUserId: uuidSchema,
    signerPrintedName: z.string(),
    signerTitle: z.string().optional(),
    meaning: signatureMeaningSchema,
    statement: bilingualTextSchema,
    signedAt: isoInstantSchema,
    signedHash: sha256HexSchema,
    reason: z.string().optional(),
    invalidatedAt: isoInstantSchema.optional(),
  })
  .strict();

/** Résultat de la vérification d'une signature. */
export interface SignatureVerification {
  valid: boolean;
  hashMatches: boolean;
  auditChainOk: boolean;
  signer: string;
  signedAt: IsoInstant;
}

/** Schéma d'une {@link SignatureVerification}. */
export const signatureVerificationSchema = z
  .object({
    valid: z.boolean(),
    hashMatches: z.boolean(),
    auditChainOk: z.boolean(),
    signer: z.string(),
    signedAt: isoInstantSchema,
  })
  .strict();

/** Service de signature électronique. */
export interface EsignService {
  /** Étape 1 : prépare le défi (hachage figé de la cible) et l'URL de réauthentification OIDC (prompt=login + MFA). */
  createChallenge(ctx: RequestContext, input: CreateChallengeInput): Promise<SignatureChallenge>;
  /** Étape 2 : consomme le défi après retour de l'IdP ; vérifie nonce, auth_time ≤ 120 s, MFA, identité, hachage inchangé. */
  sign(ctx: RequestContext, input: SignInput): Promise<SignatureView>;
  verify(signatureId: UUID): Promise<SignatureVerification>;
  listForTarget(target: { documentVersionId?: UUID; snapshotId?: UUID }): Promise<SignatureView[]>;
  /** Invalide les signatures d'une version encore `in_review` (rejet ou modification) ; interdit après l'état `signed`. */
  invalidateForVersion(
    ctx: RequestContext & { tx: TxClient },
    documentVersionId: UUID,
    reason: string,
  ): Promise<number>;
}
