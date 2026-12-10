/**
 * Compilation d'un RSA ou d'un RSSP (lot M2-06 ; M2 §3.1 étape 5, REQ-M2-007, 013, 017, 034) :
 * instantané **haché** et **reproductible** (`M2CompilationSnapshot`) :
 *
 * - cas de M1 lus par l'API agrégée (DC-M2-03) avec `asOf` = **horodatage de gel** du rapport :
 *   recompiler avec la même requête donne le même hachage SHA-256 (§12, contrôle 3) ; cas annulés
 *   exclus ; cas reçus après la DLP exclus par la période de réception ;
 * - tabulations intervalle et cumul (cumul depuis la première période du calendrier), situations
 *   particulières, listing sans PII ;
 * - jeux d'exposition validés (ou mention « non disponible » justifiée, QO-65) ;
 * - synthèse de la littérature de M3 (`GET /api/v1/m3/period-summary`, même `asOf`) ; M3
 *   indisponible : section « non disponible » avec motif, jamais inventée ;
 * - signaux nouveaux, en cours et clos de la période (E2C(R2) §3.15), mesures étrangères, avis
 *   de changement important et état des PGR, lus dans M2.
 *
 * Aucune PII : contrôle structurel (schémas stricts du contrat M1) puis contrôle par motifs des
 * clés de l'instantané avant écriture (§12, contrôle 7).
 *
 * @packageDocumentation
 */
import type { JsonValue, RequestContext, UUID } from '@biovigil/contracts';
import { m2ReportCompileBodySchema, safetyReportCompiled } from '@biovigil/contracts/m2';
import type { M1CasePort, M2AggregateCase, M2CaseQuery } from '../adapters/m1/m1-client.js';
import type { M2LiteratureSummary, M3LiteraturePort } from '../adapters/m3/m3-client.js';
import {
  audit,
  canonicalJson,
  endOfEasternDay,
  startOfEasternDay,
  fail,
  m2Ref,
  newId,
  nowIso,
  parseInput,
  publish,
  sha256Hex,
  write,
  type M2Platform,
} from '../common/platform.js';
import type { ExposureService } from '../exposure/exposure.service.js';
import { exposureAvailable } from '../exposure/exposure.service.js';
import type { ReportRecord, SnapshotRecord } from '../store/model.js';
import type { M2Store } from '../store/store.js';
import { latestMeddraVersion, retained, specialSituations, tabulate } from './tabulate.js';

/** Clés interdites dans un instantané (contrôle par motifs, §12 contrôle 7). */
const PII_KEY = /(name|initial|birth|dob|address|phone|email|narrative|patientid|reporter|mrn)/i;

/** Lève si une clé d'objet ressemble à un champ PII (parcours récursif). */
export function assertNoPiiKeys(value: unknown, path = '$'): void {
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoPiiKeys(v, `${path}[${i}]`));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (PII_KEY.test(k)) fail('INVALID_STATE', 'snapshot_pii_detected', { path: `${path}.${k}` });
      assertNoPiiKeys(v, `${path}.${k}`);
    }
  }
}

/** Statuts dans lesquels un rapport peut être (re)compilé. */
const COMPILABLE = new Set(['data_locked', 'compiled']);

/** Dépendances de la compilation. */
export interface CompilationDeps {
  m1: M1CasePort;
  m3?: M3LiteraturePort;
  /**
   * Version MedDRA en vigueur si aucun cas n'en porte : version active de M1 (lecture en
   * processus), à défaut la dernière annoncée par `icsr.meddra_version.activated`.
   */
  meddraVersion?: () => string | undefined | Promise<string | undefined>;
}

/** Contenu haché de l'instantané (sans identifiant ni horodatage de création). */
interface SnapshotContent {
  m1Query: M2CaseQuery;
  m1CaseIds: string[];
  intervalCaseCount: number;
  cumulativeCaseCount: number;
  tabulations: JsonValue;
  specialSituations: JsonValue;
  exposureDatasetIds: string[];
  literatureSummary: JsonValue;
  signalsSummary: JsonValue;
  foreignActionsSummary: JsonValue;
  rmpSummary: JsonValue;
  meddraVersion: string;
}

/** Vue d'un instantané (contrat `m2CompilationSnapshotSchema`). */
export function snapshotView(s: SnapshotRecord) {
  return {
    id: s.id,
    reportId: s.reportId,
    createdById: s.createdById,
    m1Query: s.m1Query as { receivedFrom: string; receivedTo: string; asOf: string },
    m1CaseIds: s.m1CaseIds,
    intervalCaseCount: s.intervalCaseCount,
    cumulativeCaseCount: s.cumulativeCaseCount,
    exposureDatasetIds: s.exposureDatasetIds,
    meddraVersion: s.meddraVersion,
    sha256: s.sha256,
    createdAt: s.createdAt,
  };
}

/** Service de compilation. */
export class CompilationService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
    private readonly exposure: ExposureService,
    private readonly deps: CompilationDeps,
  ) {}

  /** `POST /reports/:id/compile`. */
  async compile(ctx: RequestContext, reportId: UUID, body: unknown) {
    const input = parseInput(m2ReportCompileBodySchema, body);
    const entity = m2Ref('m2_periodic_report', reportId);
    await this.p.authz.assert(ctx, 'm2.report.edit', { entity });
    const r = await this.requireReport(reportId);
    if (!COMPILABLE.has(r.status) || !r.dataLockedAt) {
      fail('INVALID_STATE', 'report_not_locked', { reportId, status: r.status });
    }
    // Lectures externes hors transaction (API de M1 et M3).
    const content = await this.buildContent(r, input);
    const sha256 = sha256Hex(canonicalJson(content));
    return write(this.p, ctx, 'm2.report.edit', { entity }, async (tctx) => {
      const current = await this.requireReport(reportId);
      if (current.updatedAt !== r.updatedAt) fail('CONFLICT', 'report_changed', { reportId });
      const now = nowIso(this.p.clock);
      const snap: SnapshotRecord = {
        id: newId(this.p.clock),
        reportId,
        createdAt: now,
        createdById: ctx.actor.id,
        m1Query: content.m1Query as unknown as JsonValue,
        m1CaseIds: content.m1CaseIds,
        intervalCaseCount: content.intervalCaseCount,
        cumulativeCaseCount: content.cumulativeCaseCount,
        tabulations: content.tabulations,
        specialSituations: content.specialSituations,
        exposureDatasetIds: content.exposureDatasetIds,
        literatureSummary: content.literatureSummary,
        signalsSummary: content.signalsSummary,
        foreignActionsSummary: content.foreignActionsSummary,
        rmpSummary: content.rmpSummary,
        meddraVersion: content.meddraVersion,
        sha256,
        deletedAt: null,
        deletedReason: null,
      };
      await this.store.insert(tctx, 'snapshot', snap);
      if (current.status !== 'compiled') {
        await this.store.update(tctx, 'report', { ...current, status: 'compiled', updatedAt: now });
        await audit(this.p, tctx, {
          action: 'status_change',
          entity,
          before: { status: current.status },
          after: { status: 'compiled' },
          reason: 'compiled',
        });
      }
      await audit(this.p, tctx, {
        action: 'create',
        entity: m2Ref('m2_compilation_snapshot', snap.id),
        after: { reportId, sha256, intervalCaseCount: snap.intervalCaseCount },
        metadata: { sha256, asOf: content.m1Query.asOf },
      });
      await publish(this.p, tctx, safetyReportCompiled, {
        reportId,
        snapshotId: snap.id as UUID,
        intervalCaseCount: snap.intervalCaseCount,
        sha256,
      });
      return snapshotView(snap);
    });
  }

  /** Instantané complet (JSON) d'un rapport. */
  async getSnapshot(
    ctx: RequestContext,
    reportId: UUID,
    snapshotId: UUID,
  ): Promise<SnapshotRecord> {
    await this.p.authz.assert(ctx, 'm2.report.read', {
      entity: m2Ref('m2_periodic_report', reportId),
    });
    const s = await this.store.get('snapshot', snapshotId);
    if (!s || s.reportId !== reportId) fail('NOT_FOUND', 'snapshot_not_found', { snapshotId });
    return s;
  }

  /** Dernier instantané d'un rapport. */
  async latestSnapshot(reportId: string): Promise<SnapshotRecord | undefined> {
    const all = await this.store.find('snapshot', { reportId });
    return all
      .sort((a, b) =>
        a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1,
      )
      .at(-1);
  }

  private async requireReport(id: string): Promise<ReportRecord> {
    const r = await this.store.get('report', id);
    if (!r || r.deletedAt) fail('NOT_FOUND', 'report_not_found', { reportId: id });
    return r;
  }

  /** Construit le contenu haché (reproductible : aucune dépendance à l'horloge). */
  async buildContent(
    r: ReportRecord,
    input: { exposureDatasetIds: string[]; exposureUnavailableJustification?: string | undefined },
  ): Promise<SnapshotContent> {
    const asOf = r.dataLockedAt ?? fail('INVALID_STATE', 'report_not_locked', { reportId: r.id });
    const exposures = await this.exposure.forCompilation(input.exposureDatasetIds, r.substanceId);
    const schedule = r.scheduleId ? await this.store.get('schedule', r.scheduleId) : undefined;
    const m1Query: M2CaseQuery = {
      substanceId: r.substanceId as UUID,
      receivedFrom: r.periodStart,
      receivedTo: r.periodEnd,
      asOf,
    };
    const cumulativeQuery: M2CaseQuery = {
      ...m1Query,
      receivedFrom: schedule?.firstPeriodStart ?? r.periodStart,
    };
    const interval = retained(await this.deps.m1.fetchCases(m1Query));
    const cumulative =
      cumulativeQuery.receivedFrom === m1Query.receivedFrom
        ? interval
        : retained(await this.deps.m1.fetchCases(cumulativeQuery));
    const tab = tabulate(interval, cumulative);
    const meddraVersion =
      latestMeddraVersion(cumulative) ??
      (await this.deps.meddraVersion?.()) ??
      fail('INVALID_STATE', 'meddra_version_unknown', { reportId: r.id });
    const content: SnapshotContent = {
      m1Query,
      m1CaseIds: interval.map((c) => c.caseId).sort(),
      intervalCaseCount: interval.length,
      cumulativeCaseCount: cumulative.length,
      tabulations: { ...tab, cumulativeQuery } as unknown as JsonValue,
      specialSituations: specialSituations(interval, cumulative) as unknown as JsonValue,
      exposureDatasetIds: exposures.map((e) => e.id).sort(),
      literatureSummary: (await this.literature(r, asOf)) as JsonValue,
      signalsSummary: (await this.signals(r)) as JsonValue,
      foreignActionsSummary: (await this.foreignActions(r)) as JsonValue,
      rmpSummary: (await this.rmps(r)) as JsonValue,
      meddraVersion,
    };
    const exposureSection = exposures.length
      ? exposures.map((e) => ({
          id: e.id,
          region: e.region,
          method: e.method,
          periodStart: e.periodStart,
          periodEnd: e.periodEnd,
          unitsSold: e.unitsSold,
          patientYears: e.patientYears,
          patients: e.patients,
          prescriptions: e.prescriptions,
          available: exposureAvailable(e),
          assumptions: e.assumptions,
        }))
      : [];
    (content.tabulations as Record<string, JsonValue>)['exposure'] = {
      datasets: exposureSection,
      unavailableJustification: input.exposureUnavailableJustification ?? null,
    } as unknown as JsonValue;
    assertNoPiiKeys(content);
    return content;
  }

  private async literature(r: ReportRecord, asOf: string): Promise<Record<string, unknown>> {
    if (!this.deps.m3) return { available: false, reason: 'm3_not_connected' };
    let s: M2LiteratureSummary;
    try {
      s = await this.deps.m3.periodSummary({
        substanceId: r.substanceId as UUID,
        from: r.periodStart,
        to: r.periodEnd,
        asOf,
      });
    } catch {
      return { available: false, reason: 'm3_unavailable' };
    }
    return {
      available: true,
      asOf: s.asOf,
      coverageOk: s.coverageOk,
      gaps: s.gaps,
      runs: s.runs.length,
      casesIdentified: s.cases.length,
      signals: s.signals.map((x) => ({ outcomeId: x.outcomeId, citation: x.citation })),
      findings: s.findings.map((x) => ({
        outcomeId: x.outcomeId,
        type: x.type,
        citation: x.citation,
      })),
      secondaryStudies: s.secondaryStudies.length,
    };
  }

  /** Signaux nouveaux, en cours et clos de la période (E2C(R2) §3.15 ; REQ-M2-017). */
  private async signals(r: ReportRecord) {
    const dlpEnd = endOfEasternDay(r.periodEnd);
    const startAt = startOfEasternDay(r.periodStart);
    const out: {
      signalId: string;
      number: string;
      title: string;
      category: string;
      status: string;
    }[] = [];
    for (const s of await this.store.find('signal', { substanceId: r.substanceId })) {
      if (s.detectedAt > dlpEnd) continue;
      const closedAt = s.closedAt ?? (s.status === 'not_validated' ? s.validatedAt : null);
      if (closedAt && closedAt < startAt) continue;
      const category =
        closedAt && closedAt <= dlpEnd ? 'closed' : s.detectedAt >= startAt ? 'new' : 'ongoing';
      out.push({ signalId: s.id, number: s.number, title: s.title, category, status: s.status });
    }
    return out.sort((a, b) => (a.number < b.number ? -1 : 1));
  }

  private async foreignActions(r: ReportRecord) {
    const dlpEnd = endOfEasternDay(r.periodEnd);
    const startAt = startOfEasternDay(r.periodStart);
    const actions = (await this.store.find('foreignAction', { substanceId: r.substanceId }))
      .filter((a) => a.awarenessAt >= startAt && a.awarenessAt <= dlpEnd)
      .map((a) => ({ id: a.id, number: a.number, actionType: a.actionType, status: a.status }));
    const notices = (await this.store.find('notice', { substanceId: r.substanceId }))
      .filter((n) => n.conclusionAt >= startAt && n.conclusionAt <= dlpEnd)
      .map((n) => ({ id: n.id, number: n.number, origin: n.origin, status: n.status }));
    return {
      foreignActions: actions.sort((a, b) => (a.number < b.number ? -1 : 1)),
      significantChangeNotices: notices.sort((a, b) => (a.number < b.number ? -1 : 1)),
    };
  }

  private async rmps(r: ReportRecord) {
    const plans = await this.store.find('rmp', { substanceId: r.substanceId });
    const out = [];
    for (const p of plans.sort((a, b) => (a.number < b.number ? -1 : 1))) {
      const concerns = await this.store.find('concern', { rmpId: p.id });
      out.push({
        id: p.id,
        number: p.number,
        type: p.type,
        versionLabel: p.versionLabel,
        status: p.status,
        concerns: concerns
          .map((c) => ({ category: c.category, term: c.term, meddraPtCode: c.meddraPtCode }))
          .sort((a, b) => (a.term < b.term ? -1 : 1)),
      });
    }
    return out;
  }
}

/** Cas agrégés : type réexporté pour les tests. */
export type { M2AggregateCase };
