/**
 * Événements `regwatch.*` publiés par M5 (ex-`veille.*`, CR-M5-04 ; registre 04 §3.3),
 * `schemaVersion` 1, charges utiles strictes et **sans PII**. Les valeurs observées (BDPP,
 * rappels, pénuries) sont des données publiques de Santé Canada ; les données Canada Vigilance
 * ne transitent jamais par un événement (clé d'objet seulement, INT-14).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoDateSchema, isoInstantSchema, uuidSchema } from '../../common.js';
import { dinSchema } from '../../enums.js';
import { defineEvent } from '../define.js';
import {
  m5AlertDecisionSchema,
  m5AlertTypeSchema,
  m5ImpactLevelSchema,
  m5RunStatusSchema,
  m5SeveritySchema,
  m5WatchRoleSchema,
} from '../../m5/enums.js';

const v1 = { schemaVersion: 1, owner: 'm5' } as const;
const minimal = { occurredAt: isoInstantSchema, actorId: uuidSchema.optional() };
const count = z.number().int().nonnegative();
/** Code de source du catalogue (§11.1 : `S01` … `S19`). */
const sourceCode = z.string().regex(/^S\d{2}$/);
/** Code d'erreur technique (jamais de PII). */
const errorCode = z
  .string()
  .regex(/^[a-z][a-z0-9_.]*$/)
  .max(100);
/** Valeur publique observée (BDPP), bornée. */
const publicValue = z.string().max(500);
/** Module de BioVigil touché. */
const moduleRef = z.enum(['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']);

const ingestion = z
  .object({
    runId: uuidSchema,
    sourceCode,
    status: m5RunStatusSchema,
    itemsNew: count,
    itemsChanged: count,
    error: errorCode.optional(),
  })
  .strict();

/** Ingestion lancée (événement d'API). */
export const regwatchIngestionStarted = defineEvent({
  ...v1,
  name: 'regwatch.ingestion.started',
  payload: z.object({ runId: uuidSchema, sourceCode, ...minimal }).strict(),
});

/** Ingestion terminée (succès, partiel, inchangée ou manuelle). */
export const regwatchIngestionCompleted = defineEvent({
  ...v1,
  name: 'regwatch.ingestion.completed',
  payload: ingestion,
});

/** Ingestion en échec (après 3 essais). */
export const regwatchIngestionFailed = defineEvent({
  ...v1,
  name: 'regwatch.ingestion.failed',
  payload: ingestion,
});

/** Changement observé sur un produit de la BDPP (concurrent, concédant ou Biomed). */
export const regwatchExternalProductChanged = defineEvent({
  ...v1,
  name: 'regwatch.external_product.changed',
  payload: z
    .object({
      drugCode: z.number().int().positive(),
      din: dinSchema.optional(),
      field: z
        .string()
        .regex(/^[a-z][a-z0-9_]*$/)
        .max(64),
      oldValue: publicValue.optional(),
      newValue: publicValue.optional(),
      matchedRole: m5WatchRoleSchema,
    })
    .strict(),
});

/** Rappel publié par Santé Canada qui correspond à la liste de veille. */
export const regwatchRecallDetected = defineEvent({
  ...v1,
  name: 'regwatch.recall.detected',
  payload: z
    .object({
      nid: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
      recallClass: z.enum(['I', 'II', 'III']).optional(),
      /** Nom public du produit visé (avis de rappel). */
      product: publicValue,
      matchedRole: m5WatchRoleSchema,
    })
    .strict(),
});

/** Pénurie ou cessation publiée qui correspond à la liste de veille. */
export const regwatchShortageDetected = defineEvent({
  ...v1,
  name: 'regwatch.shortage.detected',
  payload: z
    .object({
      reportId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
      kind: z.enum(['shortage', 'discontinuance']),
      din: dinSchema.optional(),
      status: z
        .string()
        .regex(/^[a-z][a-z0-9_]*$/)
        .max(64),
      matchedRole: m5WatchRoleSchema,
    })
    .strict(),
});

/** Extrait Canada Vigilance chargé dans le stockage objet (consommateurs : M1, M2 ; INT-14). */
export const regwatchCvExtractLoaded = defineEvent({
  ...v1,
  name: 'regwatch.cv_extract.loaded',
  payload: z
    .object({
      runId: uuidSchema,
      coverageTo: isoDateSchema,
      objectKey: z
        .string()
        .regex(/^[A-Za-z0-9/._-]+$/)
        .max(512),
    })
    .strict(),
});

const alertRef = z
  .object({
    entityType: z
      .string()
      .regex(/^[A-Za-z][A-Za-z0-9_]*$/)
      .max(64),
    entityId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  })
  .strict();
const alert = z
  .object({
    alertId: uuidSchema,
    type: m5AlertTypeSchema,
    severity: m5SeveritySchema,
    entityRef: alertRef,
    decision: m5AlertDecisionSchema.optional(),
  })
  .strict();

/** Alerte concurrentielle levée (§3.4). */
export const regwatchAlertRaised = defineEvent({
  ...v1,
  name: 'regwatch.alert.raised',
  payload: alert,
});

/** Alerte triée. */
export const regwatchAlertTriaged = defineEvent({
  ...v1,
  name: 'regwatch.alert.triaged',
  payload: alert,
});

const regchange = z
  .object({
    itemId: uuidSchema,
    impact: m5ImpactLevelSchema,
    affectedModules: z.array(moduleRef),
    effectiveDate: isoDateSchema.optional(),
    commentDeadline: isoDateSchema.optional(),
  })
  .strict();

/** Changement réglementaire détecté. */
export const regwatchRegchangeDetected = defineEvent({
  ...v1,
  name: 'regwatch.regchange.detected',
  payload: regchange,
});

/** Changement réglementaire classé (événement d'API). */
export const regwatchRegchangeScreened = defineEvent({
  ...v1,
  name: 'regwatch.regchange.screened',
  payload: z.object({ itemId: uuidSchema, ...minimal }).strict(),
});

/** Changement réglementaire évalué (impact `critical` : signature `reviewed` de `qa`). */
export const regwatchRegchangeAssessed = defineEvent({
  ...v1,
  name: 'regwatch.regchange.assessed',
  payload: regchange,
});

/** Changement réglementaire clos (tâches liées terminées). */
export const regwatchRegchangeClosed = defineEvent({
  ...v1,
  name: 'regwatch.regchange.closed',
  payload: regchange,
});

/** Recherche enregistrée (`SearchRecord` + détail M5). */
export const regwatchSearchRecorded = defineEvent({
  ...v1,
  name: 'regwatch.search.recorded',
  payload: z
    .object({
      searchRecordId: uuidSchema,
      sourceDetail: z
        .string()
        .regex(/^[a-z][a-z0-9_]*$/)
        .max(64),
      /** `user`, `connector:<clé>` ou `legacy_import` (jamais un nom de personne). */
      performedBy: z.string().regex(/^(?:user|legacy_import|connector:[a-z][a-z0-9_]*)$/),
    })
    .strict(),
});

/** Import de la documentation antérieure terminé (§5.4). */
export const regwatchLegacyImportCompleted = defineEvent({
  ...v1,
  name: 'regwatch.legacy_import.completed',
  payload: z
    .object({
      importId: uuidSchema,
      /** Chemin relatif d'un fichier de la liste du §5.4 (aucune donnée personnelle). */
      filePath: z
        .string()
        .regex(/^[A-Za-z0-9_./-]+$/)
        .max(512),
      counts: z
        .array(z.object({ entity: z.string().regex(/^[a-z][a-zA-Z0-9_]*$/), count }).strict())
        .max(50),
    })
    .strict(),
});

/** Événements `regwatch.*` (15). */
export const REGWATCH_EVENTS = [
  regwatchIngestionStarted,
  regwatchIngestionCompleted,
  regwatchIngestionFailed,
  regwatchExternalProductChanged,
  regwatchRecallDetected,
  regwatchShortageDetected,
  regwatchCvExtractLoaded,
  regwatchAlertRaised,
  regwatchAlertTriaged,
  regwatchRegchangeDetected,
  regwatchRegchangeScreened,
  regwatchRegchangeAssessed,
  regwatchRegchangeClosed,
  regwatchSearchRecorded,
  regwatchLegacyImportCompleted,
] as const;
