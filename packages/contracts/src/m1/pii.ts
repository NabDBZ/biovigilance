/**
 * Marquage des champs PII dans les DTO d'API de M1 et schémas élémentaires communs.
 *
 * Le socle ne prévoit pas encore de métadonnée PII sur les schémas Zod (demande de contrat
 * `docs/contract-requests/2026-11-28-m1-contrats.md`, point 3). En attendant, M1 marque chaque
 * champ PII par {@link pii} : la description du schéma commence par {@link PII_MARKER}, ce qui
 * se lit dans le document OpenAPI et se vérifie par {@link collectPiiPaths} (tests anti-PII de
 * l'API agrégée et des événements).
 *
 * Règles : un champ PII est chiffré au repos, masqué par défaut à l'écran (valeur
 * {@link maskedValueSchema} en sortie), exclu des journaux ; jamais dans une URL, une chaîne de
 * requête ou un événement.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { PII_MASK_KINDS } from '../security.js';

/** Préfixe de description d'un champ PII. */
export const PII_MARKER = '[PII]';

/** Marque un schéma comme PII (description `[PII] …`). */
export function pii<T extends z.ZodTypeAny>(schema: T, note?: string): T {
  return schema.describe(note ? `${PII_MARKER} ${note}` : PII_MARKER);
}

/** Vrai si le schéma (ou l'une de ses enveloppes) est marqué PII. */
export function isPiiSchema(schema: z.ZodTypeAny): boolean {
  let s: z.ZodTypeAny | undefined = schema;
  for (let i = 0; s && i < 10; i++) {
    if (s.description?.startsWith(PII_MARKER)) return true;
    if (s instanceof z.ZodOptional || s instanceof z.ZodNullable) s = s.unwrap() as z.ZodTypeAny;
    else if (s instanceof z.ZodDefault) s = s._def.innerType as z.ZodTypeAny;
    else if (s instanceof z.ZodEffects) s = s.innerType() as z.ZodTypeAny;
    else s = undefined;
  }
  return false;
}

function unwrap(schema: z.ZodTypeAny): z.ZodTypeAny {
  let s = schema;
  for (;;) {
    if (s instanceof z.ZodOptional || s instanceof z.ZodNullable) s = s.unwrap() as z.ZodTypeAny;
    else if (s instanceof z.ZodDefault) s = s._def.innerType as z.ZodTypeAny;
    else if (s instanceof z.ZodEffects) s = s.innerType() as z.ZodTypeAny;
    else if (s instanceof z.ZodReadonly) s = s._def.innerType as z.ZodTypeAny;
    else return s;
  }
}

/** Chemins (`$.a.b[]`) des champs marqués PII dans un schéma. */
export function collectPiiPaths(schema: z.ZodTypeAny, path = '$'): string[] {
  if (isPiiSchema(schema)) return [path];
  const s = unwrap(schema);
  if (s instanceof z.ZodObject) {
    return Object.entries(s.shape as Record<string, z.ZodTypeAny>).flatMap(([k, v]) =>
      collectPiiPaths(v, `${path}.${k}`),
    );
  }
  if (s instanceof z.ZodArray) return collectPiiPaths(s.element as z.ZodTypeAny, `${path}[]`);
  if (s instanceof z.ZodUnion || s instanceof z.ZodDiscriminatedUnion) {
    return (s.options as z.ZodTypeAny[]).flatMap((o) => collectPiiPaths(o, path));
  }
  if (s instanceof z.ZodRecord)
    return collectPiiPaths(s._def.valueType as z.ZodTypeAny, `${path}{}`);
  return [];
}

/** Valeur PII masquée renvoyée par défaut par l'API (démasquage motivé et audité). */
export const maskedValueSchema = z
  .object({ masked: z.literal(true), kind: z.enum(PII_MASK_KINDS).optional() })
  .strict();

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
