/**
 * Types de base du modèle canonique E2B de BioVigil.
 *
 * Le modèle canonique suit la numérotation des éléments de données de l'ICH E2B(R3)
 * (N, C, D, E, F, G, H, ACK) ; chaque champ porte en commentaire l'identifiant de l'élément.
 * Il est indépendant de la syntaxe (HL7 v3 pour R3, DTD ICSR 2.1 pour R2).
 */
import { z } from 'zod';

/**
 * Valeurs nullFlavor HL7 utilisées par l'E2B(R3). Les valeurs admises pour CHAQUE élément
 * viennent de l'IG E2B(R3) ; ce paquet ne les restreint pas élément par élément tant que
 * le package ICH n'est pas chargé (voir `codelists`).
 */
export const NULL_FLAVORS = ['NI', 'MSK', 'UNK', 'NA', 'ASKU', 'NASK', 'NINF', 'PINF'] as const;
export const NullFlavorSchema = z.enum(NULL_FLAVORS);
export type NullFlavor = z.infer<typeof NullFlavorSchema>;

export const NullFlavoredSchema = z.object({ nullFlavor: NullFlavorSchema }).strict();
export type NullFlavored = z.infer<typeof NullFlavoredSchema>;

/** Valeur ou nullFlavor (ex. nom masqué : `{ nullFlavor: 'MSK' }`). */
export function nf<T extends z.ZodTypeAny>(schema: T) {
  return z.union([schema, NullFlavoredSchema]);
}

export function isNullFlavored(v: unknown): v is NullFlavored {
  return typeof v === 'object' && v !== null && 'nullFlavor' in v;
}

/**
 * Horodatage HL7 TS : `AAAA[MM[JJ[hh[mm[ss]]]]][±hhmm]`. Les dates partielles sont permises
 * (E.i.4, G.k.4.r.4…). Le fuseau est obligatoire dès que l'heure est présente (§10.1 : « format
 * HL7 TS avec fuseau »).
 */
export const HL7_TS_PATTERN =
  /^\d{4}(\d{2}(\d{2}(\d{2}(\d{2}(\d{2}(\.\d{1,4})?)?)?)?)?)?([+-]\d{4})?$/;
export const Hl7TsSchema = z
  .string()
  .regex(HL7_TS_PATTERN, 'horodatage HL7 TS invalide')
  .refine((v) => v.length <= 8 || /[+-]\d{4}$/.test(v), {
    message: "fuseau horaire requis lorsque l'heure est présente",
  });
export type Hl7Ts = z.infer<typeof Hl7TsSchema>;

/** Code pays ISO 3166-1 alpha-2 (ex. CA, US). */
export const CountrySchema = z.string().regex(/^[A-Z]{2}$/, 'code pays ISO 3166-1 alpha-2');

/** Terme MedDRA : version (ex. 29.1) et code LLT à 8 chiffres. */
export const MeddraTermSchema = z
  .object({
    version: z.string().regex(/^\d{1,2}\.\d$/, 'version MedDRA (ex. 29.1)'),
    code: z.string().regex(/^\d{8}$/, 'code MedDRA à 8 chiffres'),
  })
  .strict();
export type MeddraTerm = z.infer<typeof MeddraTermSchema>;

/** Quantité physique ; `unit` est une unité UCUM en R3 (ex. `a`, `mo`, `kg`, `mg`). */
export const QuantitySchema = z.object({ value: z.number(), unit: z.string().min(1) }).strict();
export type Quantity = z.infer<typeof QuantitySchema>;

/** Pièce jointe encodée en base64 (C.1.6.1.r.2, C.4.r.2) — R3 seulement. */
export const AttachmentSchema = z
  .object({
    mediaType: z.string().min(1),
    base64: z.string().regex(/^[A-Za-z0-9+/=\s]*$/, 'base64 invalide'),
  })
  .strict();
export type Attachment = z.infer<typeof AttachmentSchema>;

/** Texte libre limité (les longueurs exactes de l'IG sont contrôlées par la XSD). */
export const TextSchema = z.string().min(1);

/** Identifiant interne de référence (relie G.k.9.i aux réactions et aux produits). */
export const LocalRefSchema = z.string().regex(/^[A-Za-z0-9._-]{1,64}$/);
