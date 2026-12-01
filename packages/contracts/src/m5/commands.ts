/**
 * Commandes échangées par files BullMQ entre le travailleur de M5 et l'API (demande
 * `2026-11-29-m5-files-api.md`, acceptée) :
 *
 * - `m5-api` (travailleur → API) : {@link m5ApiCommandSchema} (`apply_run`, `evaluate_clocks`) ;
 * - `m5-ingestion` (API → travailleur) : {@link m5IngestionJobSchema} (exécutions manuelles et
 *   téléversements du mode dégradé).
 *
 * Aucune PII : les sources de M5 sont publiques ; un téléversement ne porte que l'identifiant de
 * l'utilisateur. Les objets normalisés des observations restent ouverts (forme propre à chaque
 * connecteur, sans PII).
 *
 * @packageDocumentation
 */
import { z } from 'zod';

/** Files de M5 (nom nu sous le préfixe `biovigil`, `<préfixe>-<nom>` sinon). */
export const M5_QUEUES = {
  api: 'm5-api',
  ingestion: 'm5-ingestion',
  clocks: 'm5-clocks',
} as const;

const runStatus = z.enum(['success', 'failed', 'skipped_unchanged', 'skipped_disabled', 'manual']);
const runTrigger = z.enum(['schedule', 'manual', 'upload', 'backfill']);

/** Changement observé par un connecteur. */
export const m5ObservedChangeSchema = z.object({
  observation: z
    .object({
      table: z.string().min(1).max(100),
      key: z.string().min(1).max(500),
      normalized: z.record(z.string(), z.unknown()),
      contentHash: z.string().min(1).max(200),
    })
    .passthrough(),
  change: z
    .object({
      kind: z.enum(['new', 'changed', 'removed', 'unchanged']),
      fields: z
        .array(z.object({ field: z.string(), old: z.unknown(), new: z.unknown() }))
        .optional(),
    })
    .passthrough(),
});

/** Résultat d'une exécution de connecteur (`RunResult` du travailleur). */
export const m5RunResultSchema = z
  .object({
    status: runStatus,
    connectorKey: z.string().min(1).max(100),
    connectorVersion: z.string().max(50).optional(),
    trigger: runTrigger,
    attempts: z.number().int().nonnegative().optional(),
    rawObjects: z.array(z.object({ objectKey: z.string().min(1), sha256: z.string().min(1) })),
    changes: z.array(m5ObservedChangeSchema),
    itemsFetched: z.number().int().nonnegative(),
    itemsNew: z.number().int().nonnegative(),
    itemsChanged: z.number().int().nonnegative(),
    searchRecord: z
      .object({
        source: z.string(),
        sourceDetail: z.string(),
        query: z.string(),
        endpointUrl: z.string().optional(),
        resultsCount: z.number().int().nonnegative(),
        resultSummary: z.string(),
      })
      .passthrough()
      .optional(),
    state: z.record(z.string(), z.unknown()).optional(),
    error: z.string().max(2000).optional(),
    licenceAttribution: z.string().max(2000).optional(),
  })
  .passthrough();

/** Commande `apply_run` (application d'une exécution par l'API). */
export const m5ApplyRunCommandSchema = z.object({
  kind: z.literal('apply_run'),
  sourceCode: z.string().min(1).max(50),
  runId: z.string().min(1).max(200).optional(),
  actorUserId: z.string().uuid().optional(),
  result: m5RunResultSchema,
  cursor: z.object({ state: z.record(z.string(), z.unknown()) }).optional(),
});

/** Commande `evaluate_clocks` (passe quotidienne des horloges de norme). */
export const m5EvaluateClocksCommandSchema = z.object({
  kind: z.literal('evaluate_clocks'),
  asOf: z.string().datetime({ offset: true }),
});

/** Commande de la file `m5-api`. */
export const m5ApiCommandSchema = z.discriminatedUnion('kind', [
  m5ApplyRunCommandSchema,
  m5EvaluateClocksCommandSchema,
]);
export type M5ApiCommandDto = z.infer<typeof m5ApiCommandSchema>;

/** Tâche de la file `m5-ingestion`. */
export const m5IngestionJobSchema = z.object({
  sourceCode: z.string().min(1).max(50),
  trigger: z.enum(['schedule', 'manual', 'upload', 'backfill']),
  runId: z.string().min(1).max(200).optional(),
  upload: z
    .object({
      base64: z.string(),
      filename: z.string().min(1).max(255),
      actorUserId: z.string().uuid(),
    })
    .optional(),
});
export type M5IngestionJobDto = z.infer<typeof m5IngestionJobSchema>;
