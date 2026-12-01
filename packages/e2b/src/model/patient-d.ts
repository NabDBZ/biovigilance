/** Section D — Patient. Les champs identifiants sont des PII : données synthétiques en test. */
import { z } from 'zod';
import { CodeSchema } from './case-c.js';
import { Hl7TsSchema, MeddraTermSchema, QuantitySchema, TextSchema, nf } from './common.js';

export const MedicalHistorySchema = z
  .object({
    term: MeddraTermSchema, // D.7.1.r.1a/b
    startDate: nf(Hl7TsSchema).optional(), // D.7.1.r.2
    continuing: nf(z.boolean()).optional(), // D.7.1.r.3
    endDate: nf(Hl7TsSchema).optional(), // D.7.1.r.4
    comments: TextSchema.optional(), // D.7.1.r.5
    familyHistory: z.boolean().optional(), // D.7.1.r.6
  })
  .strict();

export const PastDrugSchema = z
  .object({
    name: TextSchema, // D.8.r.1
    startDate: nf(Hl7TsSchema).optional(), // D.8.r.4
    endDate: nf(Hl7TsSchema).optional(), // D.8.r.5
    indication: MeddraTermSchema.optional(), // D.8.r.6a/b
    reaction: MeddraTermSchema.optional(), // D.8.r.7a/b
  })
  .strict();

export const CauseSchema = z
  .object({ term: MeddraTermSchema.optional(), text: TextSchema.optional() })
  .strict()
  .refine((c) => c.term !== undefined || c.text !== undefined, 'terme ou texte requis');

export const DeathSchema = z
  .object({
    date: nf(Hl7TsSchema).optional(), // D.9.1
    reportedCauses: z.array(CauseSchema).default([]), // D.9.2.r
    autopsyDone: nf(z.boolean()).optional(), // D.9.3
    autopsyCauses: z.array(CauseSchema).default([]), // D.9.4.r
  })
  .strict();

export const ParentSchema = z
  .object({
    name: nf(TextSchema).optional(), // D.10.1
    birthDate: nf(Hl7TsSchema).optional(), // D.10.2.1
    age: QuantitySchema.optional(), // D.10.2.2a/b
    lastMenstrualDate: Hl7TsSchema.optional(), // D.10.3
    weightKg: z.number().positive().optional(), // D.10.4
    heightCm: z.number().positive().optional(), // D.10.5
    sex: nf(CodeSchema).optional(), // D.10.6
    medicalHistory: z.array(MedicalHistorySchema).default([]), // D.10.7.1.r
    medicalHistoryText: TextSchema.optional(), // D.10.7.2
  })
  .strict();

export const PatientSectionSchema = z
  .object({
    name: nf(TextSchema).optional(), // D.1 (initiales ; MSK si inconnu ou masqué)
    birthDate: nf(Hl7TsSchema).optional(), // D.2.1 (non transmis à SC par défaut)
    ageAtOnset: QuantitySchema.optional(), // D.2.2a/b (UCUM)
    gestationAtOnset: QuantitySchema.optional(), // D.2.2.1a/b
    ageGroup: CodeSchema.optional(), // D.2.3
    weightKg: z.number().positive().optional(), // D.3
    heightCm: z.number().positive().optional(), // D.4
    sex: nf(CodeSchema).optional(), // D.5
    lastMenstrualDate: Hl7TsSchema.optional(), // D.6
    medicalHistory: z.array(MedicalHistorySchema).default([]), // D.7.1.r
    medicalHistoryText: TextSchema.optional(), // D.7.2
    concomitantTherapies: z.boolean().optional(), // D.7.3
    pastDrugs: z.array(PastDrugSchema).default([]), // D.8.r
    death: DeathSchema.optional(), // D.9
    parent: ParentSchema.optional(), // D.10
  })
  .strict();
export type PatientSection = z.infer<typeof PatientSectionSchema>;
