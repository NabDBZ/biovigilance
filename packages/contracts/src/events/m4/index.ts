/**
 * Événements publiés par M4 (préfixe `supply`, M4 §8 et `04_registres_transverses.md` §3.3),
 * `schemaVersion` 1, charges utiles strictes et **sans PII** (identifiants, codes, dates,
 * booléens) : le consommateur lit le détail par l'API de M4 avec ses permissions.
 *
 * Les événements notés « voir l'API du module » au registre portent la charge utile minimale de
 * 04 §3.2 (règle 6) : identifiant de l'entité (et de son parent), `occurredAt`, `actorId`.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoDateSchema, isoInstantSchema, uuidSchema } from '../../common.js';
import { defineEvent } from '../define.js';
import {
  m4HcReportTypeSchema,
  m4HhaDecisionSchema,
  m4ImportKindSchema,
  m4RecallClassSchema,
  m4ReturnDispositionSchema,
  m4RsdIncidentTypeSchema,
  m4RsdRegisterKindSchema,
  m4ShortageRuleSchema,
  m4ShortageStatusSchema,
  m4RequestingAuthoritySchema,
} from '../../m4/enums.js';

const v1 = { schemaVersion: 1, owner: 'm4' } as const;

/** Numéro lisible métier (ex. `BIO-PQ-2027-000001`) : jamais de PII. */
const businessNumber = z.string().regex(/^BIO-[A-Z0-9-]+$/, 'numéro BIO-… attendu');
/** Période `AAAA-MM`. */
const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'période AAAA-MM attendue');
/** Référence CAPA (code, jamais de texte libre). */
const capaRef = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.\-/]{0,63}$/);

/** Champs communs de la charge utile minimale (04 §3.2, règle 6). */
const minimal = { occurredAt: isoInstantSchema, actorId: uuidSchema.optional() };

// ───────────────────────────── Imports ─────────────────────────────

/** Lot d'import reçu (validation en cours). */
export const supplyImportBatchReceived = defineEvent({
  ...v1,
  name: 'supply.import.batch_received',
  payload: z.object({ batchId: uuidSchema, kind: m4ImportKindSchema, ...minimal }).strict(),
});

/** Lot d'import accepté : recalcul des signaux, du registre et du rapport mensuel. */
export const supplyImportBatchAccepted = defineEvent({
  ...v1,
  name: 'supply.import.batch_accepted',
  payload: z
    .object({
      batchId: uuidSchema,
      kind: m4ImportKindSchema,
      periodStart: isoInstantSchema,
      periodEnd: isoInstantSchema,
      periodClosed: z.boolean(),
      facilityLicenceId: uuidSchema.optional(),
    })
    .strict(),
});

// ───────────────────────────── Plaintes et ERS ─────────────────────────────

const complaintPayload = z
  .object({
    complaintId: uuidSchema,
    number: businessNumber,
    receivedAt: isoInstantSchema,
    productPresentationId: uuidSchema,
    lotId: uuidSchema.optional(),
  })
  .strict();

/** Plainte qualité reçue. */
export const supplyComplaintReceived = defineEvent({
  ...v1,
  name: 'supply.complaint.received',
  payload: complaintPayload,
});

/** Plainte triée. */
export const supplyComplaintTriaged = defineEvent({
  ...v1,
  name: 'supply.complaint.triaged',
  payload: z.object({ complaintId: uuidSchema, ...minimal }).strict(),
});

/** Plainte avec effet indésirable : M1 crée le cas (`receivedAt` = jour 0 de M1 ; REQ-M4-019). */
export const supplyComplaintAdverseEventDetected = defineEvent({
  ...v1,
  name: 'supply.complaint.adverse_event_detected',
  payload: complaintPayload,
});

/** Concédant avisé de la plainte. */
export const supplyComplaintLicensorNotified = defineEvent({
  ...v1,
  name: 'supply.complaint.licensor_notified',
  payload: z.object({ complaintId: uuidSchema, ...minimal }).strict(),
});

/** Plainte close (signature `approved` du responsable AQ). */
export const supplyComplaintClosed = defineEvent({
  ...v1,
  name: 'supply.complaint.closed',
  payload: z.object({ complaintId: uuidSchema, capaRef: capaRef.optional() }).strict(),
});

/** Décision signée d'une évaluation des risques pour la santé. */
export const supplyHhaDecided = defineEvent({
  ...v1,
  name: 'supply.hha.decided',
  payload: z
    .object({
      hhaId: uuidSchema,
      decision: m4HhaDecisionSchema,
      proposedClass: m4RecallClassSchema.optional(),
      decidedAt: isoInstantSchema,
    })
    .strict(),
});

// ───────────────────────────── Rappels ─────────────────────────────

/** Rappel décidé (`decisionAt` = jour 0 des règles 24 h et 72 h). */
export const supplyRecallDecided = defineEvent({
  ...v1,
  name: 'supply.recall.decided',
  payload: z
    .object({
      recallId: uuidSchema,
      number: businessNumber,
      recallClass: m4RecallClassSchema,
      decisionAt: isoInstantSchema,
      lotIds: z.array(uuidSchema),
      productPresentationIds: z.array(uuidSchema).min(1),
      causesShortage: z.boolean(),
    })
    .strict(),
});

/** Rapport à Santé Canada préparé ; la transmission est demandée à M6 par l'API (INT-02). */
export const supplyRecallHcReportPrepared = defineEvent({
  ...v1,
  name: 'supply.recall.hc_report_prepared',
  payload: z
    .object({
      recallId: uuidSchema,
      reportType: m4HcReportTypeSchema,
      documentVersionId: uuidSchema,
      deadlineId: uuidSchema,
      submissionId: uuidSchema,
    })
    .strict(),
});

const recallMilestonePayload = z.object({ recallId: uuidSchema, at: isoInstantSchema }).strict();

/** Rappel lancé. */
export const supplyRecallLaunched = defineEvent({
  ...v1,
  name: 'supply.recall.launched',
  payload: recallMilestonePayload,
});

/** Destinataire d'un rappel mis à jour (avis, accusé, réponse, quantités). */
export const supplyRecallConsigneeUpdated = defineEvent({
  ...v1,
  name: 'supply.recall.consignee_updated',
  payload: z.object({ recallId: uuidSchema, consigneeId: uuidSchema, ...minimal }).strict(),
});

/** Rappel terminé (`endedAt` = jour 0 du rapport final de 30 jours). */
export const supplyRecallEnded = defineEvent({
  ...v1,
  name: 'supply.recall.ended',
  payload: recallMilestonePayload,
});

/** Rappel clos. */
export const supplyRecallClosed = defineEvent({
  ...v1,
  name: 'supply.recall.closed',
  payload: recallMilestonePayload,
});

// ───────────────────────────── Pénuries, cessations, demandes ─────────────────────────────

/**
 * Charge utile des événements de pénurie. `rule` = `M4Shortage.rule` (règle de déclaration,
 * `null` tant qu'elle n'est pas déterminée, ex. signal rejeté).
 */
const shortagePayload = z
  .object({
    shortageId: uuidSchema,
    productPresentationId: uuidSchema,
    rule: m4ShortageRuleSchema.nullable(),
    status: m4ShortageStatusSchema,
    at: isoInstantSchema,
  })
  .strict();

/** Pénurie confirmée. */
export const supplyShortageConfirmed = defineEvent({
  ...v1,
  name: 'supply.shortage.confirmed',
  payload: shortagePayload,
});

/** Signal de pénurie rejeté (justification signée). */
export const supplyShortageDismissed = defineEvent({
  ...v1,
  name: 'supply.shortage.dismissed',
  payload: shortagePayload,
});

/** Pénurie affichée sur le site des pénuries (preuve HPS). */
export const supplyShortagePosted = defineEvent({
  ...v1,
  name: 'supply.shortage.posted',
  payload: shortagePayload,
});

/** Changement d'une pénurie à déclarer (échéance de 2 jours). */
export const supplyShortageUpdateRequired = defineEvent({
  ...v1,
  name: 'supply.shortage.update_required',
  payload: z.object({ shortageId: uuidSchema, updateId: uuidSchema, ...minimal }).strict(),
});

/** Mise à jour d'une pénurie affichée. */
export const supplyShortageUpdated = defineEvent({
  ...v1,
  name: 'supply.shortage.updated',
  payload: shortagePayload,
});

/** Pénurie résolue (fin affichée). */
export const supplyShortageResolved = defineEvent({
  ...v1,
  name: 'supply.shortage.resolved',
  payload: shortagePayload,
});

const discontinuationPayload = z
  .object({
    discontinuationId: uuidSchema,
    productPresentationId: uuidSchema,
    discontinuationDate: isoDateSchema,
  })
  .strict();

/** Cessation décidée. */
export const supplyDiscontinuationDecided = defineEvent({
  ...v1,
  name: 'supply.discontinuation.decided',
  payload: discontinuationPayload,
});

/** Cessation affichée sur le site des pénuries. */
export const supplyDiscontinuationPosted = defineEvent({
  ...v1,
  name: 'supply.discontinuation.posted',
  payload: discontinuationPayload,
});

/** Avis de cessation au ministre transmis (C.01.014.7). */
export const supplyDiscontinuationMinisterNotified = defineEvent({
  ...v1,
  name: 'supply.discontinuation.minister_notified',
  payload: discontinuationPayload,
});

/** Demande d'une autorité reçue (C.01.014.93, RAMQ 24 h, demandes sur un rappel). */
export const supplyAuthorityRequestReceived = defineEvent({
  ...v1,
  name: 'supply.authority_request.received',
  payload: z
    .object({
      authorityRequestId: uuidSchema,
      authority: m4RequestingAuthoritySchema,
      ...minimal,
    })
    .strict(),
});

// ───────────────────────────── Substances désignées (RSD) ─────────────────────────────

const rsdIncidentPayload = z
  .object({
    incidentId: uuidSchema,
    type: m4RsdIncidentTypeSchema,
    facilityLicenceId: uuidSchema,
    knowledgeAt: isoInstantSchema,
  })
  .strict();

/** Incident RSD détecté (échéances 24 h et 72 h programmées). */
export const supplyRsdIncidentDetected = defineEvent({
  ...v1,
  name: 'supply.rsd_incident.detected',
  payload: rsdIncidentPayload,
});

/** Incident RSD qualifié (type déterminé, ou `not_applicable` ; INT-05). */
export const supplyRsdIncidentQualified = defineEvent({
  ...v1,
  name: 'supply.rsd_incident.qualified',
  payload: z.object({ incidentId: uuidSchema, ...minimal }).strict(),
});

/** Vol déclaré au corps policier (RSD 68(2)b)(i)). */
export const supplyRsdIncidentPoliceReported = defineEvent({
  ...v1,
  name: 'supply.rsd_incident.police_reported',
  payload: z.object({ incidentId: uuidSchema, ...minimal }).strict(),
});

/** Incident RSD déclaré au ministre. */
export const supplyRsdIncidentReported = defineEvent({
  ...v1,
  name: 'supply.rsd_incident.reported',
  payload: rsdIncidentPayload,
});

/** Incident RSD clos. */
export const supplyRsdIncidentClosed = defineEvent({
  ...v1,
  name: 'supply.rsd_incident.closed',
  payload: rsdIncidentPayload,
});

/** Inventaire physique signé (deux signataires). */
export const supplyRsdCountSigned = defineEvent({
  ...v1,
  name: 'supply.rsd_count.signed',
  payload: z
    .object({ snapshotId: uuidSchema, facilityLicenceId: uuidSchema.optional(), ...minimal })
    .strict(),
});

/** Brouillon du rapport mensuel RSD généré. */
export const supplyRsdMonthlyReportGenerated = defineEvent({
  ...v1,
  name: 'supply.rsd_monthly_report.generated',
  payload: z.object({ reportId: uuidSchema, ...minimal }).strict(),
});

/** Rapport mensuel RSD transmis (rapport ou « néant »). */
export const supplyRsdMonthlyReportSubmitted = defineEvent({
  ...v1,
  name: 'supply.rsd_monthly_report.submitted',
  payload: z
    .object({
      reportId: uuidSchema,
      period,
      version: z.number().int().positive(),
      isNil: z.boolean(),
      isFinal: z.boolean(),
    })
    .strict(),
});

/** Registre RSD exporté (art. 75 à 84 ; traçabilité de l'export). */
export const supplyRegisterExported = defineEvent({
  ...v1,
  name: 'supply.register.exported',
  payload: z
    .object({
      registerKind: m4RsdRegisterKindSchema,
      facilityLicenceId: uuidSchema.optional(),
      from: isoDateSchema,
      to: isoDateSchema,
      ...minimal,
    })
    .strict(),
});

/** Demande de destruction transmise. */
export const supplyDestructionRequested = defineEvent({
  ...v1,
  name: 'supply.destruction.requested',
  payload: z.object({ destructionId: uuidSchema, ...minimal }).strict(),
});

/** Destruction autorisée par Santé Canada. */
export const supplyDestructionAuthorized = defineEvent({
  ...v1,
  name: 'supply.destruction.authorized',
  payload: z.object({ destructionId: uuidSchema, ...minimal }).strict(),
});

/** Destruction consignée (registre, rapport mensuel). */
export const supplyDestructionRecorded = defineEvent({
  ...v1,
  name: 'supply.destruction.recorded',
  payload: z
    .object({
      destructionId: uuidSchema,
      lines: z
        .array(z.object({ lotId: uuidSchema, qtyUnits: z.number().int().positive() }).strict())
        .min(1),
    })
    .strict(),
});

// ───────────────────────────── Retours et commandes écrites ─────────────────────────────

/** Retour autorisé. */
export const supplyReturnAuthorized = defineEvent({
  ...v1,
  name: 'supply.return.authorized',
  payload: z.object({ returnId: uuidSchema, ...minimal }).strict(),
});

/** Retour reçu. */
export const supplyReturnReceived = defineEvent({
  ...v1,
  name: 'supply.return.received',
  payload: z.object({ returnId: uuidSchema, ...minimal }).strict(),
});

/** Disposition d'un retour décidée par l'AQ (réconciliation du rappel). */
export const supplyReturnDisposed = defineEvent({
  ...v1,
  name: 'supply.return.disposed',
  payload: z.object({ returnId: uuidSchema, disposition: m4ReturnDispositionSchema }).strict(),
});

/** Commande écrite RSD signée (art. 92(3), 56). */
export const supplyWrittenOrderSigned = defineEvent({
  ...v1,
  name: 'supply.written_order.signed',
  payload: z.object({ writtenOrderId: uuidSchema, ...minimal }).strict(),
});

/** Les 40 événements `supply.*` publiés par M4 (registre 04 §3.3). */
export const SUPPLY_EVENTS = [
  supplyAuthorityRequestReceived,
  supplyComplaintAdverseEventDetected,
  supplyComplaintClosed,
  supplyComplaintLicensorNotified,
  supplyComplaintReceived,
  supplyComplaintTriaged,
  supplyDestructionAuthorized,
  supplyDestructionRecorded,
  supplyDestructionRequested,
  supplyDiscontinuationDecided,
  supplyDiscontinuationMinisterNotified,
  supplyDiscontinuationPosted,
  supplyHhaDecided,
  supplyImportBatchAccepted,
  supplyImportBatchReceived,
  supplyRecallClosed,
  supplyRecallConsigneeUpdated,
  supplyRecallDecided,
  supplyRecallEnded,
  supplyRecallHcReportPrepared,
  supplyRecallLaunched,
  supplyRegisterExported,
  supplyReturnAuthorized,
  supplyReturnDisposed,
  supplyReturnReceived,
  supplyRsdCountSigned,
  supplyRsdIncidentClosed,
  supplyRsdIncidentDetected,
  supplyRsdIncidentPoliceReported,
  supplyRsdIncidentQualified,
  supplyRsdIncidentReported,
  supplyRsdMonthlyReportGenerated,
  supplyRsdMonthlyReportSubmitted,
  supplyShortageConfirmed,
  supplyShortageDismissed,
  supplyShortagePosted,
  supplyShortageResolved,
  supplyShortageUpdateRequired,
  supplyShortageUpdated,
  supplyWrittenOrderSigned,
] as const;

/** Nom d'un événement publié par M4. */
export type SupplyEventName = (typeof SUPPLY_EVENTS)[number]['name'];
