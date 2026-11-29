/**
 * Exécutions et planification (lot M3-05 ; spec §3.1 étapes 2 à 4, §3.6 « Exécution ») :
 * - fenêtre suivante par paire stratégie × source (`nextWindow` : `windowFrom` = `windowTo`
 *   précédent de la **substance** pour cette source, y compris d'une version antérieure ;
 *   `windowTo` = date d'exécution − 1 j) ; planification à 02 h HE ;
 * - exécution PubMed : ESearch avec historique (requête élargie de 7 j sur `edat`), bissection
 *   au-delà de 10 000 notices (exécutions filles), EFetch par lots de 200, réponse brute
 *   stockée et hachée, ingestion (dédoublonnage), `SearchRecord` (DC-M3-03) même à 0 résultat ;
 * - échec : statut `failed`, `literature.run.failed`, échéance maintenue ; relance (fenêtre
 *   prolongée jusqu'à la veille de la relance : aucun écart) ;
 * - source manuelle : `manual_pending`, tâche `m3.manual_import`, échéance `M3_LIT_MANUAL_IMPORT` ;
 * - échéance `M3_LIT_SEARCH_CYCLE` à chaque exécution terminée ; les précédentes sont `met`.
 *
 * REQ-M3-001, REQ-M3-005, REQ-M3-008, REQ-M3-020.
 *
 * @packageDocumentation
 */
import type { IsoDate, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  M3_MAX_RESULTS_PER_RUN,
  M3_SEARCH_FREQUENCY_DAYS,
  m3SearchCycleVariant,
  addDays,
  literatureRunCompleted,
  literatureRunFailed,
  m3RunCreateBodySchema,
  nextWindow,
  splitWindowIfOver,
  type M3Window,
} from '@biovigil/contracts/m3';
import { meetM3, scheduleM3 } from '../common/deadlines.js';
import {
  audit,
  json,
  m3Fail,
  m3Ref,
  newId,
  nowIso,
  parseM3Input,
  publish,
  sha256Hex,
  todayHe,
  torontoInstant,
  write,
  type M3Platform,
} from '../common/platform.js';
import { PubmedError, type PubmedSearchResult } from '../connectors/pubmed/connector.js';
import { PUBMED_EDAT_OVERLAP_DAYS, PUBMED_EFETCH_BATCH } from '../connectors/pubmed/eutils.js';
import { parsePubmedXml } from '../connectors/pubmed/parser.js';
import type { ParsedRecord } from '../connectors/record.js';
import type { QueryRow, RunRow, SourceRow, StrategyRow } from '../store/model.js';
import type { M3Store } from '../store/store.js';
import { COUNT_ONLY_INGESTOR, type IngestResult, type M3RecordIngestor } from './ingest.js';

const runRef = (id: UUID) => m3Ref('m3_lit_run', id);
const OPEN_STATUSES: RunRow['status'][] = ['scheduled', 'running', 'manual_pending', 'failed'];

/** Paire stratégie × source planifiable. */
export interface PlannedPair {
  strategy: StrategyRow;
  query: QueryRow;
  source: SourceRow;
}

/** Service des exécutions. */
export class RunService {
  /** Ingestion des notices (remplacée par le dédoublonnage, lot M3-07). */
  ingestor: M3RecordIngestor = COUNT_ONLY_INGESTOR;

  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
  ) {}

  async get(id: UUID): Promise<RunRow> {
    const r = await this.store.get('runs', id);
    if (!r) m3Fail('NOT_FOUND', 'run_not_found', { id });
    return r;
  }

  async list(
    ctx: RequestContext,
    filter: { strategyId?: UUID; status?: RunRow['status']; from?: IsoDate; to?: IsoDate } = {},
  ): Promise<RunRow[]> {
    await this.p.authz.assert(ctx, 'm3.run.read');
    return (
      await this.store.list('runs', {
        ...(filter.strategyId ? { strategyId: filter.strategyId } : {}),
        ...(filter.status ? { status: filter.status } : {}),
      })
    )
      .filter(
        (r) =>
          (!filter.from || r.windowTo >= filter.from) && (!filter.to || r.windowFrom <= filter.to),
      )
      .sort(
        (a, b) =>
          a.windowFrom.localeCompare(b.windowFrom) || a.createdAt.localeCompare(b.createdAt),
      );
  }

  /** Exécutions terminées d'une substance pour une source (toutes versions de stratégie). */
  async completedFor(substanceId: UUID, sourceId: UUID): Promise<RunRow[]> {
    const strategies = await this.store.list('strategies', { substanceId });
    const ids = new Set(strategies.map((s) => s.id));
    return (await this.store.list('runs', { sourceId, status: 'completed' }))
      .filter((r) => ids.has(r.strategyId) && r.splitParentRunId === null)
      .sort((a, b) => a.windowTo.localeCompare(b.windowTo));
  }

  /** Paires stratégie active × source à requête (sources API et import manuel). */
  async pairs(): Promise<PlannedPair[]> {
    const out: PlannedPair[] = [];
    for (const strategy of await this.store.list('strategies', { status: 'active' })) {
      if (strategy.deletedAt) continue;
      for (const query of await this.store.list('queries', { strategyId: strategy.id })) {
        if (query.deletedAt) continue;
        const source = await this.store.get('sources', query.sourceId);
        if (!source?.active || source.accessMode === 'manual_review') continue;
        out.push({ strategy, query, source });
      }
    }
    return out;
  }

  /** Fenêtre due d'une paire à une date d'exécution. */
  async windowFor(pair: PlannedPair, runDate: IsoDate): Promise<M3Window> {
    const prev =
      (await this.completedFor(pair.strategy.substanceId, pair.source.id)).at(-1) ?? null;
    return nextWindow(prev, pair.strategy.effectiveFrom ?? runDate, runDate);
  }

  /**
   * Planification quotidienne (travailleur, 02 h HE) : crée et lance l'exécution de chaque paire
   * dont la fréquence est atteinte et qui n'a pas d'exécution en cours.
   */
  async planDue(ctx: RequestContext, runDate: IsoDate = todayHe(this.p)): Promise<RunRow[]> {
    const created: RunRow[] = [];
    for (const pair of await this.pairs()) {
      const open = (
        await this.store.list('runs', { strategyId: pair.strategy.id, sourceId: pair.source.id })
      ).filter((r) => OPEN_STATUSES.includes(r.status) && r.splitParentRunId === null);
      if (open.length > 0) continue;
      const prev = (await this.completedFor(pair.strategy.substanceId, pair.source.id)).at(-1);
      const base = prev?.windowTo ?? addDays(pair.strategy.effectiveFrom ?? runDate, -1);
      // Exécution le jour de l'échéance du cycle (windowTo + fréquence), à 02 h HE : à temps.
      if (runDate < addDays(base, pair.strategy.frequencyDays)) continue;
      created.push(await this.start(ctx, pair, runDate, null));
    }
    return created;
  }

  /** `POST /runs` : exécution immédiate de la fenêtre due. */
  async create(ctx: RequestContext, body: unknown): Promise<RunRow> {
    const input = parseM3Input(m3RunCreateBodySchema, body);
    await this.p.authz.assert(ctx, 'm3.run.execute');
    const pair = (await this.pairs()).find(
      (x) => x.strategy.id === input.strategyId && x.source.id === input.sourceId,
    );
    if (!pair) m3Fail('VALIDATION', 'run_pair_not_active', { ...input });
    const open = (
      await this.store.list('runs', { strategyId: pair.strategy.id, sourceId: pair.source.id })
    ).filter((r) => OPEN_STATUSES.includes(r.status) && r.splitParentRunId === null);
    if (open.length > 0) m3Fail('CONFLICT', 'run_already_open', { runId: open[0]?.id ?? null });
    return this.start(ctx, pair, todayHe(this.p), ctx.actor.kind === 'user' ? ctx.actor.id : null);
  }

  /** Crée l'exécution de la fenêtre due puis la lance (API) ou la met en attente (manuelle). */
  private async start(
    ctx: RequestContext,
    pair: PlannedPair,
    runDate: IsoDate,
    executedById: UUID | null,
  ): Promise<RunRow> {
    const window = await this.windowFor(pair, runDate);
    const manual = pair.source.accessMode !== 'api' || !this.p.pubmed.enabled;
    const row = await this.p.transactions.run(ctx, async (tctx) => {
      const r: RunRow = {
        id: newId(this.p.clock),
        strategyId: pair.strategy.id,
        queryId: pair.query.id,
        sourceId: pair.source.id,
        windowFrom: window.windowFrom,
        windowTo: window.windowTo,
        dateField: pair.source.code === 'pubmed' ? 'edat' : 'entry_date',
        scheduledFor: torontoInstant(runDate, 2),
        startedAt: null,
        completedAt: null,
        executedById,
        status: manual ? 'manual_pending' : 'scheduled',
        reportedCount: null,
        retrievedCount: null,
        newCount: null,
        duplicateCount: null,
        splitParentRunId: null,
        attempts: 0,
        error: null,
        rawAttachmentId: null,
        evidenceAttachmentId: null,
        searchRecordId: null,
        countMismatchJustification: null,
        deadlineId: null,
        createdAt: nowIso(this.p),
      };
      await this.store.insert(tctx, 'runs', r);
      await audit(this.p, tctx, { action: 'create', entity: runRef(r.id), after: json(r) });
      if (manual) await this.openManual(tctx, r);
      return r;
    });
    return manual ? row : this.execute(ctx, row.id);
  }

  /** Tâche et échéance d'une exécution manuelle (Embase, mode dégradé PubMed). */
  private async openManual(tctx: TxRequestContext, run: RunRow) {
    const deadline = await scheduleM3(
      this.p,
      tctx,
      'M3_LIT_MANUAL_IMPORT',
      runRef(run.id),
      todayHe(this.p),
      {
        ownerRole: 'pv_specialist',
      },
    );
    await this.p.tasks.create(tctx, {
      type: 'm3.manual_import',
      entity: runRef(run.id),
      assigneeRole: 'pv_specialist',
      dueAt: deadline.dueAt,
      deadlineId: deadline.id,
      titleParams: { windowFrom: run.windowFrom, windowTo: run.windowTo },
    });
  }

  /** `POST /runs/:id/retry` : relance d'une exécution en échec (fenêtre prolongée). */
  async retry(ctx: RequestContext, id: UUID): Promise<RunRow> {
    await this.p.authz.assert(ctx, 'm3.run.execute');
    const run = await this.get(id);
    if (run.status !== 'failed')
      m3Fail('INVALID_STATE', 'run_not_failed', { id, status: run.status });
    const windowTo = addDays(todayHe(this.p), -1);
    await this.p.transactions.run(ctx, async (tctx) => {
      const after = { ...run, windowTo: windowTo > run.windowTo ? windowTo : run.windowTo };
      await this.store.update(tctx, 'runs', after);
      await audit(this.p, tctx, {
        action: 'update',
        entity: runRef(id),
        before: json({ status: run.status, windowTo: run.windowTo }),
        after: json({ status: 'retry', windowTo: after.windowTo }),
        reason: 'relance après échec',
      });
    });
    return this.execute(ctx, id);
  }

  /** Exécute une exécution API (PubMed). */
  async execute(ctx: RequestContext, id: UUID): Promise<RunRow> {
    const run = await this.get(id);
    const query = await this.store.get('queries', run.queryId);
    const source = await this.store.get('sources', run.sourceId);
    if (!query || !source) m3Fail('NOT_FOUND', 'run_query_not_found', { id });
    const started = await this.p.transactions.run(ctx, async (tctx) => {
      const r: RunRow = {
        ...run,
        status: 'running',
        startedAt: nowIso(this.p),
        attempts: run.attempts + 1,
      };
      await this.store.update(tctx, 'runs', r);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: runRef(id),
        before: { status: run.status },
        after: { status: 'running', attempts: r.attempts },
      });
      return r;
    });
    let fetched: {
      windows: { window: M3Window; count: number; records: ParsedRecord[]; raw: string }[];
    };
    try {
      fetched = await this.fetchPubmed(query.queryText, {
        windowFrom: started.windowFrom,
        windowTo: started.windowTo,
      });
    } catch (e) {
      const code = e instanceof PubmedError ? e.code : 'pubmed.unexpected';
      return this.p.transactions.run(ctx, async (tctx) => {
        const failed: RunRow = { ...started, status: 'failed', error: code };
        await this.store.update(tctx, 'runs', failed);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: runRef(id),
          before: { status: 'running' },
          after: { status: 'failed', error: code },
        });
        await publish(this.p, tctx, literatureRunFailed, {
          runId: id,
          strategyId: run.strategyId,
          sourceCode: source.code,
          attempts: failed.attempts,
          error: code,
        });
        return failed;
      });
    }
    return this.p.transactions.run(ctx, async (tctx) => {
      const split = fetched.windows.length > 1;
      let total: IngestResult = { newCount: 0, duplicateCount: 0 };
      let retrieved = 0;
      let reported = 0;
      const raws: string[] = [];
      for (const part of fetched.windows) {
        reported += part.count;
        retrieved += part.records.length;
        raws.push(part.raw);
        if (split) {
          const child: RunRow = {
            ...started,
            id: newId(this.p.clock),
            windowFrom: part.window.windowFrom,
            windowTo: part.window.windowTo,
            splitParentRunId: id,
            createdAt: nowIso(this.p),
          };
          await this.store.insert(tctx, 'runs', child);
          const r = await this.ingestor.ingest(tctx, child, part.records);
          await this.completeRow(
            tctx,
            child,
            query,
            source,
            part.count,
            part.records.length,
            r,
            part.raw,
          );
          total = {
            newCount: total.newCount + r.newCount,
            duplicateCount: total.duplicateCount + r.duplicateCount,
          };
        } else {
          total = await this.ingestor.ingest(tctx, started, part.records);
        }
      }
      return this.completeRow(
        tctx,
        started,
        query,
        source,
        reported,
        retrieved,
        total,
        raws.join('\n'),
      );
    });
  }

  /** ESearch + bissection + EFetch par lots (hors transaction). */
  private async fetchPubmed(term: string, window: M3Window) {
    const out: { window: M3Window; count: number; records: ParsedRecord[]; raw: string }[] = [];
    const queue: M3Window[] = [window];
    while (queue.length) {
      const w = queue.shift() as M3Window;
      const first = w.windowFrom === window.windowFrom;
      const from = first ? addDays(w.windowFrom, -PUBMED_EDAT_OVERLAP_DAYS) : w.windowFrom;
      const history: PubmedSearchResult = await this.p.pubmed.esearch(term, {
        from,
        to: w.windowTo,
      });
      const parts = splitWindowIfOver(history.count, w, M3_MAX_RESULTS_PER_RUN);
      if (parts.length > 1) {
        queue.unshift(...parts);
        continue;
      }
      const records: ParsedRecord[] = [];
      const raw: string[] = [];
      for (let start = 0; start < history.count; start += PUBMED_EFETCH_BATCH) {
        const xml = await this.p.pubmed.efetch(history, start, PUBMED_EFETCH_BATCH);
        raw.push(xml);
        records.push(...parsePubmedXml(xml));
      }
      out.push({ window: w, count: history.count, records, raw: raw.join('\n') });
    }
    return { windows: out };
  }

  /**
   * Termine une exécution : réponse brute stockée et hachée, `SearchRecord` (même à 0),
   * `literature.run.completed`, échéance du cycle suivant ; cycles précédents satisfaits.
   */
  async completeRow(
    tctx: TxRequestContext,
    run: RunRow,
    query: QueryRow,
    source: SourceRow,
    reportedCount: number,
    retrievedCount: number,
    ingest: IngestResult,
    raw: string | null,
    extra: Partial<RunRow> = {},
  ): Promise<RunRow> {
    const now = nowIso(this.p);
    let rawAttachmentId = extra.rawAttachmentId ?? null;
    if (raw !== null && !rawAttachmentId) {
      const stored = await this.p.storage.put(tctx, {
        bytes: new TextEncoder().encode(raw),
        mime: 'application/xml',
        filename: `m3-run-${run.id}.xml`,
      });
      rawAttachmentId = stored.fileId;
    }
    const record = await this.p.searchRecords.create(tctx, {
      source: 'literature',
      sourceModule: 'm3',
      query: query.queryText,
      runAt: (extra.completedAt ?? now) as never,
      resultsCount: retrievedCount,
      ...(run.executedById ? { reviewerId: run.executedById } : {}),
      detailRef: runRef(run.id),
    });
    const strategy = await this.store.get('strategies', run.strategyId);
    const done: RunRow = {
      ...run,
      ...extra,
      status: 'completed',
      completedAt: extra.completedAt ?? now,
      reportedCount,
      retrievedCount,
      newCount: ingest.newCount,
      duplicateCount: ingest.duplicateCount,
      rawAttachmentId,
      searchRecordId: record.id,
      error: null,
    };
    if (run.splitParentRunId === null && strategy) {
      // Cycles précédents (même substance et source) satisfaits ; cycle suivant planifié.
      for (const prev of await this.completedFor(strategy.substanceId, source.id)) {
        await meetM3(this.p, tctx, runRef(prev.id), 'M3_LIT_SEARCH_CYCLE', {
          ref: run.id,
          metAt: done.completedAt as never,
        });
      }
      await meetM3(this.p, tctx, runRef(run.id), 'M3_LIT_MANUAL_IMPORT', { ref: record.id });
      // Fréquence 1 à 14 j : variante déclarée de la règle ; au-delà (justification signée) :
      // jour 0 décalé, justifié dans la note.
      const variant = m3SearchCycleVariant(strategy.frequencyDays);
      const shift = variant ? 0 : strategy.frequencyDays - M3_SEARCH_FREQUENCY_DAYS.default;
      const deadline = await scheduleM3(
        this.p,
        tctx,
        'M3_LIT_SEARCH_CYCLE',
        runRef(run.id),
        addDays(done.windowTo, shift),
        {
          ownerRole: 'pv_specialist',
          ...(variant ? { variant } : {}),
          ...(shift !== 0
            ? {
                note: `windowTo ${done.windowTo} + fréquence ${strategy.frequencyDays} j (au-delà de 14 j : jour 0 décalé de ${shift} j)`,
              }
            : {}),
        },
      );
      done.deadlineId = deadline.id;
    }
    await this.store.update(tctx, 'runs', done);
    await audit(this.p, tctx, {
      action: 'status_change',
      entity: runRef(run.id),
      before: { status: run.status },
      after: json({
        status: 'completed',
        reportedCount,
        retrievedCount,
        newCount: ingest.newCount,
        searchRecordId: record.id,
        rawSha256: raw === null ? null : sha256Hex(raw),
      }),
    });
    if (run.splitParentRunId === null) {
      await publish(this.p, tctx, literatureRunCompleted, {
        runId: run.id,
        strategyId: run.strategyId,
        sourceCode: source.code,
        windowFrom: done.windowFrom,
        windowTo: done.windowTo,
        reportedCount,
        retrievedCount,
        newCount: ingest.newCount,
        searchRecordId: record.id,
      });
    }
    return done;
  }

  /** Accès pour l'import manuel (lot M3-06). */
  async writeContext<T>(
    ctx: RequestContext,
    permission: string,
    fn: (tctx: TxRequestContext) => Promise<T>,
  ) {
    return write(this.p, ctx, permission, undefined, fn);
  }
}
