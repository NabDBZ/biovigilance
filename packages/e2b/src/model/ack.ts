/**
 * Accusé de réception (ACK) — REQ-M1-039.
 * ACK.A.4 (lot) : AA accepté, AE erreur (action requise sur certains messages), AR rejet.
 * ACK.B.r.6 (message) : CA chargé, CR rejeté.
 */
import { z } from 'zod';
import { Hl7TsSchema, TextSchema } from './common.js';

export const AckBatchCodeSchema = z.enum(['AA', 'AE', 'AR']);
export type AckBatchCode = z.infer<typeof AckBatchCodeSchema>;
export const AckMessageCodeSchema = z.enum(['CA', 'CR']);
export type AckMessageCode = z.infer<typeof AckMessageCodeSchema>;

export const AckMessageSchema = z
  .object({
    safetyReportId: TextSchema.optional(), // C.1.1 acquitté
    messageNumber: TextSchema, // ACK.B.r.2 (N.2.r.1 acquitté)
    localReportNumber: TextSchema.optional(), // n° local du destinataire (ex. AER), si fourni
    receiptTime: Hl7TsSchema.optional(),
    code: AckMessageCodeSchema, // ACK.B.r.6
    errorText: TextSchema.optional(), // ACK.B.r.7 (texte sans PII)
  })
  .strict();
export type AckMessage = z.infer<typeof AckMessageSchema>;

export const AckSchema = z
  .object({
    ackBatchNumber: TextSchema, // identifiant du lot d'ACK
    senderId: TextSchema, // expéditeur de l'ACK (destinataire de l'ICSR)
    receiverId: TextSchema,
    creationTime: Hl7TsSchema,
    ackedBatchNumber: TextSchema, // ACK.A.1 (N.1.2 acquitté)
    batchCode: AckBatchCodeSchema, // ACK.A.4
    batchComment: TextSchema.optional(),
    messages: z.array(AckMessageSchema).default([]), // ACK.B.r
    /** Syntaxe d'origine : R3 HL7 (MCCI_IN200101UV01) ou R2 (`ichicsrack`). */
    syntax: z.enum(['R3', 'R2']).default('R3'),
  })
  .strict();
export type Ack = z.infer<typeof AckSchema>;
export type AckInput = z.input<typeof AckSchema>;
