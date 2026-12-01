/**
 * Rapport mensuel au PDG (lot M5-32 ; P8, §10, REQ-M5-024).
 *
 * 1. Génération (`m5.report.author`) : instantanés des indicateurs (`M5KpiSnapshot`) et des
 *    jalons (`M5MilestoneSnapshot`), dernière VAN ; contenu fusionné selon le gabarit
 *    `m5_monthly_report` (§10, sections 1 à 9 + annexe, mention LGO et mention « estimation ») ;
 *    document M0 (`report`, confidentialité `confidential`) avec le plan de signatures
 *    `authored` (RA) → `reviewed` (QA, flag `M5_REPORT_QA_REVIEW`, défaut actif) → `approved`
 *    (`qp_rsd`, à confirmer, QO 12) ; contenu stocké en WORM et haché ; échéance
 *    `M5_MONTHLY_REPORT` (jour 0 = 1er du mois suivant la période, 7 j).
 * 2. Soumission (`authored`), revue, approbation : signatures M0 (`@biovigil/esign`) ; à la
 *    dernière, la version est `signed` (immuable) et le rapport `approved`.
 * 3. Diffusion : notification sans PII (événement seulement, lien) ; export PDF/A audité.
 *
 * @packageDocumentation
 */
import type {
  RequestContext,
  SignatureChallenge,
  SignatureMeaning,
  SignaturePlanStep,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  homologationReportApproved,
  homologationReportDistributed,
  homologationReportDrafted,
  m5MonthlyReportActionBodySchema,
  m5MonthlyReportCreateBodySchema,
} from '@biovigil/contracts/m5';
import { addDays, addMonths, dateToDay, dayToDate, torontoDay } from '../common/dates.js';
import type { M5Flags } from '../common/flags.js';
import {
  audit,
  fail,
  m5Ref,
  newId,
  parseInput,
  publish,
  read,
  sha256Hex,
  write,
  type M5Platform,
} from '../common/platform.js';
import type { KpiService, KpiValue } from '../kpi/kpi.service.js';
import type { MilestoneService } from '../milestones/milestone.service.js';
import type { NpvOutputs, NpvService } from '../npv/npv.service.js';
import type { M5Store, MonthlyReportRow } from '../store/store.js';
import type { ReportRenderer } from './renderer.js';

/** Mention de la Licence du gouvernement ouvert (REQ-M5-024). */
export const OGL_ATTRIBUTION_FR =
  'Contient de l’information visée par la Licence du gouvernement ouvert – Canada';
/** Mise en garde financière (P6-5). */
export const NPV_CAVEAT_FR = 'Estimation ; VAN avant impôts et sans fonds de roulement (voir R2).';

/** Contenu fusionné du rapport. */
export interface ReportContent {
  period: string;
  title: string;
  lines: string[];
}

/** Service du rapport mensuel. */
export class MonthlyReportService {
  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
    private readonly flags: M5Flags,
    private readonly kpis: KpiService,
    private readonly milestones: MilestoneService,
    private readonly npv: NpvService,
    private readonly renderer: ReportRenderer,
  ) {}

  async require(id: string): Promise<MonthlyReportRow> {
    const r = await this.store.monthlyReports.get(id);
    if (!r) fail('NOT_FOUND', 'report_not_found', { id });
    return r;
  }

  view(r: MonthlyReportRow) {
    return {
      id: r.id,
      period: r.period,
      status: r.status,
      documentId: r.documentId,
      npvRunId: r.npvRunId,
      snapshotAt: r.snapshotAt.toISOString(),
    };
  }

  /** Lecture : `executive_reader` ne voit que les rapports approuvés ou diffusés (CR-M5-03). */
  async list(ctx: RequestContext) {
    await read(this.p, ctx, 'm5.report.read');
    const execOnly = !ctx.actor.roles.some((r) => r !== 'executive_reader');
    return (await this.store.monthlyReports.list())
      .filter((r) => !execOnly || ['approved', 'distributed'].includes(r.status))
      .sort((a, b) => b.period.localeCompare(a.period))
      .map((r) => this.view(r));
  }

  /** Construit le contenu à partir des instantanés (fonction pure du jeu de données). */
  async buildContent(
    period: string,
    asOf: Date,
    kpis: KpiValue[],
    npvOutputs: NpvOutputs | undefined,
    npvBase: { ref: number; cur: number; delta: number } | undefined,
  ): Promise<ReportContent> {
    const k = (c: string) => kpis.find((x) => x.code === c);
    const b = await this.milestones.currentBaseline('D');
    const ms = b ? await this.milestones.milestonesOf(b.id) : [];
    const day = torontoDay(asOf);
    const horizon = addDays(day, 60);
    const slipped = ms.filter((m) => m.status === 'late' || m.status === 'at_risk');
    const upcoming = ms.filter(
      (m) => !m.actualEndDate && dateToDay(m.forecastEndDate ?? m.baseEndDate) <= horizon,
    );
    const waves = ms.filter((m) => m.wave);
    const auths = (await this.store.authorizations.list()).filter((a) => !a.deletedAt);
    const deals = (await this.store.deals.list()).filter((d) => !d.deletedAt);
    const alerts = (await this.store.alerts.list())
      .filter((a) => a.status === 'new' || a.status === 'actionable')
      .sort((a, c) => a.severity.localeCompare(c.severity))
      .slice(0, 10);
    const regs = (await this.store.regulatoryItems.list()).filter(
      (r) => !r.deletedAt && ['critical', 'high'].includes(r.impact),
    );
    const questions = (await this.store.authorityQuestions.list()).filter((q) =>
      ['draft', 'sent'].includes(q.status),
    );
    const lines: string[] = [];
    const h = (s: string) => lines.push('', s);
    h('1. Résumé');
    for (const w of waves) {
      const cur = w.actualEndDate ?? w.forecastEndDate ?? w.baseEndDate;
      const v = Math.round((cur.getTime() - w.baseEndDate.getTime()) / 86_400_000);
      const light = v <= 0 ? 'vert' : v <= 60 ? 'jaune' : 'rouge';
      lines.push(
        `Vague ${w.wave} (${w.planCode}) : 1re expédition prévue le ${dateToDay(cur)} (référence ${dateToDay(w.baseEndDate)}, écart ${v} j) — feu ${light}`,
      );
    }
    h('2. Jalons du mois');
    lines.push(`Glissés ou à risque : ${slipped.map((m) => m.planCode).join(', ') || 'aucun'}`);
    lines.push(`À venir sur 60 jours : ${upcoming.map((m) => m.planCode).join(', ') || 'aucun'}`);
    h('3. Autorisations');
    lines.push(
      `En cours à Santé Canada : ${k('AUTH_IN_REVIEW')?.value ?? 0} ; norme dépassée : ${k('AUTH_STD_EXCEEDED')?.value ?? 0} ; crédits obtenus : ${k('FEE_CREDITS_OBTAINED')?.value ?? 0}`,
    );
    lines.push(`Autorisations suivies : ${auths.length}`);
    h('4. Pipeline des concédants (sans données de contact)');
    const stages: Record<string, number> = {};
    for (const d of deals) stages[d.stage] = (stages[d.stage] ?? 0) + 1;
    lines.push(
      Object.entries(stages)
        .map(([s, n]) => `${s} : ${n}`)
        .join(' ; ') || 'Aucune fiche',
    );
    h('5. Veille concurrentielle');
    lines.push(
      alerts
        .filter((a) => a.type !== 'npv_delta')
        .map((a) => `[${a.severity}] ${a.title}`)
        .join(' ; ') || 'Aucune alerte ouverte',
    );
    h('6. Veille réglementaire');
    lines.push(
      regs.map((r) => `[${r.impact}] ${r.title}`).join(' ; ') ||
        'Aucun changement critique ou élevé',
    );
    h('7. Finances');
    lines.push(
      `Frais engagés sur 12 mois : ${k('FEES_COMMITTED_12M')?.value ?? 0} $ ; payés depuis le 1er janvier : ${k('FEES_PAID_YTD')?.value ?? 0} $`,
    );
    if (npvBase) {
      lines.push(
        `VAN de référence : ${npvBase.ref.toFixed(2)} M$ ; VAN recalculée : ${npvBase.cur.toFixed(2)} M$ ; écart : ${npvBase.delta.toFixed(2)} M$`,
      );
      lines.push(
        `Coût d'un mois de retard : environ ${(npvOutputs?.npvPerMonthDelay ?? 0).toFixed(2)} M$`,
      );
      if (npvOutputs?.synthetic)
        lines.push(
          'Données de démonstration synthétiques (configuration de VAN de Biomed à importer).',
        );
      if (npvOutputs?.r2)
        lines.push(
          `Variante R2 (base) : ${npvOutputs.r2.find((s) => s.name === 'base')?.npv.toFixed(2) ?? '—'} M$`,
        );
    }
    lines.push(NPV_CAVEAT_FR);
    h('8. Risques et portes de décision (G0-G3)');
    for (const g of ms.filter((m) => m.kind === 'gate')) {
      lines.push(`${g.planCode} : ${dateToDay(g.forecastEndDate ?? g.baseEndDate)} (${g.status})`);
    }
    h('9. Questions à Santé Canada en attente');
    lines.push(questions.map((q) => q.code).join(', ') || 'Aucune');
    h('Annexe — sources');
    lines.push(OGL_ATTRIBUTION_FR + '.');
    lines.push('Ce rapport ne laisse pas croire à un appui officiel de Santé Canada.');
    return { period, title: `Rapport mensuel au PDG — ${period}`, lines };
  }

  private tiptap(c: ReportContent) {
    return {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: c.title }] },
        ...c.lines
          .filter((l) => l.length > 0)
          .map((l) => ({ type: 'paragraph', content: [{ type: 'text', text: l }] })),
      ],
    };
  }

  /** `POST /reports/monthly` : brouillon de la période. */
  async generate(ctx: RequestContext, body: unknown) {
    const { period } = parseInput(m5MonthlyReportCreateBodySchema, body);
    await this.p.authz.assert(ctx, 'm5.report.author');
    const existing = (await this.store.monthlyReports.list({ period }))[0];
    if (existing && existing.status !== 'superseded' && existing.status !== 'draft') {
      fail('CONFLICT', 'report_period_exists', { period });
    }
    // Instantané : 1er du mois suivant la période (P8-1), sans dépasser l'instant courant.
    const day0 = addMonths(`${period}-01`, 1);
    const now = this.p.clock.now();
    const snapshotAt = new Date(Math.min(now.getTime(), dayToDate(day0).getTime() + 5 * 3_600_000));
    // VAN : dernière exécution (créée si aucune).
    let run = await this.npv.latest();
    if (!run || run.isReference) {
      await this.npv.recalculate(ctx, { reason: `Rapport mensuel ${period}` }, 'system');
      run = await this.npv.latest();
    }
    if (!run) fail('INVALID_STATE', 'npv_unavailable');
    const ref = (
      await this.store.npvRuns.list({ isReference: true, modelVersion: run.modelVersion })
    )[0];
    const kpis = await this.kpis.compute(snapshotAt);
    const content = await this.buildContent(
      period,
      snapshotAt,
      kpis,
      run.outputs as unknown as NpvOutputs,
      {
        ref: ref?.baseNpv ?? run.baseNpv,
        cur: run.baseNpv,
        delta: run.deltaVsReference,
      },
    );
    const qaReview = await this.flags.get('M5_REPORT_QA_REVIEW');
    const plan: SignaturePlanStep[] = [
      { order: 1, meaning: 'authored', assigneeRole: 'regulatory_affairs' },
      ...(qaReview ? [{ order: 2, meaning: 'reviewed' as const, assigneeRole: 'qa' }] : []),
      { order: qaReview ? 3 : 2, meaning: 'approved', assigneeRole: 'qp_rsd' },
    ];
    const reportId = existing?.id ?? newId(this.p.clock);
    const doc = await this.p.documents.create(ctx, {
      type: 'report',
      title: content.title,
      module: 'm5',
      language: 'fr',
      confidentiality: 'confidential',
      classificationCode: 'M5-REPORT-MONTHLY',
      links: [{ entity: m5Ref('monthly_report', reportId) }],
      source: { kind: 'generated', tiptapJson: this.tiptap(content) },
      signaturePlanOverride: plan,
    });
    const json = JSON.stringify(content);
    const stored = await this.p.transactions.run(ctx, (tctx) =>
      this.p.storage.put(tctx, {
        bytes: new TextEncoder().encode(json),
        mime: 'application/json',
        filename: `m5-report-${period}.json`,
        worm: { retainUntil: new Date(now.getTime() + 25 * 365 * 86_400_000).toISOString() },
      }),
    );
    return write(this.p, ctx, 'm5.report.author', undefined, async (tctx) => {
      const b = await this.milestones.currentBaseline('D');
      if (b) await this.milestones.snapshot(tctx, b.id, snapshotAt);
      await this.kpis.snapshot(tctx, snapshotAt);
      const row: MonthlyReportRow = {
        id: reportId,
        period,
        status: 'draft',
        documentId: doc.id,
        npvRunId: run.id,
        snapshotAt,
        documentVersionId: doc.currentVersion.id,
        contentFileId: stored.fileId,
        contentSha256: sha256Hex(json),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      await this.store.monthlyReports.save(tctx, row);
      await audit(this.p, tctx, {
        action: existing ? 'update' : 'create',
        entity: m5Ref('monthly_report', row.id),
        after: { period, documentId: doc.id, contentSha256: row.contentSha256, npvRunId: run.id },
        ...(existing ? { reason: 'Régénération du brouillon' } : {}),
      });
      await publish(this.p, tctx, homologationReportDrafted, {
        reportId: row.id as UUID,
        period,
        occurredAt: now.toISOString(),
        actorId: ctx.actor.id,
      });
      await this.p.deadlines.schedule(tctx, {
        rule: 'M5_MONTHLY_REPORT',
        entity: m5Ref('monthly_report', row.id),
        day0,
        day0Evidence: { note: `jour 0 : rapport mensuel ${row.id}` },
      });
      return this.view(row);
    });
  }

  /** Contenu stocké, revérifié par son hachage. */
  async content(ctx: RequestContext, id: string): Promise<ReportContent> {
    const r = await this.require(id);
    if (!r.contentFileId) fail('INVALID_STATE', 'report_without_content', { id });
    const f = await this.p.storage.get(ctx, r.contentFileId as UUID);
    const chunks: Uint8Array[] = [];
    const reader = f.stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) chunks.push(value as Uint8Array);
    }
    const json = Buffer.concat(chunks).toString('utf8');
    if (sha256Hex(json) !== r.contentSha256)
      fail('HASH_MISMATCH', 'report_content_altered', { id });
    return JSON.parse(json) as ReportContent;
  }

  private meaningFor(status: MonthlyReportRow['status'], pending: SignatureMeaning | undefined) {
    if (status === 'draft') return 'authored' as const;
    return pending;
  }

  /** Défi de signature de l'étape suivante (`authored`, `reviewed`, `approved`). */
  async signChallenge(ctx: RequestContext, id: string): Promise<SignatureChallenge> {
    const r = await this.require(id);
    const doc = await this.p.documents.get(ctx, r.documentId as UUID);
    if (r.status === 'draft') {
      await this.p.authz.assert(ctx, 'm5.report.author');
      if (doc.currentVersion.status === 'draft')
        await this.p.documents.submitForReview(ctx, doc.currentVersion.id);
    }
    const fresh = await this.p.documents.get(ctx, r.documentId as UUID);
    const pending = fresh.currentVersion.steps.find((s) => s.status === 'pending')?.meaning;
    const meaning = this.meaningFor(r.status, pending);
    if (!meaning) fail('INVALID_STATE', 'no_pending_signature', { id });
    await this.p.authz.assert(
      ctx,
      meaning === 'authored'
        ? 'm5.report.author'
        : meaning === 'reviewed'
          ? 'm5.report.review'
          : 'm5.report.approve',
    );
    return this.p.esign.createChallenge(ctx, {
      target: { kind: 'document_version', documentVersionId: fresh.currentVersion.id },
      meaning,
    });
  }

  /** `submit` (signature `authored`) et `sign` (`reviewed`, `approved`). */
  async sign(ctx: RequestContext, id: string, body: unknown) {
    const b = parseInput(m5MonthlyReportActionBodySchema, body);
    if (!b.esign) fail('VALIDATION', 'esign_required');
    const r = await this.require(id);
    if (!['draft', 'in_review'].includes(r.status))
      fail('INVALID_STATE', 'report_not_signable', { id });
    return this.p.transactions.run(ctx, async (tctx) => {
      const sig = await this.p.esign.sign(tctx, b.esign as NonNullable<typeof b.esign>);
      const meaning = sig.meaning;
      await this.p.authz.assert(
        ctx,
        meaning === 'authored'
          ? 'm5.report.author'
          : meaning === 'reviewed'
            ? 'm5.report.review'
            : 'm5.report.approve',
      );
      const doc = await this.p.documents.get(ctx, r.documentId as UUID);
      const signed = doc.currentVersion.status === 'signed';
      const next: MonthlyReportRow = {
        ...r,
        status: signed ? 'approved' : 'in_review',
        documentVersionId: doc.currentVersion.id,
        updatedAt: this.p.clock.now(),
      };
      await this.store.monthlyReports.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'sign',
        entity: m5Ref('monthly_report', id),
        before: { status: r.status },
        after: { status: next.status, meaning, signatureId: sig.id },
      });
      if (signed) await this.markMet(tctx, id);
      if (signed) {
        await publish(this.p, tctx, homologationReportApproved, {
          reportId: id as UUID,
          period: r.period,
          documentVersionId: doc.currentVersion.id,
        });
      }
      return this.view(next);
    });
  }

  private async markMet(tctx: TxRequestContext, id: string) {
    const dl = (await this.p.deadlines.listForEntity(m5Ref('monthly_report', id))).find(
      (d) => d.rule === 'M5_MONTHLY_REPORT' && d.status !== 'met',
    );
    if (dl) {
      await this.p.deadlines.markMet(tctx, dl.id, {
        kind: 'document_signed',
        ref: `m5:monthly_report:${id}`,
      });
    }
  }

  /** Diffusion (lien seulement, sans PII). */
  async distribute(ctx: RequestContext, id: string, body: unknown) {
    parseInput(m5MonthlyReportActionBodySchema, body ?? {});
    const r = await this.require(id);
    if (r.status !== 'approved') fail('INVALID_STATE', 'report_not_approved', { id });
    return write(this.p, ctx, 'm5.report.author', undefined, async (tctx) => {
      const next = { ...r, status: 'distributed' as const, updatedAt: this.p.clock.now() };
      await this.store.monthlyReports.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m5Ref('monthly_report', id),
        before: { status: r.status },
        after: { status: 'distributed' },
      });
      await publish(this.p, tctx, homologationReportDistributed, {
        reportId: id as UUID,
        period: r.period,
        documentVersionId: r.documentVersionId as UUID,
      });
      return this.view(next);
    });
  }

  /** Export PDF (rendu du contenu signé, haché et audité). */
  async exportPdf(
    ctx: RequestContext,
    id: string,
  ): Promise<{ bytes: Uint8Array; sha256: string; conformance: string }> {
    await read(this.p, ctx, 'm5.report.read');
    const r = await this.require(id);
    const execOnly = !ctx.actor.roles.some((x) => x !== 'executive_reader');
    if (execOnly && !['approved', 'distributed'].includes(r.status))
      fail('FORBIDDEN', 'report_not_approved', { id });
    const c = await this.content(ctx, id);
    const bytes = await this.renderer.render(c.title, c.lines);
    const sha = sha256Hex(bytes);
    await this.p.transactions.run(ctx, (tctx) =>
      audit(this.p, tctx, {
        action: 'export',
        entity: m5Ref('monthly_report', id),
        metadata: { format: 'pdf', sha256: sha, conformance: this.renderer.conformance },
      }),
    );
    return { bytes, sha256: sha, conformance: this.renderer.conformance };
  }
}
