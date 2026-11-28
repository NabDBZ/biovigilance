/** Sections E (réactions), F (examens), G (produits) et H (récit). */
import { z } from 'zod';
import { CodeSchema } from './case-c.js';
import {
  CountrySchema,
  Hl7TsSchema,
  LocalRefSchema,
  MeddraTermSchema,
  QuantitySchema,
  TextSchema,
  nf,
} from './common.js';

/** Langue ISO 639-2 (ex. `eng`, `fre`). */
export const LanguageSchema = z.string().regex(/^[a-z]{3}$/, 'langue ISO 639-2');

/**
 * E.i.3.2a-f : chaque critère est `true` ou absent. Absent est émis en nullFlavor `NI`
 * (réaction non grave : tous à NI, §10.1).
 */
export const SeriousnessSchema = z
  .object({
    death: z.literal(true).optional(), // E.i.3.2a
    lifeThreatening: z.literal(true).optional(), // E.i.3.2b
    hospitalisation: z.literal(true).optional(), // E.i.3.2c
    disabling: z.literal(true).optional(), // E.i.3.2d
    congenitalAnomaly: z.literal(true).optional(), // E.i.3.2e
    otherMedicallyImportant: z.literal(true).optional(), // E.i.3.2f
  })
  .strict();
export type Seriousness = z.infer<typeof SeriousnessSchema>;
export const SERIOUSNESS_KEYS = [
  'death',
  'lifeThreatening',
  'hospitalisation',
  'disabling',
  'congenitalAnomaly',
  'otherMedicallyImportant',
] as const satisfies readonly (keyof Seriousness)[];

export const ReactionSchema = z
  .object({
    id: LocalRefSchema, // référence interne (G.k.9.i.1)
    primarySourceReaction: TextSchema, // E.i.1.1a (mot pour mot, REQ-M1-021)
    primarySourceLanguage: LanguageSchema.optional(), // E.i.1.1b
    translation: TextSchema.optional(), // E.i.1.2
    term: MeddraTermSchema, // E.i.2.1a/b (LLT)
    termHighlighted: CodeSchema.optional(), // E.i.3.1
    seriousness: SeriousnessSchema.default({}), // E.i.3.2a-f
    startDate: nf(Hl7TsSchema).optional(), // E.i.4
    endDate: nf(Hl7TsSchema).optional(), // E.i.5
    duration: QuantitySchema.optional(), // E.i.6a/b
    outcome: CodeSchema, // E.i.7
    medicallyConfirmed: z.boolean().optional(), // E.i.8
    country: CountrySchema.optional(), // E.i.9
  })
  .strict();
export type Reaction = z.infer<typeof ReactionSchema>;

export const TestSchema = z
  .object({
    date: nf(Hl7TsSchema).optional(), // F.r.1
    name: TextSchema, // F.r.2.1
    term: MeddraTermSchema.optional(), // F.r.2.2a/b
    resultCode: CodeSchema.optional(), // F.r.3.1
    resultValue: z.number().optional(), // F.r.3.2
    resultUnit: TextSchema.optional(), // F.r.3.3
    resultText: TextSchema.optional(), // F.r.3.4
    normalLow: TextSchema.optional(), // F.r.4
    normalHigh: TextSchema.optional(), // F.r.5
    comments: TextSchema.optional(), // F.r.6
    moreInformationAvailable: z.boolean().optional(), // F.r.7
  })
  .strict();
export type Test = z.infer<typeof TestSchema>;

export const SubstanceSchema = z
  .object({
    name: TextSchema, // G.k.2.3.r.1
    termId: TextSchema.optional(), // G.k.2.3.r.2a/b
    strength: QuantitySchema.optional(), // G.k.2.3.r.3a/b
  })
  .strict();

export const DosageSchema = z
  .object({
    dose: QuantitySchema.optional(), // G.k.4.r.1a/b
    numberOfUnitsInInterval: z.number().optional(), // G.k.4.r.2
    intervalUnit: TextSchema.optional(), // G.k.4.r.3 (UCUM, ex. d)
    startDate: nf(Hl7TsSchema).optional(), // G.k.4.r.4
    endDate: nf(Hl7TsSchema).optional(), // G.k.4.r.5
    duration: QuantitySchema.optional(), // G.k.4.r.6a/b
    batchNumber: TextSchema.optional(), // G.k.4.r.7
    dosageText: TextSchema.optional(), // G.k.4.r.8
    doseFormText: TextSchema.optional(), // G.k.4.r.9.1
    doseFormTermId: TextSchema.optional(), // G.k.4.r.9.2a/b (EDQM, Q-12 : désactivé par défaut)
    routeText: TextSchema.optional(), // G.k.4.r.10.1
    routeTermId: TextSchema.optional(), // G.k.4.r.10.2a/b (EDQM, Q-12)
  })
  .strict();
export type Dosage = z.infer<typeof DosageSchema>;

export const CausalitySchema = z
  .object({
    source: TextSchema, // G.k.9.i.2.r.1
    method: TextSchema, // G.k.9.i.2.r.2
    result: TextSchema, // G.k.9.i.2.r.3
  })
  .strict();

export const DrugReactionAssessmentSchema = z
  .object({
    reactionId: LocalRefSchema, // G.k.9.i.1
    onsetFromStart: QuantitySchema.optional(), // G.k.9.i.3.1a/b
    onsetFromLastDose: QuantitySchema.optional(), // G.k.9.i.3.2a/b
    recurrence: CodeSchema.optional(), // G.k.9.i.4
    causality: z.array(CausalitySchema).default([]), // G.k.9.i.2.r
  })
  .strict();

export const DrugSchema = z
  .object({
    id: LocalRefSchema,
    role: CodeSchema, // G.k.1
    nameAsReported: TextSchema, // G.k.2.2
    substances: z.array(SubstanceSchema).default([]), // G.k.2.3.r
    countryObtained: CountrySchema.optional(), // G.k.2.4
    authorisationNumber: TextSchema.optional(), // G.k.3.1 (DIN)
    authorisationCountry: CountrySchema.optional(), // G.k.3.2
    mahName: TextSchema.optional(), // G.k.3.3
    dosages: z.array(DosageSchema).default([]), // G.k.4.r
    cumulativeDose: QuantitySchema.optional(), // G.k.5a/b
    gestationAtExposure: QuantitySchema.optional(), // G.k.6a/b
    indications: z
      .array(z.object({ text: TextSchema.optional(), term: MeddraTermSchema.optional() }).strict())
      .default([]), // G.k.7.r
    actionTaken: CodeSchema.optional(), // G.k.8
    reactionAssessments: z.array(DrugReactionAssessmentSchema).default([]), // G.k.9.i
    additionalInfoCodes: z.array(CodeSchema).default([]), // G.k.10.r
    additionalInfoText: TextSchema.optional(), // G.k.11
  })
  .strict();
export type Drug = z.infer<typeof DrugSchema>;

export const NarrativeSectionSchema = z
  .object({
    narrative: z.string(), // H.1 (obligatoire et non vide : règle BV-R3-H1)
    reporterComments: TextSchema.optional(), // H.2
    senderDiagnoses: z.array(MeddraTermSchema).default([]), // H.3.r
    senderComments: TextSchema.optional(), // H.4
    summaries: z
      .array(z.object({ text: TextSchema, language: LanguageSchema }).strict())
      .default([]), // H.5.r (ex. résumé en français, QO-08)
  })
  .strict();
export type NarrativeSection = z.infer<typeof NarrativeSectionSchema>;
