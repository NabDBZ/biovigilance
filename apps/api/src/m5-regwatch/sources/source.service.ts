/**
 * Sources et exécutions des connecteurs (lot M5-07, côté API ; écran E11) :
 *
 * - `GET /sources`, `GET /sources/:code/runs` : santé (dernier succès, échecs consécutifs),
 *   exécutions ;
 * - `POST /sources/:code/run` : exécution manuelle, mise en file `m5-ingestion` du travailleur
 *   (`regwatch.ingestion.started`) ;
 * - `POST /sources/:code/upload` : mode dégradé ; le fichier (déposé par M0) est lu puis transmis
 *   au connecteur du travailleur (`parseManualUpload`) ; l'exécution sera `manual`, attribuée à
 *   l'utilisateur ;
 * - `PATCH /sources/:code` : activation, calendrier, configuration (audit avec l'état avant et
 *   après). Toutes les sources sont désactivées par défaut (QO-57).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  m5SourcePatchBodySchema,
  m5SourceRunBodySchema,
  m5SourceUploadBodySchema,
  regwatchIngestionStarted,
} from '@biovigil/contracts/m5';
import {
  audit,
  fail,
  m5Ref,
  newId,
  parseInput,
  publish,
  read,
  toJson,
  write,
  type M5Platform,
} from '../common/platform.js';
import type { IngestionRunRow, M5Store, SourceRow } from '../store/store.js';

/** Tâche transmise au travailleur (forme de `M5IngestionJob`, `apps/worker/src/m5`). */
export interface M5IngestionJobInput {
  sourceCode: string;
  trigger: 'manual' | 'upload';
  runId: string;
  upload?: { base64: string; filename: string; actorUserId: string };
}

/** Mise en file des exécutions (file `m5-ingestion` du travailleur). */
export interface M5IngestionDispatcher {
  dispatch(job: M5IngestionJobInput): Promise<void>;
}

/** Aucune file configurée : exécution refusée (mode dégradé de l'API). */
export class UnavailableIngestionDispatcher implements M5IngestionDispatcher {
  async dispatch(): Promise<never> {
    return fail('INVALID_STATE', 'ingestion_queue_unavailable');
  }
}

/** Doublure : tâches gardées en mémoire. */
export class MemoryIngestionDispatcher implements M5IngestionDispatcher {
  readonly jobs: M5IngestionJobInput[] = [];
  async dispatch(job: M5IngestionJobInput): Promise<void> {
    this.jobs.push(structuredClone(job));
  }
}

/** Taille maximale d'un fichier téléversé en mode dégradé (octets). */
export const M5_UPLOAD_MAX_BYTES = 20 * 1024 * 1024;

/** Vue d'une source (contrat `m5SourceSchema`). */
export function sourceView(s: SourceRow) {
  return {
    id: s.id,
    code: s.code,
    connectorKey: s.connectorKey,
    name: s.name,
    baseUrl: s.baseUrl,
    format: s.format,
    publisherFrequency: s.publisherFrequency,
    pollCron: s.pollCron,
    licence: s.licence,
    attribution: s.attribution,
    enabled: s.enabled,
    lastSuccessAt: s.lastSuccessAt?.toISOString() ?? null,
    lastFailureAt: s.lastFailureAt?.toISOString() ?? null,
    consecutiveFailures: s.consecutiveFailures,
    verification: s.verification,
  };
}

/** Vue d'une exécution (contrat `m5IngestionRunSchema`). */
export function runView(r: IngestionRunRow) {
  return {
    id: r.id,
    sourceId: r.sourceId,
    startedAt: r.startedAt.toISOString(),
    finishedAt: r.finishedAt?.toISOString() ?? null,
    status: r.status,
    trigger: r.trigger,
    itemsFetched: r.itemsFetched,
    itemsNew: r.itemsNew,
    itemsChanged: r.itemsChanged,
    rawSha256: r.rawSha256,
    error: r.error,
    searchRecordId: r.searchRecordId,
  };
}

async function streamBytes(stream: ReadableStream, max: number): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = value as Uint8Array;
    size += chunk.byteLength;
    if (size > max) fail('VALIDATION', 'upload_too_large', { maxBytes: max });
    chunks.push(chunk);
  }
  const out = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

/** Service des sources. */
export class SourceService {
  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
    private readonly dispatcher: M5IngestionDispatcher,
  ) {}

  private async require(code: string): Promise<SourceRow> {
    const s = (await this.store.sources.list({ code }))[0];
    if (!s) fail('NOT_FOUND', 'source_not_found', { code });
    return s;
  }

  async list(ctx: RequestContext) {
    await read(this.p, ctx, 'm5.watch.read');
    return (await this.store.sources.list()).sort((a, b) => a.code.localeCompare(b.code));
  }

  async runs(ctx: RequestContext, code: string) {
    await read(this.p, ctx, 'm5.watch.read');
    const s = await this.require(code);
    return (await this.store.ingestionRuns.list({ sourceId: s.id })).sort(
      (a, b) => b.startedAt.getTime() - a.startedAt.getTime(),
    );
  }

  /** Exécution manuelle (même si la source est désactivée : action explicite, auditée). */
  async run(ctx: RequestContext, code: string, body: unknown): Promise<{ runId: UUID }> {
    parseInput(m5SourceRunBodySchema, body);
    const runId = newId(this.p.clock);
    await write(this.p, ctx, 'm5.source.run', undefined, async (tctx) => {
      const s = await this.require(code);
      await audit(this.p, tctx, {
        action: 'update',
        entity: m5Ref('source', s.id),
        after: { manualRun: runId, sourceCode: code },
        reason: 'exécution manuelle',
      });
      await publish(this.p, tctx, regwatchIngestionStarted, {
        runId,
        sourceCode: code,
        occurredAt: this.p.clock.now().toISOString(),
        actorId: ctx.actor.id,
      });
    });
    await this.dispatcher.dispatch({ sourceCode: code, trigger: 'manual', runId });
    return { runId };
  }

  /** Mode dégradé : fichier téléversé (ZIP, XLSX, CSV, JSON, PDF). */
  async upload(ctx: RequestContext, code: string, body: unknown): Promise<{ runId: UUID }> {
    const b = parseInput(m5SourceUploadBodySchema, body);
    await this.p.authz.assert(ctx, 'm5.source.upload');
    const s = await this.require(code);
    const file = await this.p.storage.get(ctx, b.fileId);
    const bytes = await streamBytes(file.stream, M5_UPLOAD_MAX_BYTES);
    const runId = newId(this.p.clock);
    await write(this.p, ctx, null, undefined, async (tctx) => {
      await audit(this.p, tctx, {
        action: 'import',
        entity: m5Ref('source', s.id),
        after: {
          upload: runId,
          fileId: b.fileId,
          sha256: file.sha256,
          retrievedAt: b.retrievedAt,
          ...(b.sourceUrl ? { sourceUrl: b.sourceUrl } : {}),
        },
        reason: b.note ?? 'mode dégradé : téléversement manuel',
      });
      await publish(this.p, tctx, regwatchIngestionStarted, {
        runId,
        sourceCode: code,
        occurredAt: this.p.clock.now().toISOString(),
        actorId: ctx.actor.id,
      });
    });
    await this.dispatcher.dispatch({
      sourceCode: code,
      trigger: 'upload',
      runId,
      upload: {
        base64: Buffer.from(bytes).toString('base64'),
        filename: `${b.fileId}.${file.mime.split('/')[1]?.replace(/[^a-z0-9]/g, '') || 'bin'}`,
        actorUserId: ctx.actor.id,
      },
    });
    return { runId };
  }

  /** Activation, calendrier, configuration (administration ; audit avant et après). */
  async patch(ctx: RequestContext, code: string, body: unknown): Promise<SourceRow> {
    const b = parseInput(m5SourcePatchBodySchema, body);
    return write(this.p, ctx, 'm5.source.manage', undefined, async (tctx) => {
      const s = await this.require(code);
      const next: SourceRow = {
        ...s,
        ...(b.enabled !== undefined ? { enabled: b.enabled } : {}),
        ...(b.pollCron ? { pollCron: b.pollCron } : {}),
        ...(b.config ? { config: { ...(s.config as object), ...b.config } } : {}),
      };
      await this.store.sources.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'update',
        entity: m5Ref('source', s.id),
        before: toJson({ enabled: s.enabled, pollCron: s.pollCron, config: s.config }),
        after: toJson({ enabled: next.enabled, pollCron: next.pollCron, config: next.config }),
        reason: 'changement de configuration de la source',
      });
      return next;
    });
  }
}
