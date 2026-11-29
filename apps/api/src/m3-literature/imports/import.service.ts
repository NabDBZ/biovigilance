/**
 * Import manuel d'une exécution (lot M3-06 ; spec §3.1 étape 4, §11) — Embase et autres sources,
 * mode dégradé PubMed. Assistant en 4 étapes (écran M3-15) : copier la requête, exporter,
 * téléverser, contrôler le nombre. Le serveur exige :
 * - le fichier d'export (format déclaré par la source), la **preuve** (capture ou PDF de l'écran
 *   de résultats), le nombre affiché et la date et l'heure d'exécution ;
 * - un nombre importé égal au nombre affiché, sinon une justification ;
 * puis dédoublonne, consigne le `SearchRecord` et termine l'exécution
 * (`literature.run.completed`). Option API Embase désactivée (`m3.embase.api.enabled = false`,
 * QO-55 ; aucun connecteur Embase).
 *
 * REQ-M3-001, REQ-M3-008, REQ-M3-021.
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import { m3RunImportBodySchema } from '@biovigil/contracts/m3';
import { audit, m3Fail, m3Ref, parseM3Input, write, type M3Platform } from '../common/platform.js';
import type { RunService } from '../runs/run.service.js';
import type { RunRow } from '../store/model.js';
import type { M3Store } from '../store/store.js';
import { parseImport } from './parsers.js';

/** Option API Embase (désactivée : import manuel seulement, QO-55). */
export const M3_EMBASE_API_ENABLED = false;

async function readText(
  p: M3Platform,
  ctx: RequestContext,
  fileId: UUID,
): Promise<{ text: string; sha256: string }> {
  let file;
  try {
    file = await p.storage.get(ctx, fileId);
  } catch {
    m3Fail('VALIDATION', 'import_file_not_found', { fileId });
  }
  const reader = file.stream.getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value as Uint8Array);
  }
  return { text: Buffer.concat(chunks).toString('utf8'), sha256: file.sha256 };
}

/** Service d'import. */
export class ImportService {
  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
    private readonly runs: RunService,
  ) {}

  /** Étape 1 de l'assistant : requête exacte et fenêtre de l'exécution en attente. */
  async instructions(ctx: RequestContext, runId: UUID) {
    await this.p.authz.assert(ctx, 'm3.run.import');
    const run = await this.runs.get(runId);
    const query = await this.store.get('queries', run.queryId);
    const source = await this.store.get('sources', run.sourceId);
    return {
      runId,
      sourceCode: source?.code,
      importFormats: source?.importFormats ?? [],
      queryText: query?.queryText ?? '',
      queryHash: query?.queryHash ?? '',
      windowFrom: run.windowFrom,
      windowTo: run.windowTo,
      dateField: run.dateField,
    };
  }

  /** `POST /runs/:id/import`. */
  async importRun(ctx: RequestContext, runId: UUID, body: unknown): Promise<RunRow> {
    const input = parseM3Input(m3RunImportBodySchema, body);
    await this.p.authz.assert(ctx, 'm3.run.import');
    const run = await this.runs.get(runId);
    if (run.status !== 'manual_pending')
      m3Fail('INVALID_STATE', 'run_not_manual_pending', { status: run.status });
    const source = await this.store.get('sources', run.sourceId);
    const query = await this.store.get('queries', run.queryId);
    if (!source || !query) m3Fail('NOT_FOUND', 'run_query_not_found');
    if (source.importFormats.length > 0 && !source.importFormats.includes(input.format)) {
      m3Fail('VALIDATION', 'import_format_not_allowed', { format: input.format });
    }
    if (Date.parse(input.executedAt) > this.p.clock.now().getTime() + 60_000)
      m3Fail('VALIDATION', 'date_in_future');
    if (Date.parse(input.executedAt) < Date.parse(`${run.windowTo}T00:00:00Z`))
      m3Fail('VALIDATION', 'executed_before_window_end');
    // Preuve obligatoire : la capture doit exister dans le stockage.
    await readText(this.p, ctx, input.evidenceFileId as UUID);
    const file = await readText(this.p, ctx, input.fileId as UUID);
    let records;
    try {
      records = parseImport(input.format, file.text);
    } catch (e) {
      if (e instanceof Error && e.name === 'BiovigilError') throw e;
      m3Fail('VALIDATION', 'import_unreadable', { format: input.format });
    }
    if (records.length !== input.reportedCount && !input.countMismatchJustification) {
      m3Fail('VALIDATION', 'import_count_mismatch', {
        imported: records.length,
        reported: input.reportedCount,
      });
    }
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const executor = { ...run, executedById: ctx.actor.kind === 'user' ? ctx.actor.id : null };
      const ingest = await this.runs.ingestor.ingest(tctx, executor, records);
      const done = await this.runs.completeRow(
        tctx,
        executor,
        query,
        source,
        input.reportedCount,
        records.length,
        ingest,
        null,
        {
          rawAttachmentId: input.fileId as UUID,
          evidenceAttachmentId: input.evidenceFileId as UUID,
          completedAt: input.executedAt as RunRow['completedAt'],
          countMismatchJustification: input.countMismatchJustification ?? null,
          executedById: executor.executedById,
        },
      );
      await audit(this.p, tctx, {
        action: 'import',
        entity: m3Ref('m3_lit_run', runId),
        metadata: {
          format: input.format,
          fileSha256: file.sha256,
          imported: records.length,
          reported: input.reportedCount,
          mismatchJustified: !!input.countMismatchJustification,
        },
      });
      return done;
    });
  }
}
