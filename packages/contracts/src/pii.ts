/**
 * Métadonnée PII sur les schémas Zod des DTO d'API (décision M1-contrats §3, M0-59b).
 *
 * Un champ PII est marqué par {@link pii} : la description du schéma commence par
 * {@link PII_MARKER}. Le marquage se lit dans le document OpenAPI (description, et extension
 * `x-biovigil-pii: true` ajoutée par `@biovigil/contracts/openapi`) et se vérifie par
 * {@link collectPiiPaths} (contrôles anti-PII des API agrégées et des événements de tous les
 * modules).
 *
 * Règles (`CLAUDE.md` §2) : un champ PII est chiffré au repos, masqué par défaut à l'écran (valeur
 * {@link maskedValueSchema} en sortie), exclu des journaux ; jamais dans une URL, une chaîne de
 * requête ou une charge utile d'événement.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { PII_MASK_KINDS } from './security.js';

/** Préfixe de description d'un champ PII. */
export const PII_MARKER = '[PII]';

/** Extension OpenAPI posée sur les schémas marqués PII. */
export const PII_OPENAPI_EXTENSION = 'x-biovigil-pii';

/** Marque un schéma comme PII (description `[PII] …`). */
export function pii<T extends z.ZodTypeAny>(schema: T, note?: string): T {
  return schema.describe(note ? `${PII_MARKER} ${note}` : PII_MARKER);
}

/** Vrai si une description de schéma (Zod ou OpenAPI) porte le marqueur PII. */
export function isPiiDescription(description: string | undefined): boolean {
  return description?.startsWith(PII_MARKER) ?? false;
}

function unwrapOnce(s: z.ZodTypeAny): z.ZodTypeAny | undefined {
  if (s instanceof z.ZodOptional || s instanceof z.ZodNullable) return s.unwrap() as z.ZodTypeAny;
  if (s instanceof z.ZodDefault) return s._def.innerType as z.ZodTypeAny;
  if (s instanceof z.ZodEffects) return s.innerType() as z.ZodTypeAny;
  if (s instanceof z.ZodReadonly) return s._def.innerType as z.ZodTypeAny;
  return undefined;
}

/** Vrai si le schéma (ou l'une de ses enveloppes : optionnel, nul, défaut, effet) est marqué PII. */
export function isPiiSchema(schema: z.ZodTypeAny): boolean {
  let s: z.ZodTypeAny | undefined = schema;
  for (let i = 0; s && i < 10; i++) {
    if (isPiiDescription(s.description)) return true;
    s = unwrapOnce(s);
  }
  return false;
}

function unwrap(schema: z.ZodTypeAny): z.ZodTypeAny {
  let s = schema;
  for (let next = unwrapOnce(s); next; next = unwrapOnce(s)) s = next;
  return s;
}

/**
 * Chemins (`$.a.b`, `$.list[]`, `$.map{}`) des champs marqués PII dans un schéma (objets,
 * tableaux, unions, enregistrements ; enveloppes traversées).
 */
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
  if (s instanceof z.ZodRecord) {
    return collectPiiPaths(s._def.valueType as z.ZodTypeAny, `${path}{}`);
  }
  return [];
}

/** Valeur PII masquée renvoyée par défaut par une API (démasquage motivé et audité). */
export const maskedValueSchema = z
  .object({ masked: z.literal(true), kind: z.enum(PII_MASK_KINDS).optional() })
  .strict();
/** Valeur PII masquée. */
export type MaskedValue = z.infer<typeof maskedValueSchema>;
