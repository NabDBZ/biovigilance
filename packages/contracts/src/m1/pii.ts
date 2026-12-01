/**
 * Marquage des champs PII dans les DTO d'API de M1 et schémas élémentaires communs.
 *
 * La métadonnée PII vit dans le socle (`packages/contracts/src/pii.ts`, M0-59b) : ce fichier la
 * réexporte ({@link pii}, {@link isPiiSchema}, {@link collectPiiPaths}, {@link maskedValueSchema},
 * {@link PII_MARKER}) et y ajoute les aides propres à M1 (textes PII en entrée et en sortie).
 *
 * Règles : un champ PII est chiffré au repos, masqué par défaut à l'écran (valeur
 * {@link maskedValueSchema} en sortie), exclu des journaux ; jamais dans une URL, une chaîne de
 * requête ou un événement.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { maskedValueSchema, pii } from '../pii.js';

export { PII_MARKER, collectPiiPaths, isPiiSchema, maskedValueSchema, pii } from '../pii.js';

/** Texte PII en entrée (ex. nom du déclarant). */
export const piiTextInput = (max = 500, note?: string) =>
  pii(z.string().trim().min(1).max(max), note);

/** Texte PII en sortie : valeur en clair (après démasquage) ou valeur masquée. */
export const piiTextOutput = (max = 500, note?: string) =>
  pii(z.union([z.string().max(max), maskedValueSchema]), note);

// ───────────────────────────── Schémas élémentaires ─────────────────────────────

/** Numéro d'intake `BIO-INT-AAAA-NNNNNN`. */
export const intakeNumberSchema = z.string().regex(/^BIO-INT-\d{4}-\d{6}$/);
/** Numéro de cas `BIO-ICSR-AAAA-NNNNNN` (REQ-M1-037). */
export const caseNumberSchema = z.string().regex(/^BIO-ICSR-\d{4}-\d{6}$/);
/** Numéro de version d'un cas (1, 2, 3…). */
export const versionNoSchema = z.number().int().positive();
/** Numéro de version en paramètre de chemin. */
export const versionNoParamSchema = z.coerce.number().int().positive();
/** Version MedDRA (ex. `29.1`). */
export const meddraVersionSchema = z.string().regex(/^\d{1,2}\.\d$/, 'version MedDRA attendue');
/** Code MedDRA (LLT, PT, HLT, HLGT, SOC, SMQ : 8 chiffres). */
export const meddraCodeSchema = z.number().int().min(10000000).max(99999999);
/** Date partielle ISO (`AAAA`, `AAAA-MM`, `AAAA-MM-JJ`). */
export const partialDateSchema = z
  .string()
  .regex(/^\d{4}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$/, 'date partielle attendue');
/** Langue ISO 639-2 (ex. `fre`, `eng`). */
export const iso639_2Schema = z.string().regex(/^[a-z]{3}$/);
/** Profil de message (ex. `hc-cv-r2@1.0`, `ich-r3@1.11`, `hc-cv-r2@draft`). */
export const messageProfileSchema = z.string().regex(/^[a-z0-9-]+@[0-9a-z.]+$/);
/** Code court (critère, motif) en `snake_case`. */
export const shortCodeSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]*$/)
  .max(64);
/** Numéro de lot de fabrication (non PII). */
export const batchLotSchema = z.string().trim().min(1).max(64);

/** Terme MedDRA codé (LLT et PT dérivé). */
export const meddraCodedTermSchema = z
  .object({
    meddraVersion: meddraVersionSchema,
    lltCode: meddraCodeSchema,
    ptCode: meddraCodeSchema.optional(),
    primarySocCode: meddraCodeSchema.optional(),
  })
  .strict();

/** PT avec SOC primaire et version (API agrégée). */
export const ptRefSchema = z
  .object({
    ptCode: meddraCodeSchema,
    socCode: meddraCodeSchema,
    meddraVersion: meddraVersionSchema,
  })
  .strict();
