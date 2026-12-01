/** ICSR complet, message (N.2.r) et lot (N.1). Un seul ICSR par message (REQ-M1-037). */
import { z } from 'zod';
import { CaseSectionSchema } from './case-c.js';
import { DrugSchema, NarrativeSectionSchema, ReactionSchema, TestSchema } from './clinical-efgh.js';
import { Hl7TsSchema, TextSchema } from './common.js';
import { PatientSectionSchema } from './patient-d.js';

export const IcsrSchema = z
  .object({
    c: CaseSectionSchema,
    d: PatientSectionSchema,
    e: z.array(ReactionSchema).min(1),
    f: z.array(TestSchema).default([]),
    g: z.array(DrugSchema).min(1),
    h: NarrativeSectionSchema,
  })
  .strict();
export type Icsr = z.infer<typeof IcsrSchema>;
export type IcsrInput = z.input<typeof IcsrSchema>;

export const MessageSchema = z
  .object({
    messageNumber: TextSchema, // N.2.r.1
    senderId: TextSchema, // N.2.r.2
    receiverId: TextSchema, // N.2.r.3
    creationTime: Hl7TsSchema, // N.2.r.4
    icsr: IcsrSchema,
  })
  .strict();
export type Message = z.infer<typeof MessageSchema>;

export const BatchSchema = z
  .object({
    batchType: z.literal('ichicsr').default('ichicsr'), // N.1.1
    batchNumber: TextSchema, // N.1.2
    senderId: TextSchema, // N.1.3
    receiverId: TextSchema, // N.1.4
    transmissionTime: Hl7TsSchema, // N.1.5
    messages: z.array(MessageSchema).min(1),
  })
  .strict();
export type Batch = z.infer<typeof BatchSchema>;
export type BatchInput = z.input<typeof BatchSchema>;
