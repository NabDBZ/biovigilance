/**
 * Application d'une exécution de connecteur (lot M5-07, côté API) : `M5Source`, `M5IngestionRun`,
 * `SearchRecord` (un par exécution, DC-M3-03) et `M5SearchRecordDetail`, observations et
 * historique, disjoncteur (`connector_failure` après 2 échecs consécutifs, `critical` après 48 h),
 * puis correspondance avec la liste de veille (lot M5-26) et classement réglementaire (lot M5-27).
 *
 * Le résultat vient du moteur du travailleur (`apps/worker/src/m5/runner`) ; sa forme est reprise
 * ici ({@link IngestionRunInput}) en attendant un contrat partagé (`packages/contracts/src/m5`).
 *
 * @packageDocumentation
 */
import type {
  RequestContext,
  SearchRecordSource,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  regwatchExternalProductChanged,
  regwatchIngestionCompleted,
  regwatchIngestionFailed,
  regwatchRecallDetected,
  regwatchRegchangeDetected,
  regwatchSearchRecorded,
  type M5DocKind,
  type M5Severity,
  type M5WatchRole,
} from '@biovigil/contracts/m5';
import { dayToDate, torontoDay } from '../common/dates.js';
import { audit, m5Ref, newId, publish, write, type M5Platform } from '../common/platform.js';
import { scoreItem } from '../regchange/score.js';
import type {
  ExternalDrugProductRow,
  IngestionRunRow,
  M5Store,
  RecallRow,
  RegulatoryItemRow,
  SourceRow,
  WatchlistEntryRow,
} from '../store/store.js';
import { raiseAlert } from '../watch/alerts.js';
import type { ReferenceService } from '../reference/reference.service.js';
import { ObservationApplier } from './observations.js';

/** Options d'application d'une exécution (commande `apply_run` du travailleur). */
export interface ApplyRunOptions {
  /** Identifiant réservé par `POST /sources/:code/run` ou `/upload`. */
  runId?: string;
  /** Curseur à conserver (état des observations pour la comparaison suivante). */
  cursor?: { state: Record<string, unknown> };
  /**
   * Téléversement dont la permission (`m5.source.upload`) a déjà été contrôlée à la demande :
   * le contexte porte l'utilisateur, aucune nouvelle vérification.
   */
  preauthorized?: boolean;
}

/** Changement d'une observation (forme du moteur du travailleur). */
export interface ObservedChangeInput {
  observation: {
    table: string;
    key: string;
    normalized: Record<string, unknown>;
    contentHash: string;
  };
  change: {
    kind: 'new' | 'changed' | 'removed' | 'unchanged';
    fields?: { field: string; old?: unknown; new?: unknown }[];
  };
}

/** Résultat d'une exécution (forme de `RunResult` du travailleur). */
export interface IngestionRunInput {
  status: 'success' | 'failed' | 'skipped_unchanged' | 'skipped_disabled' | 'manual';
  connectorKey: string;
  trigger: 'schedule' | 'manual' | 'upload' | 'backfill';
  rawObjects: { objectKey: string; sha256: string }[];
  changes: ObservedChangeInput[];
  itemsFetched: number;
  itemsNew: number;
  itemsChanged: number;
  searchRecord?: {
    source: string;
    sourceDetail: string;
    query: string;
    endpointUrl?: string;
    resultsCount: number;
    resultSummary: string;
  };
  error?: string;
}

const SOURCE_MAP: Record<string, SearchRecordSource> = {
  bdpp: 'bdpp',
  recalls: 'recalls',
  gazette: 'gazette',
  gsur: 'gsur',
  noc: 'noc',
  shortages: 'shortages',
};

/** Service d'ingestion. */
export class IngestionService {
  private readonly extra: ObservationApplier;

  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
    reference?: ReferenceService,
  ) {
    this.extra = new ObservationApplier(p, store, reference);
  }

  /** Source (créée **désactivée** si absente, QO-57). */
  async ensureSource(
    tctx: TxRequestContext,
    code: string,
    connectorKey: string,
  ): Promise<SourceRow> {
    const existing = (await this.store.sources.list({ code }))[0];
    if (existing) return existing;
    const s: SourceRow = {
      id: newId(this.p.clock),
      code,
      connectorKey,
      name: connectorKey,
      baseUrl: '',
      format: 'json',
      publisherFrequency: 'à confirmer',
      pollCron: '0 2 * * *',
      licence: 'à confirmer',
      attribution: null,
      enabled: false,
      config: {},
      lastSuccessAt: null,
      lastFailureAt: null,
      consecutiveFailures: 0,
      verification: 'to_confirm',
    };
    await this.store.sources.save(tctx, s);
    return s;
  }

  /** Applique une exécution ; `actor` = utilisateur pour un téléversement (mode dégradé). */
  async applyRun(
    ctx: RequestContext,
    sourceCode: string,
    run: IngestionRunInput,
    opts: ApplyRunOptions = {},
  ): Promise<IngestionRunRow> {
    const permission = run.trigger === 'upload' && !opts.preauthorized ? 'm5.source.upload' : null;
    return write(this.p, ctx, permission, undefined, async (tctx) => {
      const now = this.p.clock.now();
      const source = await this.ensureSource(tctx, sourceCode, run.connectorKey);
      const runId = opts.runId ?? newId(this.p.clock);
      const detailId = newId(this.p.clock);
      const performedBy = run.trigger === 'upload' ? 'user' : `connector:${run.connectorKey}`;
      const sr = run.searchRecord ?? {
        source: 'web',
        sourceDetail: run.connectorKey,
        query: `${sourceCode} (${run.status})`,
        resultsCount: 0,
        resultSummary: run.error ? `échec : ${run.error}` : run.status,
      };
      const { id: searchRecordId } = await this.p.searchRecords.create(tctx, {
        source: SOURCE_MAP[sr.source] ?? 'web',
        sourceModule: 'm5',
        query: sr.query,
        runAt: now.toISOString(),
        resultsCount: sr.resultsCount,
        detailRef: m5Ref('search', detailId),
      });
      await this.store.searchDetails.save(tctx, {
        id: detailId,
        searchRecordId,
        sourceDetail: sr.sourceDetail,
        queryText: sr.query,
        queryParams: null,
        endpointUrl: sr.endpointUrl ?? null,
        performedBy,
        performedAt: now,
        responseSha256: run.rawObjects[0]?.sha256 ?? null,
        responseObjectKey: run.rawObjects[0]?.objectKey ?? null,
        resultSummary: sr.resultSummary,
        conclusion: null,
        legacy: false,
        importedFrom: null,
        importedSha256: null,
        verification: 'confirmed',
      });
      const failed = run.status === 'failed';
      const row: IngestionRunRow = {
        id: runId,
        sourceId: source.id,
        startedAt: now,
        finishedAt: now,
        status: failed
          ? 'failed'
          : run.status === 'skipped_disabled'
            ? 'skipped_unchanged'
            : run.status,
        trigger: run.trigger,
        cursor: failed ? null : ((opts.cursor as never) ?? null),
        itemsFetched: run.itemsFetched,
        itemsNew: run.itemsNew,
        itemsChanged: run.itemsChanged,
        rawObjectKeys: run.rawObjects.map((r) => r.objectKey),
        rawSha256: run.rawObjects.map((r) => r.sha256),
        httpEtag: null,
        httpLastModified: null,
        error: run.error ?? null,
        searchRecordId,
      };
      await this.store.ingestionRuns.save(tctx, row);
      const nextSource: SourceRow = failed
        ? { ...source, consecutiveFailures: source.consecutiveFailures + 1, lastFailureAt: now }
        : { ...source, consecutiveFailures: 0, lastSuccessAt: now };
      await this.store.sources.save(tctx, nextSource);
      await audit(this.p, tctx, {
        action: run.trigger === 'upload' ? 'import' : 'create',
        entity: m5Ref('ingestion_run', runId),
        after: {
          sourceCode,
          status: row.status,
          itemsNew: row.itemsNew,
          itemsChanged: row.itemsChanged,
          searchRecordId,
        },
      });
      await publish(this.p, tctx, regwatchSearchRecorded, {
        searchRecordId: searchRecordId as UUID,
        sourceDetail: sr.sourceDetail,
        performedBy,
      });
      const evt = {
        runId: runId as UUID,
        sourceCode,
        status: row.status,
        itemsNew: row.itemsNew,
        itemsChanged: row.itemsChanged,
      };
      if (failed) {
        await publish(this.p, tctx, regwatchIngestionFailed, { ...evt, error: 'connector_error' });
        if (nextSource.consecutiveFailures >= 2) {
          const longOutage = Boolean(
            source.lastSuccessAt && now.getTime() - source.lastSuccessAt.getTime() > 48 * 3_600_000,
          );
          await raiseAlert(this.p, this.store, tctx, {
            type: 'connector_failure',
            severity: longOutage ? 'critical' : 'high',
            dedupKey: `connector_failure:${sourceCode}:${torontoDay(now)}`,
            title: `Connecteur ${sourceCode} en échec`,
            summary: `${nextSource.consecutiveFailures} échecs consécutifs ; mode dégradé : téléversement manuel.`,
            entityType: 'M5Source',
            entityId: source.id,
            runId,
          });
        }
        return row;
      }
      await publish(this.p, tctx, regwatchIngestionCompleted, evt);
      for (const c of run.changes) await this.applyChange(tctx, source, runId, c);
      return row;
    });
  }

  private async applyChange(
    tctx: TxRequestContext,
    source: SourceRow,
    runId: string,
    c: ObservedChangeInput,
  ) {
    if (c.change.kind === 'unchanged') return;
    if (this.extra.handles(c.observation.table)) {
      await this.extra.apply(tctx, source, runId, c);
      return;
    }
    // Disparition d'un produit, d'un rappel ou d'un avis : historique conservé, rien à créer.
    if (c.change.kind === 'removed') return;
    const n = c.observation.normalized;
    const now = this.p.clock.now();
    if (c.observation.table === 'externalProducts') {
      const prev = await this.store.externalProducts.get(c.observation.key);
      const row: ExternalDrugProductRow = {
        drugCode: Number(n.drugCode),
        din: (n.din as string | null) ?? null,
        brandName: String(n.brandName),
        companyCode: null,
        companyName: String(n.companyName),
        productCategorization: null,
        className: null,
        status: String(n.status),
        statusDate: n.statusDate ? dayToDate(String(n.statusDate).slice(0, 10)) : null,
        originalMarketDate: null,
        schedules: [],
        ingredients: (n.ingredients as never) ?? [],
        forms: [],
        routes: [],
        atc: null,
        lastUpdateDate: n.lastUpdateDate ? dayToDate(String(n.lastUpdateDate).slice(0, 10)) : null,
        firstSeenAt: prev?.firstSeenAt ?? now,
        lastSeenAt: now,
        contentHash: c.observation.contentHash,
      };
      await this.store.externalProducts.save(tctx, row);
      for (const f of c.change.fields ?? []) {
        await this.store.externalChanges.save(tctx, {
          id: newId(this.p.clock),
          drugCode: row.drugCode,
          field: f.field,
          oldValue: f.old === undefined ? null : String(f.old),
          newValue: f.new === undefined ? null : String(f.new),
          detectedAt: now,
          runId,
        });
      }
      await this.matchProduct(tctx, row, c, runId);
    } else if (c.observation.table === 'recalls') {
      const row: RecallRow = {
        nid: String(n.nid),
        title: String(n.title),
        url: String(n.url),
        organization: String(n.organization),
        product: (n.product as string | null) ?? null,
        issue: (n.issue as string | null) ?? null,
        category: (n.category as string | null) ?? null,
        recallClass: (n.recallClass as string | null) ?? null,
        lastUpdated: new Date(String(n.lastUpdated)),
        archived: Boolean(n.archived),
        lang: String(n.lang ?? 'fr'),
        contentHash: c.observation.contentHash,
      };
      await this.store.recalls.save(tctx, row);
      if (c.change.kind === 'new') await this.matchRecall(tctx, row, runId);
    } else if (c.observation.table === 'regulatoryItems') {
      await this.applyRegulatoryItem(tctx, source, n, c.observation.contentHash);
    }
  }

  private async watch(kind: string, role?: M5WatchRole): Promise<WatchlistEntryRow[]> {
    return (await this.store.watchlist.list({ kind, active: true })).filter(
      (w) => !role || w.role === role,
    );
  }

  private async matchProduct(
    tctx: TxRequestContext,
    row: ExternalDrugProductRow,
    c: ObservedChangeInput,
    runId: string,
  ) {
    const ingredients = ((row.ingredients as { name?: string }[] | null) ?? []).map((i) =>
      (i.name ?? '').toLowerCase(),
    );
    if (c.change.kind === 'new') {
      const hit = (await this.watch('ingredient', 'our_molecule')).find((w) =>
        ingredients.includes(w.value.toLowerCase()),
      );
      if (hit && ['Marketed', 'Approved'].includes(row.status)) {
        await raiseAlert(this.p, this.store, tctx, {
          type: 'new_din',
          severity: 'high',
          dedupKey: `new_din:${row.drugCode}`,
          title: `Nouveau DIN ${row.din ?? ''} sur ${hit.label}`,
          summary: `${row.brandName} (${row.companyName}) : ${row.status}.`,
          entityType: 'M5ExternalDrugProduct',
          entityId: String(row.drugCode),
          watchlistEntryId: hit.id,
          runId,
          ...(hit.productId ? { productId: hit.productId } : {}),
        });
      }
      return;
    }
    const din = (await this.watch('din')).find((w) => w.value === row.din);
    if (!din) return;
    for (const f of c.change.fields ?? []) {
      await publish(this.p, tctx, regwatchExternalProductChanged, {
        drugCode: row.drugCode,
        ...(row.din ? { din: row.din } : {}),
        field: f.field.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`),
        ...(f.old !== undefined ? { oldValue: String(f.old).slice(0, 500) } : {}),
        ...(f.new !== undefined ? { newValue: String(f.new).slice(0, 500) } : {}),
        matchedRole: din.role as M5WatchRole,
      });
      if (f.field === 'status') {
        const severe = /^Cancelled|Dormant/.test(String(f.new));
        await raiseAlert(this.p, this.store, tctx, {
          type: 'din_status_change',
          severity: severe && din.role === 'licensor' ? 'critical' : 'high',
          dedupKey: `din_status_change:${row.drugCode}:${String(f.new)}`,
          title: `DIN ${row.din ?? ''} : ${String(f.old)} → ${String(f.new)}`,
          summary: `Changement de statut du DIN suivi (${din.role}).`,
          entityType: 'M5ExternalDrugProduct',
          entityId: String(row.drugCode),
          watchlistEntryId: din.id,
          runId,
        });
      }
      if (f.field === 'lastUpdateDate' && din.role === 'licensor') {
        await raiseAlert(this.p, this.store, tctx, {
          type: 'label_update',
          severity: 'medium',
          dedupKey: `label_update:${row.drugCode}:${String(f.new)}`,
          title: `Mise à jour du produit du titulaire (DIN ${row.din ?? ''})`,
          summary:
            'Date de dernière mise à jour modifiée : vérifier la monographie et l’étiquetage (REQ-M5-002).',
          entityType: 'M5ExternalDrugProduct',
          entityId: String(row.drugCode),
          watchlistEntryId: din.id,
          runId,
        });
      }
    }
  }

  private async matchRecall(tctx: TxRequestContext, row: RecallRow, runId: string) {
    const hay = `${row.title} ${row.product ?? ''}`.toLowerCase();
    const hit = (await this.watch('ingredient')).find((w) => hay.includes(w.value.toLowerCase()));
    if (!hit) return;
    const cls = /III/.test(row.recallClass ?? '')
      ? 'III'
      : /II/.test(row.recallClass ?? '')
        ? 'II'
        : /I/.test(row.recallClass ?? '')
          ? 'I'
          : undefined;
    const severity: M5Severity = cls === 'I' && hit.role !== 'competitor' ? 'critical' : 'medium';
    await raiseAlert(this.p, this.store, tctx, {
      type: 'recall',
      severity,
      dedupKey: `recall:${row.nid}`,
      title: row.title.slice(0, 200),
      summary: `Rappel ${row.recallClass ?? ''} visant ${hit.label}.`,
      entityType: 'M5Recall',
      entityId: row.nid,
      watchlistEntryId: hit.id,
      runId,
    });
    await publish(this.p, tctx, regwatchRecallDetected, {
      nid: row.nid,
      ...(cls ? { recallClass: cls } : {}),
      product: (row.product ?? row.title).slice(0, 500),
      matchedRole: hit.role as M5WatchRole,
    });
  }

  private async applyRegulatoryItem(
    tctx: TxRequestContext,
    source: SourceRow,
    n: Record<string, unknown>,
    contentHash: string,
  ) {
    const externalId = String(n.externalId);
    const proposals = (n.referenceProposals as Record<string, unknown>[] | undefined) ?? [];
    for (const proposal of proposals) await this.extra.proposeReference(tctx, proposal);
    const exists =
      (await this.store.regulatoryItems.list({ sourceId: source.id, externalId, contentHash }))
        .length > 0;
    if (exists) return;
    const today = torontoDay(this.p.clock.now());
    const docKind = (n.docKind as M5DocKind) ?? 'notice';
    // Une de nos molécules citée dans le texte (ex. avis de l'INESSS, S16) : portée 3, `high`.
    const text = String(n.searchText ?? n.title ?? '').toLowerCase();
    const molecule = (await this.watch('ingredient', 'our_molecule')).find((w) =>
      text.includes(w.value.toLowerCase()),
    );
    const s = scoreItem({
      scope: molecule
        ? 3
        : [0, 1, 2, 3].includes(Number(n.scope))
          ? (Number(n.scope) as 0 | 1 | 2 | 3)
          : 2,
      docKind,
      today,
      effectiveDate: (n.effectiveDate as string | null) ?? null,
      commentDeadline: (n.commentDeadline as string | null) ?? null,
    });
    const row: RegulatoryItemRow = {
      id: newId(this.p.clock),
      sourceId: source.id,
      externalId,
      title: String(n.title),
      url: String(n.url),
      jurisdiction: (n.jurisdiction as RegulatoryItemRow['jurisdiction']) ?? 'federal',
      docKind,
      publishedAt: n.publishedAt ? dayToDate(String(n.publishedAt)) : null,
      effectiveDate: n.effectiveDate ? dayToDate(String(n.effectiveDate)) : null,
      commentDeadline: n.commentDeadline ? dayToDate(String(n.commentDeadline)) : null,
      detectedAt: this.p.clock.now(),
      contentHash,
      diffObjectKey: null,
      matchedKeywords: (n.matchedKeywords as string[]) ?? [],
      scope: s.scope,
      nature: s.nature,
      urgency: s.urgency,
      score: s.score,
      impact: molecule && !['critical', 'high'].includes(s.impact) ? 'high' : s.impact,
      impactRationale: molecule
        ? `score automatique (§3.5) ; molécule suivie citée : ${molecule.label}`
        : 'score automatique (§3.5) ; portée par défaut, à corriger par l’évaluateur',
      affectedAreas: [],
      affectedModules: [],
      affectedAuthorizationIds: [],
      status: 'detected',
      assessedById: null,
      assessedAt: null,
      reviewDocVersionId: null,
      deletedAt: null,
      deletedReason: null,
    };
    await this.store.regulatoryItems.save(tctx, row);
    await audit(this.p, tctx, {
      action: 'create',
      entity: m5Ref('regulatory_item', row.id),
      after: { score: s.score, impact: row.impact },
    });
    await publish(this.p, tctx, regwatchRegchangeDetected, {
      itemId: row.id as UUID,
      impact: row.impact,
      affectedModules: [],
      ...(n.effectiveDate ? { effectiveDate: String(n.effectiveDate) } : {}),
      ...(n.commentDeadline ? { commentDeadline: String(n.commentDeadline) } : {}),
    });
    if (n.commentDeadline) {
      await this.p.deadlines.schedule(tctx, {
        rule: 'M5_REGCHANGE_COMMENT',
        entity: m5Ref('regulatory_item', row.id),
        day0: String(n.commentDeadline),
        day0Evidence: { note: `jour 0 : date limite de commentaires de ${row.id}` },
      });
    }
    if (['critical', 'high'].includes(row.impact)) {
      await raiseAlert(this.p, this.store, tctx, {
        type: 'regulatory_change',
        severity: row.impact === 'critical' ? 'critical' : 'high',
        dedupKey: `regulatory_change:${source.code}:${externalId}:${contentHash.slice(0, 16)}`,
        title: row.title.slice(0, 200),
        summary: `Changement réglementaire détecté (score ${s.score}).`,
        entityType: 'M5RegulatoryItem',
        entityId: row.id,
      });
    }
  }
}
