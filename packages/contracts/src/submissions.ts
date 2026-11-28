/**
 * Entité commune `Submission` (`02_modele_donnees_commun.md` ; propriété fonctionnelle M6).
 *
 * Décisions d'intégration (`04_registres_transverses.md` §1) :
 * - INT-02 : une `Submission` n'est créée que par `POST /api/v1/m6/submissions` (synchrone,
 *   idempotent sur `sourceModule` + `sourceRef`, avec `deadlineId`), jamais depuis un événement ;
 * - INT-03 : le module propriétaire de l'échéance appelle `deadlines.markMet` ; `metAt` = réception
 *   officielle (`hcOfficialReceiptAt`) ou, pour un canal sans accusé, l'horodatage prouvé de l'envoi ;
 * - INT-04 : une seule signature `submitted` par `Submission`.
 *
 * Les DTO de l'API de M6 vivent dans `packages/contracts/src/m6/`.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  isoDateSchema,
  isoInstantSchema,
  jsonValueSchema,
  moduleCodeSchema,
  uuidSchema,
} from './common.js';
import {
  submissionAuthoritySchema,
  submissionChannelSchema,
  submissionStatusSchema,
} from './enums.js';

/** Référence d'idempotence d'une demande de soumission (`sourceModule` + `sourceRef`). */
export const submissionSourceSchema = z
  .object({ sourceModule: moduleCodeSchema, sourceRef: z.string().min(1).max(200) })
  .strict();

/** Champs de l'entité commune `Submission` (M0 §5.2, A19). */
export const submissionRecordSchema = z
  .object({
    id: uuidSchema,
    authority: submissionAuthoritySchema,
    channel: submissionChannelSchema,
    payloadDocumentVersionIds: z.array(uuidSchema),
    dossierId: z.string().optional(),
    sequence: z.string().optional(),
    status: submissionStatusSchema,
    sourceModule: moduleCodeSchema,
    sourceRef: z.string().min(1).max(200),
    deadlineId: uuidSchema.optional(),
    sentAt: isoInstantSchema.optional(),
    ackReceivedAt: isoInstantSchema.optional(),
    /** Réception officielle par Santé Canada (preuve de respect d'échéance, INT-03). */
    hcOfficialReceiptAt: isoInstantSchema.optional(),
    /** Jour ouvrable réputé de réception (calendrier `ON`, INT-09). */
    deemedReceiptDate: isoDateSchema.optional(),
    ackPayload: jsonValueSchema.optional(),
  })
  .strict();
/** Entité commune `Submission`. */
export type SubmissionRecord = z.infer<typeof submissionRecordSchema>;
