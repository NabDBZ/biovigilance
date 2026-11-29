/**
 * Veille des autorités étrangères (lot M2-15 ; M2 §3.5 étape 1, §6, §11, §12 point 10 ;
 * REQ-M2-022) :
 *
 * - **paramétrage** des autorités de la liste de Santé Canada (méthode, URL, cycle ≤ 72 h,
 *   désactivation motivée et auditée ; `admin_system` : paramétrage technique seulement, jamais
 *   l'activation) ;
 * - **cycles** : échéance `M2_FOREIGN_WATCH_CYCLE` par autorité (24 h ; un cycle plus court
 *   plafonne l'échéance ; un cycle plus long garde 24 h, valeur prudente) ; pour une autorité en
 *   revue manuelle, une tâche `m2.foreign_watch.manual_review` accompagne chaque cycle ;
 * - **connecteurs** RSS/Atom et JSON : 3 tentatives à délai croissant, puis échec consigné et
 *   tâche de revue manuelle ; le cycle n'est fait qu'après une exécution réussie ou une revue
 *   manuelle **avec preuve** ;
 * - **chaque cycle laisse une preuve** : `M2ForeignWatchRun` (ajout seulement) et `SearchRecord`
 *   (source `foreign_authority`), même avec 0 résultat ; `safety.foreign_watch.completed` ;
 * - **filtre par ingrédient actif** (noms FR et EN des substances de Biomed) et boîte de tri.
 *
 * Liste des autorités : seules les 13 autorités nommées par la spec sont amorcées (M2-01) ; les
 * 9 autres de la liste officielle (S14) ne figurent pas dans les specs et restent à saisir par le
 * paramétrage (aucune n'est inventée ; `docs/specs/m2-foreign-sources.md`).
 *
 * @packageDocumentation
 */
import type { JsonValue, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  M2_FOREIGN_WATCH_HOURS,
  m2ForeignAuthorityBodySchema,
  m2ForeignWatchInboxQuerySchema,
  m2ForeignWatchItemDismissBodySchema,
  m2ForeignWatchRunBodySchema,
  m2ForeignWatchRunListQuerySchema,
  safetyForeignWatchCompleted,
} from '@biovigil/contracts/m2';
import {
  audit,
  fail,
  m2Ref,
  newId,
  nowIso,
  paginate,
  parseInput,
  publish,
  write,
  easternDate,
  type M2Platform,
} from '../common/platform.js';
import type {
  ForeignAuthorityRecord,
  ForeignWatchItemRecord,
  ForeignWatchRunRecord,
} from '../store/model.js';
import type { M2Store } from '../store/store.js';
import {
  defaultConnectors,
  matchIngredients,
  type WatchConnector,
  type WatchFeedItem,
} from './connectors.js';

const authRef = (id: string) => m2Ref('m2_foreign_authority', id);
const runRef = (id: string) => m2Ref('m2_foreign_watch_run', id);
const HOUR_MS = 3_600_000;

/** Noms des ingrédients actifs de Biomed (substances communes de M0). */
export interface IngredientPort {
  list(): Promise<{ substanceId: string; names: string[] }[]>;
}

/** Dépendances de la veille. */
export interface ForeignWatchDeps {
  ingredients: IngredientPort;
  connectors?: Partial<Record<string, WatchConnector>>;
  /** Attente entre deux tentatives (ms) ; injectée pour les tests. */
  sleep?: (ms: number) => Promise<void>;
  /** Délais entre tentatives (3 tentatives : 2 attentes). */
  retryDelaysMs?: readonly number[];
}

/** Vue d'une autorité (contrat `m2ForeignAuthoritySchema`). */
export function authorityView(
  a: ForeignAuthorityRecord,
  extra: { lastRun?: ForeignWatchRunRecord; nextDueAt?: string } = {},
) {
  return {
    id: a.id,
    code: a.code,
    name: a.name,
    country: a.country,
    partA: a.partA,
    partB: a.partB,
    partC: a.partC,
    humanDrugs: a.humanDrugs,
    method: a.method,
    sourceUrls: a.sourceUrls,
    checkEveryHours: a.checkEveryHours,
    hcListVersion: a.hcListVersion,
    active: a.active,
    inactiveJustification: a.inactiveJustification,
    lastRunAt: extra.lastRun?.runAt ?? null,
    lastRunStatus: (extra.lastRun?.status ?? null) as never,
    nextDueAt: extra.nextDueAt ?? null,
  };
}

/** Vue d'une exécution (contrat `m2ForeignWatchRunSchema`). */
export function watchRunView(r: ForeignWatchRunRecord) {
  return {
    id: r.id,
    authorityId: r.authorityId,
    runAt: r.runAt,
    windowFrom: r.windowFrom,
    windowTo: r.windowTo,
    method: r.method,
    itemsScanned: r.itemsScanned,
    itemsMatched: r.itemsMatched,
    status: r.status as never,
    error: r.error,
    reviewerId: r.reviewerId,
    searchRecordId: r.searchRecordId,
    evidenceAttachmentId: r.evidenceAttachmentId,
  };
}

/** Veille des autorités étrangères. */
export class ForeignWatchService {
  private readonly connectors: Partial<Record<string, WatchConnector>>;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly delays: readonly number[];

  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
    private readonly deps: ForeignWatchDeps,
  ) {
    this.connectors = deps.connectors ?? defaultConnectors();
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.delays = deps.retryDelaysMs ?? [5_000, 30_000];
  }

  private async lastRun(authorityId: string, okOnly = false) {
    return (await this.store.find('foreignWatchRun', { authorityId }))
      .filter((r) => !okOnly || r.status !== 'failed')
      .sort((a, b) => (a.runAt < b.runAt ? 1 : -1))[0];
  }

  private async openCycle(a: ForeignAuthorityRecord) {
    return (await this.p.deadlines.listForEntity(authRef(a.id))).find(
      (d) =>
        d.rule === 'M2_FOREIGN_WATCH_CYCLE' &&
        (d.status === 'open' || (d.status === 'missed' && !d.metAt)),
    );
  }

  private async view(a: ForeignAuthorityRecord) {
    const lastRun = await this.lastRun(a.id);
    const cycle = await this.openCycle(a);
    return authorityView(a, {
      ...(lastRun ? { lastRun } : {}),
      ...(cycle ? { nextDueAt: cycle.dueAt } : {}),
    });
  }

  private async byCode(code: string): Promise<ForeignAuthorityRecord> {
    const [a] = await this.store.find('foreignAuthority', { code });
    if (!a) fail('NOT_FOUND', 'foreign_authority_not_found', { code });
    return a;
  }

  /** Planifie le cycle suivant (et la tâche de revue d'une autorité en revue manuelle). */
  private async scheduleCycle(tctx: TxRequestContext, a: ForeignAuthorityRecord, from: string) {
    if (!a.active || (await this.openCycle(a))) return false;
    const due = new Date(Date.parse(from) + a.checkEveryHours * HOUR_MS).toISOString();
    const d = await this.p.deadlines.schedule(tctx, {
      rule: 'M2_FOREIGN_WATCH_CYCLE',
      entity: authRef(a.id),
      day0: easternDate(from),
      day0At: from,
      owner: { role: 'pv_specialist' },
      ...(a.checkEveryHours < M2_FOREIGN_WATCH_HOURS.default ? { notAfter: due } : {}),
    });
    if (!this.connectors[a.method] || a.sourceUrls.length === 0) {
      await this.p.tasks.create(tctx, {
        type: 'm2.foreign_watch.manual_review',
        entity: authRef(a.id),
        titleParams: { authority: a.code },
        assigneeRole: 'pv_specialist',
        deadlineId: d.id,
        dueAt: d.dueAt,
        priority: 'high',
      });
    }
    return true;
  }

  private async meetCycle(tctx: TxRequestContext, a: ForeignAuthorityRecord, runId: string) {
    for (const d of await this.p.deadlines.listForEntity(authRef(a.id))) {
      if (d.rule === 'M2_FOREIGN_WATCH_CYCLE' && (d.status === 'open' || d.status === 'missed')) {
        await this.p.deadlines.markMet(tctx, d.id, {
          kind: 'entity_state',
          ref: `m2_foreign_watch_run:${runId}`,
        });
      }
    }
  }

  async listAuthorities(ctx: RequestContext, query: unknown = {}) {
    await this.p.authz.assert(ctx, 'm2.foreign_authority.read');
    const all = (await this.store.find('foreignAuthority')).sort((a, b) =>
      a.code < b.code ? -1 : 1,
    );
    const page = paginate(all, (query ?? {}) as { cursor?: string; limit?: number });
    return { ...page, items: await Promise.all(page.items.map((a) => this.view(a))) };
  }

  async getAuthority(ctx: RequestContext, code: string) {
    await this.p.authz.assert(ctx, 'm2.foreign_authority.read');
    return this.view(await this.byCode(code));
  }

  /** `PUT /foreign-authorities/:code` : paramétrage ; désactivation motivée (pv_head seulement). */
  async putAuthority(ctx: RequestContext, code: string, body: unknown) {
    const input = parseInput(m2ForeignAuthorityBodySchema, body);
    const a = await this.byCode(code);
    return write(
      this.p,
      ctx,
      'm2.foreign_authority.manage',
      { entity: authRef(a.id) },
      async (tctx) => {
        const technicalOnly =
          ctx.actor.roles.includes('admin_system') && !ctx.actor.roles.includes('pv_head');
        if (technicalOnly && input.active !== a.active) {
          fail('FORBIDDEN', 'foreign_authority_activation_requires_pv_head', { code });
        }
        const next: ForeignAuthorityRecord = {
          ...a,
          method: input.method,
          sourceUrls: input.sourceUrls,
          checkEveryHours: input.checkEveryHours,
          active: input.active,
          inactiveJustification: input.active ? null : (input.inactiveJustification ?? null),
          updatedAt: nowIso(this.p.clock),
        };
        await this.store.update(tctx, 'foreignAuthority', next);
        await audit(this.p, tctx, {
          action: 'update',
          entity: authRef(a.id),
          before: {
            method: a.method,
            sourceUrls: a.sourceUrls,
            checkEveryHours: a.checkEveryHours,
            active: a.active,
          },
          after: {
            method: next.method,
            sourceUrls: next.sourceUrls,
            checkEveryHours: next.checkEveryHours,
            active: next.active,
          },
          reason: input.active
            ? 'foreign_authority_configured'
            : (input.inactiveJustification ?? ''),
        });
        if (next.active) await this.scheduleCycle(tctx, next, nowIso(this.p.clock));
        return this.view(next);
      },
    );
  }

  async listRuns(ctx: RequestContext, query: unknown) {
    const q = parseInput(m2ForeignWatchRunListQuerySchema, query);
    await this.p.authz.assert(ctx, 'm2.foreign_authority.read');
    const runs = (
      await this.store.find('foreignWatchRun', q.authorityId ? { authorityId: q.authorityId } : {})
    )
      .filter((r) => !q.since || r.runAt >= q.since)
      .sort((a, b) => (a.runAt < b.runAt ? 1 : -1));
    return paginate(runs.map(watchRunView), q);
  }

  /** Enregistre une exécution : `SearchRecord`, exécution, éléments retenus, preuve du cycle. */
  private async insertRun(
    tctx: TxRequestContext,
    a: ForeignAuthorityRecord,
    input: {
      windowFrom: string;
      windowTo: string;
      status: 'ok' | 'failed' | 'manual_done';
      itemsScanned: number;
      items: { item: WatchFeedItem; substanceIds: string[] }[];
      itemsMatched?: number;
      error?: string;
      evidenceAttachmentId?: string;
      reviewerId?: string;
    },
  ): Promise<ForeignWatchRunRecord> {
    if (!this.p.searchRecords) fail('INVALID_STATE', 'search_records_not_connected');
    const id = newId(this.p.clock);
    const runAt = nowIso(this.p.clock);
    const matched = input.itemsMatched ?? input.items.length;
    const sr = await this.p.searchRecords.create(tctx, {
      source: 'foreign_authority',
      sourceModule: 'm2',
      query:
        `${a.code} ${a.method} ${input.windowFrom}..${input.windowTo} ${a.sourceUrls.join(' ')}`.trim(),
      runAt: runAt as never,
      resultsCount: matched,
      ...(input.reviewerId ? { reviewerId: input.reviewerId as UUID } : {}),
      detailRef: runRef(id),
    });
    const run: ForeignWatchRunRecord = {
      id,
      authorityId: a.id,
      runAt,
      windowFrom: input.windowFrom,
      windowTo: input.windowTo,
      method: a.method,
      itemsScanned: input.itemsScanned,
      itemsMatched: matched,
      status: input.status,
      error: input.error ?? null,
      reviewerId: input.reviewerId ?? null,
      searchRecordId: sr.id,
      evidenceAttachmentId: input.evidenceAttachmentId ?? null,
      deletedAt: null,
      deletedReason: null,
    };
    await this.store.insert(tctx, 'foreignWatchRun', run);
    for (const { item, substanceIds } of input.items) {
      const rec: ForeignWatchItemRecord = {
        id: newId(this.p.clock),
        watchRunId: id,
        authorityId: a.id,
        title: item.title.slice(0, 1000),
        sourceUrl: item.url ?? null,
        publishedAt: item.publishedAt ?? null,
        matchedSubstanceIds: substanceIds,
        foreignActionId: null,
        dismissedAt: null,
        dismissReason: null,
        createdAt: runAt,
        deletedAt: null,
        deletedReason: null,
      };
      await this.store.insert(tctx, 'foreignWatchItem', rec);
    }
    await audit(this.p, tctx, {
      action: 'create',
      entity: runRef(id),
      after: {
        authority: a.code,
        status: run.status,
        itemsScanned: run.itemsScanned,
        itemsMatched: matched,
        searchRecordId: sr.id,
      } as JsonValue,
    });
    await publish(this.p, tctx, safetyForeignWatchCompleted, {
      runId: id as UUID,
      authorityCode: a.code,
      status: run.status as never,
      itemsMatched: matched,
    });
    if (run.status !== 'failed') {
      await this.meetCycle(tctx, a, id);
      await this.scheduleCycle(tctx, a, runAt);
    } else {
      await this.p.tasks.create(tctx, {
        type: 'm2.foreign_watch.manual_review',
        entity: authRef(a.id),
        titleParams: { authority: a.code },
        assigneeRole: 'pv_specialist',
        priority: 'high',
      });
    }
    return run;
  }

  /** `POST /foreign-watch-runs` : revue manuelle avec preuve (le cycle est fait après la preuve). */
  async recordManualRun(ctx: RequestContext, body: unknown) {
    const input = parseInput(m2ForeignWatchRunBodySchema, body);
    if (input.windowTo < input.windowFrom) fail('VALIDATION', 'window_invalid', {});
    if (input.itemsMatched > input.itemsScanned) fail('VALIDATION', 'items_matched_invalid', {});
    return write(this.p, ctx, 'm2.foreign_watch.review', undefined, async (tctx) => {
      const a = await this.store.get('foreignAuthority', input.authorityId);
      if (!a || a.deletedAt) fail('NOT_FOUND', 'foreign_authority_not_found', {});
      const run = await this.insertRun(tctx, a, {
        windowFrom: new Date(input.windowFrom).toISOString(),
        windowTo: new Date(input.windowTo).toISOString(),
        status: 'manual_done',
        itemsScanned: input.itemsScanned,
        itemsMatched: input.itemsMatched,
        items: [],
        evidenceAttachmentId: input.evidenceAttachmentId,
        reviewerId: ctx.actor.id,
      });
      return watchRunView(run);
    });
  }

  /** Exécute le connecteur d'une autorité (3 tentatives à délai croissant). */
  private async fetchWithRetry(
    connector: WatchConnector,
    urls: readonly string[],
  ): Promise<{ items: WatchFeedItem[] } | { error: string }> {
    let lastError = 'unknown';
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const items: WatchFeedItem[] = [];
        for (const url of urls) items.push(...(await connector.fetchItems(url)));
        return { items };
      } catch (e) {
        // Code technique seulement (jamais de contenu de page).
        lastError = (e instanceof Error ? e.message : 'error').slice(0, 100);
        if (attempt < 2) await this.sleep(this.delays[attempt] ?? 0);
      }
    }
    return { error: lastError };
  }

  /**
   * Tâche de fond `foreign_watch_due` : exécute les connecteurs dont le cycle est dû, planifie les
   * cycles manquants et compte les cycles manqués.
   */
  async runDue(ctx: RequestContext): Promise<Record<string, number>> {
    const now = nowIso(this.p.clock);
    let runs = 0;
    let failed = 0;
    let missed = 0;
    let scheduled = 0;
    const ingredients = await this.deps.ingredients.list();
    for (const a of await this.store.find('foreignAuthority', { active: true })) {
      const last = await this.lastRun(a.id, true);
      const cycle = await this.openCycle(a);
      if (cycle && cycle.dueAt < now) missed += 1;
      const connector = this.connectors[a.method];
      const due = !last || Date.parse(last.runAt) + a.checkEveryHours * HOUR_MS <= Date.parse(now);
      if (connector && a.sourceUrls.length > 0 && due) {
        const windowFrom =
          last?.windowTo ?? new Date(Date.parse(now) - a.checkEveryHours * HOUR_MS).toISOString();
        const fetched = await this.fetchWithRetry(connector, a.sourceUrls);
        await this.p.transactions.run(ctx, async (tctx) => {
          if ('error' in fetched) {
            await this.insertRun(tctx, a, {
              windowFrom,
              windowTo: now,
              status: 'failed',
              itemsScanned: 0,
              items: [],
              error: fetched.error,
            });
            failed += 1;
            return;
          }
          const inWindow = fetched.items.filter(
            (i) => !i.publishedAt || (i.publishedAt > windowFrom && i.publishedAt <= now),
          );
          const items = inWindow
            .map((item) => ({ item, substanceIds: matchIngredients(item, ingredients) }))
            .filter((x) => x.substanceIds.length > 0);
          await this.insertRun(tctx, a, {
            windowFrom,
            windowTo: now,
            status: 'ok',
            itemsScanned: inWindow.length,
            items,
          });
          runs += 1;
        });
      } else if (!cycle) {
        await this.p.transactions.run(ctx, async (tctx) => {
          if (await this.scheduleCycle(tctx, a, last?.runAt ?? now)) scheduled += 1;
        });
      }
    }
    return { runs, failed, missed, scheduled };
  }

  /** Boîte de tri : éléments ni convertis en mesure ni écartés. */
  async inbox(ctx: RequestContext, query: unknown) {
    const q = parseInput(m2ForeignWatchInboxQuerySchema, query);
    await this.p.authz.assert(ctx, 'm2.foreign_watch.review');
    const authorities = new Map(
      (await this.store.find('foreignAuthority')).map((a) => [a.id, a.code]),
    );
    const items = (await this.store.find('foreignWatchItem'))
      .filter((i) => !i.foreignActionId && !i.dismissedAt)
      .filter((i) => !q.authority || authorities.get(i.authorityId) === q.authority)
      .filter((i) => !q.since || i.createdAt >= q.since)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .map((i) => ({
        id: i.id,
        watchRunId: i.watchRunId,
        authorityCode: authorities.get(i.authorityId) ?? '',
        title: i.title,
        sourceUrl: i.sourceUrl,
        publishedAt: i.publishedAt,
        matchedSubstanceIds: i.matchedSubstanceIds,
      }));
    return paginate(items, {});
  }

  /** `POST /foreign-watch/inbox/:id/dismiss` : élément écarté au tri (motif audité). */
  async dismissItem(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2ForeignWatchItemDismissBodySchema, body);
    return write(this.p, ctx, 'm2.foreign_watch.review', undefined, async (tctx) => {
      const i = await this.store.get('foreignWatchItem', id);
      if (!i || i.deletedAt) fail('NOT_FOUND', 'foreign_watch_item_not_found', { id });
      if (i.dismissedAt || i.foreignActionId)
        fail('INVALID_STATE', 'foreign_watch_item_triaged', { id });
      const next = { ...i, dismissedAt: nowIso(this.p.clock), dismissReason: input.reason };
      await this.store.update(tctx, 'foreignWatchItem', next);
      await audit(this.p, tctx, {
        action: 'update',
        entity: runRef(i.watchRunId),
        after: { itemId: id, dismissed: true },
        reason: input.reason,
      });
      return { ok: true as const };
    });
  }
}
