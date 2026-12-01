/**
 * Événements `stats.*` publiés par M8 (registre 04 §3.3 ; traçabilité, consommateur annoncé : M7).
 * Charges utiles sans PII (identifiants, numéros, empreintes, dates).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoInstantSchema, sha256HexSchema, uuidSchema } from '../common.js';
import { m8AudienceSchema, m8ExportFormatSchema } from '../m8/enums.js';
import { defineEvent } from './define.js';

const v1 = { schemaVersion: 1, owner: 'm8' } as const;
const periodMonth = z.string().regex(/^\d{4}-\d{2}$/);
const snapshotNumber = z.string().regex(/^BIO-STAT-\d{4}-\d{6}$/);

/** Export généré (CSV, XLSX, PDF/A). */
export const statsExportGenerated = defineEvent({
  ...v1,
  name: 'stats.export.generated',
  payload: z
    .object({
      exportId: uuidSchema,
      format: m8ExportFormatSchema,
      audience: m8AudienceSchema,
      smallCellApplied: z.boolean(),
      fileSha256: sha256HexSchema,
    })
    .strict(),
});

/** Instantané figé (valeurs, définitions et empreinte calculées côté serveur). */
export const statsSnapshotFrozen = defineEvent({
  ...v1,
  name: 'stats.snapshot.frozen',
  payload: z
    .object({
      snapshotId: uuidSchema,
      number: snapshotNumber,
      asOf: isoInstantSchema,
      hashSha256: sha256HexSchema,
    })
    .strict(),
});

/** Instantané signé (`approved`). */
export const statsSnapshotSigned = defineEvent({
  ...v1,
  name: 'stats.snapshot.signed',
  payload: z
    .object({ snapshotId: uuidSchema, number: snapshotNumber, signatureId: uuidSchema })
    .strict(),
});

/** Instantané remplacé par un nouvel instantané lié. */
export const statsSnapshotSuperseded = defineEvent({
  ...v1,
  name: 'stats.snapshot.superseded',
  payload: z.object({ snapshotId: uuidSchema, supersededById: uuidSchema }).strict(),
});

/** Rapport mensuel à la direction approuvé. */
export const statsExecReportApproved = defineEvent({
  ...v1,
  name: 'stats.exec_report.approved',
  payload: z.object({ reportId: uuidSchema, periodMonth, snapshotId: uuidSchema }).strict(),
});

/** Rapport mensuel diffusé à `executive_reader`. */
export const statsExecReportDistributed = defineEvent({
  ...v1,
  name: 'stats.exec_report.distributed',
  payload: z.object({ reportId: uuidSchema, periodMonth }).strict(),
});

/** Définition d'indicateur approuvée (signature `approved` de la QA). */
export const statsMetricDefinitionApproved = defineEvent({
  ...v1,
  name: 'stats.metric_definition.approved',
  payload: z
    .object({
      code: z.string().regex(/^KPI-M8-\d{3}$/),
      version: z.number().int().positive(),
      hashSha256: sha256HexSchema,
    })
    .strict(),
});

/** Événements publiés par M8 (7). */
export const M8_EVENTS = [
  statsExportGenerated,
  statsSnapshotFrozen,
  statsSnapshotSigned,
  statsSnapshotSuperseded,
  statsExecReportApproved,
  statsExecReportDistributed,
  statsMetricDefinitionApproved,
] as const;

/** Nom d'un événement de M8. */
export type M8EventName = (typeof M8_EVENTS)[number]['name'];
