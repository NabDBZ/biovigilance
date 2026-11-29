/**
 * Tableau de bord et indicateurs de M2 (lot M2-21 ; M2 §9 écran 1) :
 *
 * - **compteurs** et échéances à venir (30 j) ;
 * - **dossiers ouverts** : chaque dossier affiche son état, son échéance la plus proche (compte à
 *   rebours, à la minute pour les règles en heures), le responsable et la prochaine action ;
 * - **indicateurs** de la période (numérateur et dénominateur, jamais de PII) : RSA finalisés
 *   dans les 70 j, demandes soumises à temps, délai médian avant l'avis de mesure étrangère et part
 *   dans les 72 h, mesures triées hors portée, âge moyen des signaux ouverts, signaux validés dans
 *   les 30 j, cycles de veille manqués, écarts de calendrier (doit valoir 0), rapports de
 *   diffusion à 14 j.
 *
 * @packageDocumentation
 */
import type { DeadlineView, RequestContext } from '@biovigil/contracts';
import { m2KpiQuerySchema } from '@biovigil/contracts/m2';
import { m2Ref, nowIso, parseInput, type M2Platform } from '../common/platform.js';
import type { M2Kind, M2Rec } from '../store/model.js';
import type { M2Store } from '../store/store.js';

const DAY_MS = 86_400_000;
const HOUR_RULES = new Set([
  'M2_HC_FOREIGN_ACTION_72H',
  'M2_HC_SIG_CHANGE_NOTIFY',
  'M2_HC_HPRC_URGENT_48H',
  'M2_FOREIGN_WATCH_CYCLE',
]);

type DossierKind =
  | 'report'
  | 'hc_request'
  | 'signal'
  | 'foreign_action'
  | 'notice'
  | 'rmp'
  | 'risk_communication';

interface KindDef {
  store: M2Kind;
  entityType: string;
  closed: readonly string[];
  title: (r: Record<string, unknown>) => string;
  /** Responsable et prochaine action selon l'état. */
  next: Record<string, [owner: string, action: string]>;
}

const KINDS: Record<DossierKind, KindDef> = {
  report: {
    store: 'report',
    entityType: 'm2_periodic_report',
    closed: ['acknowledged', 'cancelled'],
    title: (r) => `${String(r['type'])} ${String(r['periodStart'])} → ${String(r['periodEnd'])}`,
    next: {
      scheduled: ['pv_specialist', 'await_dlp'],
      data_locked: ['pv_specialist', 'compile'],
      compiled: ['pv_specialist', 'create_document'],
      drafting: ['pv_specialist', 'conclude_and_submit_for_review'],
      in_review: ['medical_reviewer', 'review_and_sign'],
      final: ['regulatory_affairs', 'await_hc_request'],
      submission_pending: ['regulatory_affairs', 'submit_via_m6'],
      submitted: ['regulatory_affairs', 'await_acknowledgement'],
    },
  },
  hc_request: {
    store: 'hcRequest',
    entityType: 'm2_hc_request',
    closed: ['closed'],
    title: (r) => `${String(r['type'])} — ${String(r['legalBasis'] ?? '')}`,
    next: {
      received: ['regulatory_affairs', 'scope_request'],
      scoping: ['regulatory_affairs', 'set_due_date'],
      due_date_set: ['pv_specialist', 'prepare_deliverable'],
      in_progress: ['pv_specialist', 'prepare_deliverable'],
      ready_to_submit: ['regulatory_affairs', 'submit_via_m6'],
      submitted: ['regulatory_affairs', 'await_acknowledgement'],
    },
  },
  signal: {
    store: 'signal',
    entityType: 'm2_signal',
    closed: ['closed', 'not_validated'],
    title: (r) => String(r['title']),
    next: {
      detected: ['medical_reviewer', 'validate_signal'],
      in_validation: ['medical_reviewer', 'validate_signal'],
      validated: ['medical_reviewer', 'assess_signal'],
      in_assessment: ['medical_reviewer', 'assess_signal'],
      assessed: ['pv_head', 'decide_signal'],
      action_in_progress: ['pv_head', 'complete_actions'],
    },
  },
  foreign_action: {
    store: 'foreignAction',
    entityType: 'm2_foreign_action',
    closed: ['closed', 'not_applicable'],
    title: (r) => String(r['title']),
    next: {
      detected: ['pv_specialist', 'triage'],
      triaged: ['medical_reviewer', 'countersign_or_assess'],
      assessing: ['medical_reviewer', 'qhp_assessment'],
      notice_drafting: ['pv_head', 'approve_notice'],
      notice_approved: ['regulatory_affairs', 'submit_via_m6'],
      submitted: ['pv_head', 'decide_follow_up'],
      follow_up_pending: ['pv_head', 'submit_follow_up'],
    },
  },
  notice: {
    store: 'notice',
    entityType: 'm2_significant_change_notice',
    closed: ['acknowledged'],
    title: (r) => String(r['description'] ?? r['number']),
    next: {
      draft: ['pv_specialist', 'create_notice_document'],
      in_review: ['pv_head', 'approve_notice'],
      signed: ['regulatory_affairs', 'submit_via_m6'],
      submitted: ['regulatory_affairs', 'await_acknowledgement'],
    },
  },
  rmp: {
    store: 'rmp',
    entityType: 'm2_risk_management_plan',
    closed: ['superseded', 'withdrawn', 'accepted'],
    title: (r) => `${String(r['type'])} ${String(r['versionLabel'])}`,
    next: {
      draft: ['pv_specialist', 'prepare_rmp_documents'],
      in_review: ['pv_head', 'approve_rmp'],
      approved_internal: ['regulatory_affairs', 'submit_via_m6'],
      submitted: ['regulatory_affairs', 'await_hc_review'],
      under_hc_review: ['regulatory_affairs', 'await_hc_review'],
      clarification_requested: ['regulatory_affairs', 'answer_clarification'],
      update_required: ['pv_specialist', 'create_new_version'],
    },
  },
  risk_communication: {
    store: 'riskComm',
    entityType: 'm2_risk_communication',
    closed: ['closed'],
    title: (r) => `${String(r['type'])} (${String(r['priority'])})`,
    next: {
      proposed: ['pv_specialist', 'draft_hprc'],
      drafting: ['regulatory_affairs', 'submit_to_hc'],
      submitted_to_hc: ['regulatory_affairs', 'await_hc_approval'],
      hc_revisions: ['pv_specialist', 'revise_draft'],
      hc_approved: ['regulatory_affairs', 'translate'],
      translating: ['regulatory_affairs', 'verify_translation'],
      translation_verified: ['pv_head', 'sign_copies'],
      signed: ['regulatory_affairs', 'disseminate'],
      disseminated: ['regulatory_affairs', 'report_distribution'],
      distribution_reported: ['pv_head', 'close'],
    },
  },
};

const isOpen = (d: DeadlineView) => d.status === 'open' || (d.status === 'missed' && !d.metAt);

/** Tableau de bord et indicateurs. */
export class DashboardService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
  ) {}

  private async deadlinesOf(entityType: string, id: string) {
    return this.p.deadlines.listForEntity(m2Ref(entityType, id));
  }

  /** `GET /dashboard`. */
  async dashboard(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm2.dashboard.read');
    const now = nowIso(this.p.clock);
    const horizon = new Date(Date.parse(now) + 30 * DAY_MS).toISOString();
    const dossiers: {
      kind: DossierKind;
      id: string;
      number: string;
      title: string;
      status: string;
      dueAt: string | null;
      rule: string | null;
      hourly: boolean;
      ownerRole: string;
      nextAction: string;
    }[] = [];
    const counts: Record<DossierKind, number> = {
      report: 0,
      hc_request: 0,
      signal: 0,
      foreign_action: 0,
      notice: 0,
      rmp: 0,
      risk_communication: 0,
    };
    const upcoming: DeadlineView[] = [];
    let missed = 0;
    for (const [kind, def] of Object.entries(KINDS) as [DossierKind, KindDef][]) {
      for (const raw of await this.store.find(def.store)) {
        const r = raw as unknown as Record<string, unknown>;
        const status = String(r['status']);
        if (def.closed.includes(status)) continue;
        counts[kind] += 1;
        const dls = (await this.deadlinesOf(def.entityType, String(r['id']))).filter(isOpen);
        missed += dls.filter((d) => d.status === 'missed' || d.dueAt < now).length;
        upcoming.push(...dls.filter((d) => d.dueAt <= horizon));
        const nearest = dls.sort((a, b) => (a.dueAt < b.dueAt ? -1 : 1))[0];
        const [ownerRole, nextAction] = def.next[status] ?? ['pv_head', 'review'];
        dossiers.push({
          kind,
          id: String(r['id']),
          number: String(r['number']),
          title: def.title(r).slice(0, 300),
          status,
          dueAt: nearest?.dueAt ?? null,
          rule: nearest?.rule ?? null,
          hourly: nearest ? HOUR_RULES.has(nearest.rule) : false,
          ownerRole,
          nextAction,
        });
      }
    }
    // Les mesures étrangères (72 h) en tête, puis l'échéance la plus proche.
    dossiers.sort(
      (a, b) =>
        Number(b.kind === 'foreign_action') - Number(a.kind === 'foreign_action') ||
        (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999'),
    );
    const overdueCommitments = (await this.store.find('commitment')).filter(
      (c) => c.status === 'overdue',
    ).length;
    return {
      asOf: now,
      counters: {
        reportsOpen: counts.report,
        hcRequestsOpen: counts.hc_request,
        signalsOpen: counts.signal,
        foreignActionsOpen: counts.foreign_action,
        noticesOpen: counts.notice,
        rmpCommitmentsOverdue: overdueCommitments,
        riskCommunicationsOpen: counts.risk_communication,
        deadlinesMissed: missed,
      },
      upcomingDeadlines: upcoming.sort((a, b) => (a.dueAt < b.dueAt ? -1 : 1)).slice(0, 50),
      dossiers,
    };
  }

  /** `GET /kpis` : indicateurs de la période `[from, to]` (dates HE, bornes incluses). */
  async kpis(ctx: RequestContext, query: unknown) {
    const q = parseInput(m2KpiQuerySchema, query);
    await this.p.authz.assert(ctx, 'm2.dashboard.read');
    const inPeriod = (iso: string | null | undefined) =>
      !!iso && iso.slice(0, 10) >= q.from && iso.slice(0, 10) <= q.to;
    const sub = <T extends { substanceId: string }>(rows: T[]) =>
      q.substanceId ? rows.filter((r) => r.substanceId === q.substanceId) : rows;
    const kpi = (code: string, numerator: number, denominator: number, ratio = true) => ({
      code,
      numerator,
      denominator,
      rate:
        ratio && denominator > 0 ? Math.round((numerator / denominator) * 10_000) / 10_000 : null,
    });
    const onTime = async (entityType: string, ids: string[], rules: readonly string[]) => {
      let met = 0;
      let total = 0;
      for (const id of ids) {
        for (const d of await this.deadlinesOf(entityType, id)) {
          if (!rules.includes(d.rule) || !inPeriod(d.dueAt)) continue;
          total += 1;
          if (d.metAt && d.metAt <= d.dueAt) met += 1;
        }
      }
      return [met, total] as const;
    };
    const reports = sub(await this.store.find('report'));
    const [asrMet, asrTotal] = await onTime(
      'm2_periodic_report',
      reports.map((r) => r.id),
      ['M2_HC_ASR_FINALIZE_70D'],
    );
    const requests = await this.store.find('hcRequest');
    const [reqMet, reqTotal] = await onTime(
      'm2_hc_request',
      requests.map((r) => r.id),
      [
        'M2_HC_ASR_REQUEST_DUE',
        'M2_HC_IRSR_DUE',
        'M2_HC_CASE_FORMS_DUE',
        'M2_HC_VANESSA_ORDER_DUE',
      ],
    );
    const fas = sub(await this.store.find('foreignAction')).filter((a) => inPeriod(a.awarenessAt));
    const notified = fas.filter((a) => a.submittedAt);
    const hours = notified
      .map((a) => (Date.parse(a.submittedAt as string) - Date.parse(a.awarenessAt)) / 3_600_000)
      .sort((a, b) => a - b);
    const median = hours.length
      ? hours.length % 2
        ? (hours[(hours.length - 1) / 2] as number)
        : ((hours[hours.length / 2 - 1] as number) + (hours[hours.length / 2] as number)) / 2
      : 0;
    const within72 = hours.filter((h) => h <= 72).length;
    const outOfScope = fas.filter((a) => a.applicability === 'out_of_scope').length;
    const signals = sub(await this.store.find('signal'));
    const open = signals.filter((s) => !['closed', 'not_validated'].includes(s.status));
    const ageDays = open.reduce(
      (n, s) =>
        n + Math.floor((Date.parse(nowIso(this.p.clock)) - Date.parse(s.detectedAt)) / DAY_MS),
      0,
    );
    const detected = signals.filter((s) => inPeriod(s.detectedAt));
    const validated30 = detected.filter(
      (s) => s.validatedAt && Date.parse(s.validatedAt) - Date.parse(s.detectedAt) <= 30 * DAY_MS,
    ).length;
    let missedCycles = 0;
    for (const a of await this.store.find('foreignAuthority')) {
      for (const d of await this.deadlinesOf('m2_foreign_authority', a.id)) {
        if (
          d.rule === 'M2_FOREIGN_WATCH_CYCLE' &&
          inPeriod(d.dueAt) &&
          (d.status === 'missed' || (d.metAt ?? '') > d.dueAt)
        ) {
          missedCycles += 1;
        }
      }
    }
    // Écarts de calendrier : une période qui ne commence pas le lendemain de la précédente.
    let gaps = 0;
    const bySchedule = new Map<string, M2Rec<'report'>[]>();
    for (const r of reports.filter((x) => x.scheduleId && x.status !== 'cancelled')) {
      const list = bySchedule.get(r.scheduleId as string) ?? [];
      list.push(r);
      bySchedule.set(r.scheduleId as string, list);
    }
    for (const list of bySchedule.values()) {
      list.sort((a, b) => (a.periodStart < b.periodStart ? -1 : 1));
      for (let i = 1; i < list.length; i++) {
        const prevEnd = Date.parse(`${(list[i - 1] as M2Rec<'report'>).periodEnd}T12:00:00Z`);
        const start = Date.parse(`${(list[i] as M2Rec<'report'>).periodStart}T12:00:00Z`);
        if (start - prevEnd !== DAY_MS) gaps += 1;
      }
    }
    const comms = sub(await this.store.find('riskComm'));
    const [distMet, distTotal] = await onTime(
      'm2_risk_communication',
      comms.map((c) => c.id),
      ['M2_HC_HPRC_DISTRIBUTION_14D'],
    );
    return {
      from: q.from,
      to: q.to,
      kpis: [
        kpi('asr_finalized_within_70d', asrMet, asrTotal),
        kpi('hc_requests_submitted_on_time', reqMet, reqTotal),
        kpi('foreign_action_median_hours', Math.round(median), notified.length, false),
        kpi('foreign_actions_notified_within_72h', within72, notified.length),
        kpi('foreign_actions_out_of_scope', outOfScope, fas.length),
        kpi('signals_open_mean_age_days', ageDays, open.length, false),
        kpi('signals_validated_within_30d', validated30, detected.length),
        kpi('foreign_watch_cycles_missed', missedCycles, 0, false),
        kpi('schedule_gaps', gaps, 0, false),
        kpi('hprc_distribution_reported_within_14d', distMet, distTotal),
      ],
    };
  }
}
