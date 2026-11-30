/**
 * Rapport mensuel à la direction (lot M8-10, REQ-M8-009, spec §3, §6, §10).
 *
 * 1. **Génération** (`m8.job.run`, commande du travailleur le 1er du mois) : instantané
 *    `exec_monthly` du mois (définitions approuvées, petits nombres appliqués à la direction),
 *    document M0 (gabarit `TPL-M8-EXEC-MONTHLY`) avec le plan de signatures `authored`
 *    (`regulatory_affairs`) → `reviewed` (`pv_head`, `qp_rsd` pour la section RSD) → `approved`
 *    (`qa`) et échéance `M8_EXEC_MONTHLY_REPORT` (jour 0 = 1er du mois suivant, 7 jours civils).
 * 2. **Signatures** : `@biovigil/esign` (défi + jeton OIDC frais) ; à la dernière, le rapport est
 *    `signed`, l'échéance est marquée `met` par M8 et `stats.exec_report.approved` est publié.
 * 3. **Diffusion** (`regulatory_affairs`, `qa`) : rôles destinataires seulement dans le journal
 *    (aucun courriel personnel) ; `executive_reader` lit la version approuvée seulement.
 * 4. QO-M8-03 : deux rapports ; M8 renvoie à celui de M5 sans le dupliquer.
 *
 * @packageDocumentation
 */
import type {
  RequestContext,
  SignatureChallenge,
  SignaturePlanStep,
  UUID,
} from '@biovigil/contracts';
import {
  M8_METRIC_CATALOGUE,
  m8ExecReportChallengeRequestSchema,
  m8ExecReportSignSchema,
  m8MonthParamsSchema,
  statsExecReportApproved,
  statsExecReportDistributed,
  type M8ExecReportView,
} from '@biovigil/contracts/m8';
import { signChallenge } from '../common/docs.js';
import {
  audit,
  fail,
  isExecutiveOnly,
  m8Ref,
  newId,
  parseInput,
  publish,
  read,
  type M8Platform,
} from '../common/platform.js';
import { addDays } from '../metrics/intervals.js';
import type { QueryService } from '../query/query.service.js';
import type { SnapshotService } from '../snapshots/snapshot.service.js';
import type { ExecReportRow, M8Store, SnapshotRow } from '../store/store.js';

/** Plan de signatures du rapport mensuel (§10). */
export const EXEC_REPORT_PLAN: SignaturePlanStep[] = [
  { order: 1, meaning: 'authored', assigneeRole: 'regulatory_affairs' },
  { order: 2, meaning: 'reviewed', assigneeRole: 'pv_head' },
  { order: 3, meaning: 'approved', assigneeRole: 'qa' },
];

/** Gabarit du rapport mensuel (`packages/documents/templates/m8/exec-monthly`). */
export const EXEC_REPORT_TEMPLATE = 'TPL-M8-EXEC-MONTHLY';

/** Dernier jour d'un mois `AAAA-MM`. */
function lastDayOf(month: string): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Mois précédent de `AAAA-MM`. */
function previousMonth(month: string): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}

/** Service du rapport mensuel. */
export class ExecReportService {
  constructor(
    private readonly p: M8Platform,
    private readonly store: M8Store,
    private readonly query: QueryService,
    private readonly snapshots: SnapshotService,
  ) {}

  private async byMonth(month: string): Promise<ExecReportRow | undefined> {
    return (await this.store.execReports.list()).find(
      (r) => r.periodMonth === month && r.status !== 'superseded',
    );
  }

  private async require(month: string): Promise<ExecReportRow> {
    const r = await this.byMonth(month);
    if (!r) fail('NOT_FOUND', 'exec_report_not_found', { month });
    return r;
  }

  /** Vue d'un rapport (signatures résolues auprès de `@biovigil/esign`). */
  async view(ctx: RequestContext, r: ExecReportRow): Promise<M8ExecReportView> {
    const snap = await this.store.snapshots.get(r.snapshotId);
    let signatures: M8ExecReportView['signatures'] = [];
    if (snap?.documentId) {
      try {
        const doc = await this.p.documents.get(ctx, snap.documentId as UUID);
        const sigs = await this.p.esign.listForTarget({ documentVersionId: doc.currentVersion.id });
        signatures = sigs
          .filter(
            (s) => ['authored', 'reviewed', 'approved'].includes(s.meaning) && !s.invalidatedAt,
          )
          .map((s) => ({
            meaning: s.meaning as 'authored' | 'reviewed' | 'approved',
            signatureId: s.id,
            signedAt: s.signedAt,
          }));
      } catch {
        // Lecteur sans accès au document (direction) : signatures non détaillées.
      }
    }
    const consolidate = await this.p.settings.flag('m8.exec_report.consolidate_m5');
    return {
      id: r.id as UUID,
      periodMonth: r.periodMonth,
      status: r.status,
      snapshotId: r.snapshotId as UUID,
      snapshotNumber: snap?.number ?? '',
      ...(r.deadlineId ? { deadlineId: r.deadlineId as UUID } : {}),
      signatures,
      ...(r.distributedAt ? { distributedAt: r.distributedAt.toISOString() } : {}),
      distributionLog: r.distributionLog,
      ...(consolidate ? {} : { m5ReportRef: '/homologation/reports' }),
    };
  }

  /** `GET /exec-reports` : `executive_reader` ne voit que les rapports approuvés ou diffusés. */
  async list(ctx: RequestContext) {
    await read(this.p, ctx, 'm8.exec_report.read');
    const execOnly = isExecutiveOnly(ctx);
    const rows = (await this.store.execReports.list())
      .filter((r) => !execOnly || ['signed', 'distributed'].includes(r.status))
      .sort((a, b) => (a.periodMonth < b.periodMonth ? 1 : -1));
    return { items: await Promise.all(rows.map((r) => this.view(ctx, r))) };
  }

  /** `GET /exec-reports/:month`. */
  async get(ctx: RequestContext, params: unknown): Promise<M8ExecReportView> {
    await read(this.p, ctx, 'm8.exec_report.read');
    const { month } = parseInput(m8MonthParamsSchema, params);
    const r = await this.require(month);
    if (isExecutiveOnly(ctx) && !['signed', 'distributed'].includes(r.status)) {
      fail('FORBIDDEN', 'exec_report_not_approved', { month });
    }
    return this.view(ctx, r);
  }

  /**
   * `POST /exec-reports/:month/generate` : brouillon du mois (commande du travailleur). Refuse si
   * un rapport actif existe déjà ; refuse tant qu'une définition n'est pas approuvée.
   */
  async generate(ctx: RequestContext, params: unknown): Promise<M8ExecReportView> {
    const { month } = parseInput(m8MonthParamsSchema, params);
    await this.p.authz.assert(ctx, 'm8.job.run');
    const existing = await this.byMonth(month);
    if (existing) fail('CONFLICT', 'exec_report_exists', { month });
    const now = this.p.clock.now();
    const day0 = addDays(lastDayOf(month), 1);
    const settings = await this.query.smallCellSettings();
    const prev = previousMonth(month);
    const reportId = newId(this.p.clock);
    const snap = await this.p.transactions.run(ctx, async (tctx) => {
      const row: SnapshotRow = {
        id: newId(this.p.clock),
        number: await this.store.snapshots.nextNumber(tctx, now.getUTCFullYear()),
        title: `Rapport mensuel à la direction — ${month}`,
        kind: 'exec_monthly',
        metrics: M8_METRIC_CATALOGUE.map((d) => d.code),
        filters: {
          from: `${month}-01`,
          to: lastDayOf(month),
          compareFrom: `${prev}-01`,
          compareTo: lastDayOf(prev),
          granularity: 'month',
          asOf: now.toISOString(),
        },
        periodFrom: `${month}-01`,
        periodTo: lastDayOf(month),
        compareFrom: `${prev}-01`,
        compareTo: lastDayOf(prev),
        asOf: now,
        audience: 'internal',
        smallCellThreshold: settings.threshold,
        status: 'draft',
        createdBy: ctx.actor.id,
        createdAt: now,
        updatedAt: now,
      };
      await this.store.snapshots.save(tctx, row);
      return row;
    });
    const frozen = await this.snapshots.freezeRow(ctx, snap, {
      entityType: 'exec_report',
      entityId: reportId,
      plan: EXEC_REPORT_PLAN,
      title: `Rapport mensuel à la direction — ${month} (${EXEC_REPORT_TEMPLATE})`,
    });
    return this.p.transactions.run(ctx, async (tctx) => {
      const deadline = await this.p.deadlines.schedule(tctx, {
        rule: 'M8_EXEC_MONTHLY_REPORT',
        entity: m8Ref('exec_report', reportId),
        day0,
      });
      const row: ExecReportRow = {
        id: reportId,
        periodMonth: month,
        snapshotId: frozen.id,
        status: 'draft',
        deadlineId: deadline.id,
        distributionLog: [],
        createdAt: now,
        updatedAt: now,
      };
      await this.store.execReports.save(tctx, row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m8Ref('exec_report', reportId),
        after: { periodMonth: month, snapshotId: frozen.id, deadlineId: deadline.id },
      });
      return this.view(ctx, row);
    });
  }

  private async documentOf(ctx: RequestContext, r: ExecReportRow) {
    const snap = await this.store.snapshots.get(r.snapshotId);
    if (!snap?.documentId) fail('INVALID_STATE', 'exec_report_without_document', { id: r.id });
    return { snap, doc: await this.p.documents.get(ctx, snap.documentId as UUID) };
  }

  /** `POST /exec-reports/:month/sign-challenge` : défi de la signification demandée. */
  async signChallenge(
    ctx: RequestContext,
    params: unknown,
    body: unknown,
  ): Promise<SignatureChallenge> {
    const { month } = parseInput(m8MonthParamsSchema, params);
    const { meaning } = parseInput(m8ExecReportChallengeRequestSchema, body);
    await this.p.authz.assert(ctx, 'm8.exec_report.sign');
    const r = await this.require(month);
    if (!['draft', 'in_review'].includes(r.status))
      fail('INVALID_STATE', 'exec_report_not_signable', { month });
    const { doc } = await this.documentOf(ctx, r);
    // La première signature (`authored`) soumet le document à la revue (gel du contenu).
    if (doc.currentVersion.status === 'draft') {
      await this.p.documents.submitForReview(ctx, doc.currentVersion.id);
    }
    const fresh = (await this.documentOf(ctx, r)).doc;
    return signChallenge(this.p, ctx, fresh.currentVersion.id, meaning);
  }

  /** `POST /exec-reports/:month/sign` : `authored`, `reviewed`, puis `approved` (esign). */
  async sign(ctx: RequestContext, params: unknown, body: unknown): Promise<M8ExecReportView> {
    const { month } = parseInput(m8MonthParamsSchema, params);
    const b = parseInput(m8ExecReportSignSchema, body);
    await this.p.authz.assert(ctx, 'm8.exec_report.sign');
    const r = await this.require(month);
    if (!['draft', 'in_review'].includes(r.status))
      fail('INVALID_STATE', 'exec_report_not_signable', { month });
    return this.p.transactions.run(ctx, async (tctx) => {
      const sig = await this.p.esign.sign(tctx, b.esign);
      if (sig.meaning !== b.meaning) fail('INVALID_STATE', 'wrong_signature_meaning', { month });
      const { snap, doc } = await this.documentOf(ctx, r);
      const signed = doc.currentVersion.status === 'signed';
      const next: ExecReportRow = {
        ...r,
        status: signed ? 'signed' : 'in_review',
        documentVersionId: doc.currentVersion.id,
        updatedAt: this.p.clock.now(),
      };
      await this.store.execReports.save(tctx, next);
      if (snap.status !== (signed ? 'signed' : 'in_review')) {
        await this.store.snapshots.save(tctx, {
          ...snap,
          status: signed ? 'signed' : 'in_review',
          updatedAt: next.updatedAt,
        });
      }
      await audit(this.p, tctx, {
        action: 'sign',
        entity: m8Ref('exec_report', r.id),
        before: { status: r.status },
        after: { status: next.status, meaning: sig.meaning, signatureId: sig.id },
      });
      if (signed) {
        // Preuve de respect : M8 marque lui-même son échéance `met`.
        const dl = (await this.p.deadlines.listForEntity(m8Ref('exec_report', r.id))).find(
          (d) => d.rule === 'M8_EXEC_MONTHLY_REPORT' && d.status !== 'met',
        );
        if (dl) {
          await this.p.deadlines.markMet(tctx, dl.id, {
            kind: 'document_signed',
            ref: `m8:exec_report:${r.id}`,
          });
        }
        await publish(this.p, tctx, statsExecReportApproved, {
          reportId: r.id as UUID,
          periodMonth: r.periodMonth,
          snapshotId: r.snapshotId as UUID,
        });
      }
      return this.view(ctx, next);
    });
  }

  /** `POST /exec-reports/:month/distribute` : diffusion aux rôles destinataires (sans courriel). */
  async distribute(ctx: RequestContext, params: unknown): Promise<M8ExecReportView> {
    const { month } = parseInput(m8MonthParamsSchema, params);
    await this.p.authz.assert(ctx, 'm8.exec_report.distribute');
    const r = await this.require(month);
    if (r.status !== 'signed') fail('INVALID_STATE', 'exec_report_not_signed', { month });
    return this.p.transactions.run(ctx, async (tctx) => {
      const at = this.p.clock.now();
      const next: ExecReportRow = {
        ...r,
        status: 'distributed',
        distributedAt: at,
        distributionLog: [...r.distributionLog, { role: 'executive_reader', at: at.toISOString() }],
        updatedAt: at,
      };
      await this.store.execReports.save(tctx, next);
      const snap = await this.store.snapshots.get(r.snapshotId);
      if (snap)
        await this.store.snapshots.save(tctx, { ...snap, status: 'distributed', updatedAt: at });
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m8Ref('exec_report', r.id),
        before: { status: 'signed' },
        after: { status: 'distributed', roles: ['executive_reader'] },
      });
      await publish(this.p, tctx, statsExecReportDistributed, {
        reportId: r.id as UUID,
        periodMonth: r.periodMonth,
      });
      return this.view(ctx, next);
    });
  }
}
