/**
 * Synthèse de la littérature d'une période, vers M2 (lot M3-14, jalon D5 ; spec §3.1 étape 12,
 * §7, §10) :
 * - `GET /period-summary?substanceId&from&to&asOf` (compte de service M2) : couverture **sans
 *   écart** de `from` à `to` (toutes sources dotées d'une requête), exécutions avec leur
 *   `SearchRecord`, cas (liens M1), signaux, constats pour le RSA, études sur données
 *   secondaires ; **aucune PII** ; reproductible à `asOf` (seules les décisions confirmées avant
 *   `asOf` sont lues) ;
 * - `safety.report.data_locked` : contrôle de couverture `[periodStart, DLP]`, échéance
 *   `M3_LIT_PERIOD_SUMMARY` (10 j), gabarit `TPL-M3-PERIOD-SUMMARY` (FR et EN),
 *   `literature.period_summary.ready` (`coverageOk`) ; échéance satisfaite si la couverture est
 *   complète, sinon elle reste ouverte (alerte) jusqu'à la régénération (`regenerate`).
 *
 * REQ-M3-008, REQ-M3-014, REQ-M3-015.
 *
 * @packageDocumentation
 */
import type {
  IsoDate,
  IsoInstant,
  RequestContext,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  coverageGaps,
  literaturePeriodSummaryReady,
  m3PeriodSummaryQuerySchema,
  m3PeriodSummarySchema,
  torontoDateOf,
} from '@biovigil/contracts/m3';
import type { z } from 'zod';
import { meetM3, scheduleM3 } from '../common/deadlines.js';
import {
  audit,
  json,
  jsonObject,
  m3Fail,
  m3Ref,
  newId,
  nowIso,
  parseM3Input,
  publish,
  write,
  type M3Platform,
} from '../common/platform.js';
import { mergeIntervals, type CoverageService } from '../coverage/coverage.service.js';
import { citationOf } from '../outcomes/outcome.service.js';
import type { PeriodSummaryRow } from '../store/model.js';
import type { M3Store } from '../store/store.js';

/** Synthèse de période (réponse du contrat). */
export type PeriodSummary = z.infer<typeof m3PeriodSummarySchema>;

const ref = (id: UUID) => m3Ref('m3_period_summary', id);

/** Libellés bilingues du gabarit (`packages/documents/templates/m3/period-summary`). */
const LABELS = {
  fr: {
    title: 'Synthèse de la littérature de la période',
    coverage: 'Couverture de la recherche',
    ok: 'complète, sans écart',
    gap: 'écarts à corriger',
    cases: 'Cas identifiés (liens M1)',
    findings: 'Constats importants',
    secondary: 'Études sur données secondaires',
    signals: 'Signaux transmis à M2',
  },
  en: {
    title: 'Literature summary for the reporting period',
    coverage: 'Search coverage',
    ok: 'complete, no gap',
    gap: 'gaps to be corrected',
    cases: 'Cases identified (M1 links)',
    findings: 'Significant findings',
    secondary: 'Secondary data studies',
    signals: 'Signals forwarded to M2',
  },
} as const;

/** Service de la synthèse de période. */
export class PeriodSummaryService {
  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
    private readonly coverage: CoverageService,
  ) {}

  /** `GET /period-summary`. */
  async get(ctx: RequestContext, query: unknown): Promise<PeriodSummary> {
    const q = parseM3Input(m3PeriodSummaryQuerySchema, query);
    await this.p.authz.assert(ctx, 'm3.period_summary.read');
    if (q.to < q.from) m3Fail('VALIDATION', 'period_inverted');
    return this.compute(
      q.substanceId as UUID,
      q.from,
      q.to,
      (q.asOf as IsoInstant | undefined) ?? nowIso(this.p),
    );
  }

  /** Calcul (sans contrôle d'accès) : même `asOf`, même résultat. */
  async compute(
    substanceId: UUID,
    from: IsoDate,
    to: IsoDate,
    asOf: IsoInstant,
  ): Promise<PeriodSummary> {
    const cov = await this.coverage.compute(substanceId, from, to);
    const sources = new Map((await this.store.list('sources')).map((s) => [s.id, s.code]));
    const runs = cov.bySource
      .flatMap((s) => s.runs)
      .filter(
        (r) =>
          r.windowTo >= from &&
          r.windowFrom <= to &&
          r.searchRecordId &&
          (r.completedAt ?? '') <= asOf,
      )
      .sort((a, b) => a.windowFrom.localeCompare(b.windowFrom))
      .map((r) => ({
        runId: r.id,
        sourceCode: sources.get(r.sourceId) ?? 'other',
        windowFrom: r.windowFrom,
        windowTo: r.windowTo,
        retrievedCount: r.retrievedCount ?? 0,
        searchRecordId: r.searchRecordId as UUID,
      }));
    // Couverture à `asOf` : seules les exécutions terminées avant `asOf` comptent.
    const late = cov.bySource.flatMap((s) => s.runs).some((r) => (r.completedAt ?? '') > asOf);
    const gaps = late ? await this.coverageAsOf(substanceId, from, to, asOf) : cov.gaps;
    const outcomes = (await this.store.list('outcomes', { substanceId })).filter(
      (o) =>
        o.confirmedAt !== null && o.confirmedAt <= asOf && (!o.deletedAt || o.deletedAt > asOf),
    );
    const inPeriod = async (articleId: UUID, day0: IsoDate | null) => {
      const day =
        day0 ??
        torontoDateOf((await this.store.get('articles', articleId))?.firstRetrievedAt ?? asOf);
      return day >= from && day <= to;
    };
    const cite = async (articleId: UUID) => {
      const a = await this.store.get('articles', articleId);
      return a ? citationOf(a) : articleId;
    };
    const summary: PeriodSummary = {
      substanceId,
      from,
      to,
      asOf,
      coverageOk: gaps.length === 0,
      gaps,
      runs,
      cases: [],
      signals: [],
      findings: [],
      secondaryStudies: [],
    };
    for (const o of outcomes.sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
      if (!(await inPeriod(o.articleId, o.type === 'valid_case' ? o.day0 : null))) continue;
      if (o.type === 'valid_case' && o.day0)
        summary.cases.push({ outcomeId: o.id, m1CaseId: o.m1CaseId, day0: o.day0 });
      else if (o.type === 'signal_candidate')
        summary.signals.push({
          outcomeId: o.id,
          m2SignalId: o.m2SignalId,
          citation: await cite(o.articleId),
        });
      else if (o.type === 'asr_relevant')
        summary.findings.push({ outcomeId: o.id, type: o.type, citation: await cite(o.articleId) });
      else if (o.type === 'secondary_data_study')
        summary.secondaryStudies.push({ outcomeId: o.id, citation: await cite(o.articleId) });
    }
    return m3PeriodSummarySchema.parse(summary);
  }

  private async coverageAsOf(substanceId: UUID, from: IsoDate, to: IsoDate, asOf: IsoInstant) {
    const cov = await this.coverage.compute(substanceId, from, to);
    return mergeIntervals(
      cov.bySource.flatMap((s) =>
        coverageGaps(
          s.runs.filter((r) => (r.completedAt ?? '') <= asOf),
          from,
          to,
        ),
      ),
    );
  }

  /** Réaction à `safety.report.data_locked` (dans la transaction du consommateur). */
  async onDataLocked(
    tctx: TxRequestContext,
    payload: {
      reportId: string;
      substanceId: string;
      periodStart: string;
      periodEnd: string;
      lockedAt: string;
    },
  ): Promise<PeriodSummaryRow> {
    const id = newId(this.p.clock);
    const deadline = await scheduleM3(
      this.p,
      tctx,
      'M3_LIT_PERIOD_SUMMARY',
      ref(id),
      torontoDateOf(payload.lockedAt as IsoInstant),
      {
        day0At: payload.lockedAt as IsoInstant,
        ownerRole: 'pv_specialist',
      },
    );
    const row: PeriodSummaryRow = {
      id,
      reportId: payload.reportId as UUID,
      substanceId: payload.substanceId as UUID,
      periodStart: payload.periodStart,
      periodEnd: payload.periodEnd,
      asOf: payload.lockedAt as IsoInstant,
      coverageOk: false,
      gaps: [],
      counts: {},
      documentId: null,
      documentVersionId: null,
      deadlineId: deadline.id,
      readyAt: null,
      createdAt: nowIso(this.p),
    };
    await this.store.insert(tctx, 'periodSummaries', row);
    await audit(this.p, tctx, {
      action: 'create',
      entity: ref(id),
      after: json(row),
      metadata: { trigger: 'safety.report.data_locked' },
    });
    return this.produce(tctx, row);
  }

  /** Produit le document et publie `literature.period_summary.ready`. */
  private async produce(tctx: TxRequestContext, row: PeriodSummaryRow): Promise<PeriodSummaryRow> {
    const s = await this.compute(row.substanceId, row.periodStart, row.periodEnd, row.asOf);
    const content = (lang: 'fr' | 'en') => {
      const l = LABELS[lang];
      return jsonObject({
        title: l.title,
        substanceId: s.substanceId,
        period: { from: s.from, to: s.to, asOf: s.asOf },
        sections: [
          {
            key: 'coverage',
            title: l.coverage,
            status: s.coverageOk ? l.ok : l.gap,
            gaps: s.gaps,
            runs: s.runs,
          },
          { key: 'cases', title: l.cases, items: s.cases },
          { key: 'findings', title: l.findings, items: s.findings },
          { key: 'secondaryStudies', title: l.secondary, items: s.secondaryStudies },
          { key: 'signals', title: l.signals, items: s.signals },
        ],
      });
    };
    const doc = await this.p.documents.publish(tctx, {
      template: 'TPL-M3-PERIOD-SUMMARY',
      title: LABELS.fr.title,
      language: 'fr',
      content: content('fr'),
      entity: ref(row.id),
    });
    await this.p.documents.publish(tctx, {
      template: 'TPL-M3-PERIOD-SUMMARY',
      title: LABELS.en.title,
      language: 'en',
      content: content('en'),
      entity: ref(row.id),
    });
    const after: PeriodSummaryRow = {
      ...row,
      coverageOk: s.coverageOk,
      gaps: json(s.gaps),
      counts: json({
        runs: s.runs.length,
        retrieved: s.runs.reduce((n, r) => n + r.retrievedCount, 0),
        cases: s.cases.length,
        signals: s.signals.length,
        findings: s.findings.length,
        secondaryStudies: s.secondaryStudies.length,
      }),
      documentId: doc.documentId,
      documentVersionId: doc.versionId,
      readyAt: nowIso(this.p),
    };
    await this.store.update(tctx, 'periodSummaries', after);
    await audit(this.p, tctx, {
      action: 'status_change',
      entity: ref(row.id),
      before: { readyAt: row.readyAt },
      after: json({
        readyAt: after.readyAt,
        coverageOk: after.coverageOk,
        documentVersionId: after.documentVersionId,
      }),
    });
    await publish(this.p, tctx, literaturePeriodSummaryReady, {
      substanceId: row.substanceId,
      from: row.periodStart,
      to: row.periodEnd,
      coverageOk: s.coverageOk,
      documentVersionId: doc.versionId,
    });
    if (s.coverageOk)
      await meetM3(this.p, tctx, ref(row.id), 'M3_LIT_PERIOD_SUMMARY', {
        kind: 'document_signed',
        ref: doc.versionId,
      });
    return after;
  }

  /** Régénère une synthèse (écarts corrigés) ; même période, nouvel `asOf`. */
  async regenerate(ctx: RequestContext, id: UUID): Promise<PeriodSummaryRow> {
    return write(this.p, ctx, 'm3.run.execute', undefined, async (tctx) => {
      const row = await this.store.get('periodSummaries', id);
      if (!row) m3Fail('NOT_FOUND', 'period_summary_not_found', { id });
      return this.produce(tctx, { ...row, asOf: nowIso(this.p) });
    });
  }

  /** Synthèses enregistrées (écrans). */
  async list(ctx: RequestContext, substanceId?: UUID): Promise<PeriodSummaryRow[]> {
    await this.p.authz.assert(ctx, 'm3.period_summary.read');
    return (await this.store.list('periodSummaries', substanceId ? { substanceId } : {})).sort(
      (a, b) => b.periodEnd.localeCompare(a.periodEnd),
    );
  }
}
