/**
 * `POST /imports/legacy` (écran E15 ; lots M5-29a à M5-29d ; §5.4) : import de la documentation
 * antérieure de Biomed, fichier par fichier, avec **essai à blanc** par défaut.
 *
 * - Chaque fichier est cherché dans la source des fichiers antérieurs (emplacement prévu
 *   `packages/db/seed/m5/legacy/…`) ; absent : anomalie `file_missing` (aucune donnée inventée).
 * - Haché (SHA-256) et consigné dans `M5LegacyImport` ; un 2e import du même fichier avec la même
 *   version de mappage ne crée rien (idempotence, §12-7).
 * - `revision.md`, `R1_exactitude.md` (M5-29b) : faits de référence, recherches héritées
 *   (`legacy = true`, `performedBy = legacy_import`), questions R1-D-n (`draft`), produits BDPP
 *   initiaux (statut et date, revérifiés à la 1re exécution de S01).
 * - `README.md`, `NOTES-logique.md` (M5-29c) : liste de veille, fiches concédants (`identified`)
 *   des produits **déjà présents** au référentiel de M0 (sinon `product_missing`), benchmarks.
 * - Pièces de la trousse et `agent2_etapes.md` (M5-29d) : documents hérités (M0).
 * - `timeline.json` : lecteur du lot M5-29a.
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  M5_AUTH_SUBTYPES,
  m5LegacyImportBodySchema,
  regwatchLegacyImportCompleted,
  type M5AuthSubtype,
} from '@biovigil/contracts/m5';
import {
  audit,
  m5Ref,
  newId,
  parseInput,
  publish,
  sha256Hex,
  write,
  type M5Platform,
} from '../common/platform.js';
import type { M5Store } from '../store/store.js';
import {
  BaselineImportService,
  TIMELINE_MAPPING_VERSION,
} from './baselines/baseline-import.service.js';
import { depositLegacyDocument } from './documents/documents-import.js';
import { QUESTION_BLOCKS, readR1, readRevision, type FactsRead } from './facts/facts-reader.js';
import { legacyFile, type LegacyFileSource, type LegacyFile } from './legacy-files.js';
import {
  readTrousseNotes,
  readTrousseReadme,
  type LicensorCorrections,
  type PortfolioRead,
} from './portfolio/portfolio-reader.js';

type Counts = Record<string, number>;
type Anomaly = { file: string; section?: string; code: string };

/** Rapport (contrat `m5LegacyImportReportSchema`). */
export interface LegacyImportReport {
  importId: string | null;
  dryRun: boolean;
  counts: { entity: string; count: number }[];
  anomalies: Anomaly[];
}

const add = (c: Counts, k: string, n = 1) => {
  c[k] = (c[k] ?? 0) + n;
};

/** Service de l'import antérieur. */
export class LegacyImportService {
  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
    private readonly baselines: BaselineImportService,
    private readonly files: LegacyFileSource,
    private readonly corrections: LicensorCorrections = {},
  ) {}

  async run(ctx: RequestContext, body: unknown): Promise<LegacyImportReport> {
    const b = parseInput(m5LegacyImportBodySchema, body);
    await this.p.authz.assert(ctx, 'm5.legacy_import.run');
    const counts: Counts = {};
    const anomalies: Anomaly[] = [];
    let lastId: string | null = null;
    for (const path of b.files) {
      const def = legacyFile(path);
      if (!def) {
        anomalies.push({ file: path, code: 'unknown_file' });
        continue;
      }
      const bytes = await this.files.read(path);
      if (!bytes) {
        anomalies.push({ file: path, code: 'file_missing' });
        continue;
      }
      const sha = sha256Hex(bytes);
      const mapping = def.reader === 'timeline' ? TIMELINE_MAPPING_VERSION : b.mappingVersion;
      if (
        (
          await this.store.legacyImports.list({
            filePath: path,
            sha256: sha,
            mappingVersion: mapping,
          })
        ).length
      ) {
        add(counts, 'skipped');
        continue;
      }
      const text = new TextDecoder().decode(bytes);
      if (def.reader === 'timeline') {
        if (b.dryRun) {
          const { plans, anomalies: a } = BaselineImportService.parseTimeline(text, path);
          add(counts, 'baselines', plans.length);
          add(
            counts,
            'milestones',
            plans.reduce((s, x) => s + x.milestones.length, 0),
          );
          for (const code of a) anomalies.push({ file: path, code: 'timeline', section: code });
        } else {
          const r = await this.baselines.importTimeline(ctx, path, text);
          for (const [k, v] of Object.entries(r.counts)) add(counts, k, v);
          lastId = r.importId;
        }
        continue;
      }
      const fileCounts: Counts = {};
      const fileAnomalies: Anomaly[] = [];
      const importId = newId(this.p.clock);
      const apply = async (tctx?: TxRequestContext) =>
        this.applyFile(ctx, tctx, def, text, bytes, importId, fileCounts, fileAnomalies);
      if (b.dryRun) {
        await apply();
      } else {
        await write(this.p, ctx, null, undefined, async (tctx) => {
          await apply(tctx);
          await this.store.legacyImports.save(tctx, {
            id: importId,
            filePath: path,
            sha256: sha,
            mappingVersion: mapping,
            importBatchId: null,
            startedAt: this.p.clock.now(),
            finishedAt: this.p.clock.now(),
            counts: fileCounts,
            anomalies: fileAnomalies,
          });
          await audit(this.p, tctx, {
            action: 'import',
            entity: m5Ref('legacy_import', importId),
            after: { filePath: path, sha256: sha, mappingVersion: mapping, counts: fileCounts },
          });
          await publish(this.p, tctx, regwatchLegacyImportCompleted, {
            importId: importId as UUID,
            filePath: path,
            counts: Object.entries(fileCounts).map(([entity, count]) => ({ entity, count })),
          });
        });
        lastId = importId;
      }
      for (const [k, v] of Object.entries(fileCounts)) add(counts, k, v);
      anomalies.push(...fileAnomalies);
    }
    return {
      importId: b.dryRun ? null : lastId,
      dryRun: b.dryRun,
      counts: Object.entries(counts).map(([entity, count]) => ({ entity, count })),
      anomalies,
    };
  }

  private async applyFile(
    ctx: RequestContext,
    tctx: TxRequestContext | undefined,
    def: LegacyFile,
    text: string,
    bytes: Uint8Array,
    importId: string,
    counts: Counts,
    anomalies: Anomaly[],
  ) {
    const file = def.path;
    switch (def.reader) {
      case 'revision':
      case 'r1_exactitude': {
        const r = def.reader === 'revision' ? readRevision(text, file) : readR1(text, file);
        for (const a of r.anomalies) anomalies.push({ file, ...a });
        await this.applyFacts(tctx, r, sha256Hex(bytes), counts);
        return;
      }
      case 'trousse_readme':
      case 'trousse_notes': {
        const r =
          def.reader === 'trousse_readme'
            ? readTrousseReadme(text, this.corrections, file)
            : readTrousseNotes(text, file);
        for (const a of r.anomalies) anomalies.push({ file, ...a });
        await this.applyPortfolio(ctx, tctx, r, counts, anomalies, file);
        return;
      }
      case 'documents': {
        add(counts, 'documents');
        if (tctx) await depositLegacyDocument(this.p, ctx, tctx, { path: file, bytes, importId });
        anomalies.push({ file, code: 'import_batch_unavailable' });
        return;
      }
      default:
        // `R2_finances_calendrier.md`, `model_d.json` : lecteurs des lots M5-29a/M5-30 à livrer à
        // la réception des fichiers (forme inconnue).
        anomalies.push({ file, code: 'reader_pending' });
    }
  }

  private async applyFacts(
    tctx: TxRequestContext | undefined,
    r: FactsRead,
    sha: string,
    counts: Counts,
  ) {
    add(counts, 'referenceFacts', r.facts.length);
    add(counts, 'searchRecords', r.searches.length);
    add(
      counts,
      'searchResultItems',
      r.searches.reduce((s, x) => s + x.items.length, 0),
    );
    add(counts, 'authorityQuestions', r.questions.length);
    if (!tctx) return;
    const now = this.p.clock.now();
    for (const f of r.facts) {
      const version = (await this.store.referenceFacts.list({ code: f.code })).length + 1;
      await this.store.referenceFacts.save(tctx, {
        id: newId(this.p.clock),
        code: f.code,
        version,
        domain: f.domain,
        statementFr: f.statementFr,
        legalBasis: f.legalBasis,
        sourceUrl: f.sourceUrl,
        verifiedAt: now,
        verification: f.verification,
        supersedesId: null,
        searchRecordId: null,
        importedFrom: f.importedFrom,
        deletedAt: null,
        deletedReason: null,
      });
    }
    for (const s of r.searches) {
      const detailId = newId(this.p.clock);
      const { id: searchRecordId } = await this.p.searchRecords.create(tctx, {
        source: s.sourceDetail === 'bdpp_api' ? 'bdpp' : 'web',
        sourceModule: 'm5',
        query: s.queryText,
        runAt: s.runAt,
        resultsCount: s.items.length,
        detailRef: m5Ref('search', detailId),
      });
      await this.store.searchDetails.save(tctx, {
        id: detailId,
        searchRecordId,
        sourceDetail: s.sourceDetail,
        queryText: s.queryText,
        queryParams: null,
        endpointUrl: s.endpointUrl,
        performedBy: 'legacy_import',
        performedAt: new Date(s.runAt),
        responseSha256: null,
        responseObjectKey: null,
        resultSummary: s.resultSummary,
        conclusion: null,
        legacy: true,
        importedFrom: s.importedFrom,
        importedSha256: sha,
        verification: 'to_confirm',
      });
      for (const it of s.items) {
        await this.store.searchItems.save(tctx, {
          id: newId(this.p.clock),
          detailId,
          rank: it.rank,
          externalRef: it.externalRef,
          title: it.title,
          facts: it.facts,
          verdict: it.verdict,
        });
        if (
          s.sourceDetail === 'bdpp_api' &&
          !(await this.store.externalProducts.get(it.externalRef))
        ) {
          // Produit BDPP initial (statut et date seulement), revérifié à la 1re exécution de S01.
          await this.store.externalProducts.save(tctx, {
            drugCode: Number(it.externalRef),
            din: null,
            brandName: it.title || `BDPP ${it.externalRef}`,
            companyCode: null,
            companyName: 'à confirmer (import)',
            productCategorization: null,
            className: null,
            status: it.facts.statut ?? 'Unknown',
            statusDate: it.facts.date ? new Date(`${it.facts.date.slice(0, 10)}T12:00:00Z`) : null,
            originalMarketDate: null,
            schedules: [],
            ingredients: [],
            forms: [],
            routes: [],
            atc: null,
            lastUpdateDate: null,
            firstSeenAt: now,
            lastSeenAt: now,
            contentHash: 'legacy_import',
          });
          add(counts, 'externalProducts');
        }
      }
    }
    const milestones = await this.store.milestones.list();
    for (const q of r.questions) {
      if ((await this.store.authorityQuestions.list({ code: q.code })).length) continue;
      const block = QUESTION_BLOCKS[q.code];
      await this.store.authorityQuestions.save(tctx, {
        id: newId(this.p.clock),
        code: q.code,
        authority: 'HC_PDD',
        contact: null,
        question: q.question,
        status: 'draft',
        sentAt: null,
        answeredAt: null,
        answerSummary: null,
        answerDocumentId: null,
        blockingMilestoneIds: block
          ? milestones.filter((m) => m.planCode === block).map((m) => m.id)
          : [],
      });
    }
  }

  private async applyPortfolio(
    ctx: RequestContext,
    tctx: TxRequestContext | undefined,
    r: PortfolioRead,
    counts: Counts,
    anomalies: Anomaly[],
    file: string,
  ) {
    add(counts, 'products', r.products.length);
    add(
      counts,
      'presentations',
      r.products.reduce((s, x) => s + x.strengths.length, 0),
    );
    add(counts, 'benchmarks', r.benchmarks.length);
    const existing = await this.p.referentials.listProducts().catch(() => []);
    const byName = new Map(existing.map((p) => [p.brandName.toLowerCase(), p.id]));
    const watch = async (
      kind: string,
      value: string,
      label: string,
      role: string,
      productId?: string,
    ) => {
      add(counts, 'watchlistEntries');
      if (!tctx) return;
      if ((await this.store.watchlist.list({ kind, value })).length) return;
      await this.store.watchlist.save(tctx, {
        id: newId(this.p.clock),
        kind,
        value,
        label,
        productId: productId ?? null,
        substanceId: null,
        role,
        sourceCodes: [],
        active: true,
      });
    };
    for (const prod of r.products) {
      const productId = byName.get(prod.name.toLowerCase());
      if (!productId) anomalies.push({ file, section: prod.name, code: 'product_missing' });
      await watch('ingredient', prod.molecule, prod.name, 'our_molecule', productId);
      for (const lic of prod.licensors) {
        await watch('company', lic, lic, 'licensor');
        if (!productId) continue;
        add(counts, 'licensorDeals');
        if (!tctx) continue;
        const now = this.p.clock.now();
        await this.store.deals.save(tctx, {
          id: newId(this.p.clock),
          partnerId: null,
          candidateName: lic,
          productId,
          profile: 'unknown',
          stage: 'identified',
          priority: 3,
          licensorDrugCodes: [],
          licensorDins: [],
          manufacturesInCanada: null,
          mraCountry: null,
          ndaSignedAt: null,
          loiSignedAt: null,
          offerSupplyPricePct: null,
          offerRoyaltyPct: null,
          offerUpfrontCad: null,
          offerMilestonesCad: null,
          offerTermYears: null,
          offerExclusivityQc: null,
          offerMinQty: null,
          offerErosionClause: null,
          agreementSignedAt: null,
          agreementDocumentId: null,
          loaReceivedAt: null,
          loaDocumentId: null,
          nextStep: null,
          nextStepDueAt: null,
          ownerUserId: ctx.actor.id,
          abandonReason: null,
          bdppVerifiedSearchId: null,
          correctionNote: this.corrections[prod.name] ? 'corrigé par [R1] B-4' : null,
          deletedAt: null,
          deletedReason: null,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
    for (const c of r.competitors) await watch('company', c, c, 'competitor');
    for (const bm of r.benchmarks) {
      if (!(M5_AUTH_SUBTYPES as readonly string[]).includes(bm.subtype)) {
        anomalies.push({ file, section: bm.label, code: 'unknown_subtype' });
        continue;
      }
      if (!tctx) continue;
      await this.store.benchmarks.save(tctx, {
        id: newId(this.p.clock),
        subtype: bm.subtype as M5AuthSubtype,
        productLabel: bm.label,
        year: bm.year,
        daysToFirstQuestion: bm.milestone === 'first_question' ? bm.days : null,
        daysToDecision: bm.milestone === 'first_question' ? null : bm.days,
        sourceRef: bm.importedFrom,
        confidential: true,
      });
    }
  }
}
