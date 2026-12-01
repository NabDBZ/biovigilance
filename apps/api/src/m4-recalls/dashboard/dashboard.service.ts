/**
 * Tableau de bord de conformité et file de travail de M4 (lot M4-20 ; M4 §9 E1, E2).
 *
 * - `GET /dashboard` : indicateurs (rappels en cours, % destinataires avisés et répondants,
 *   pénuries affichées, incidents RSD ouverts, rapports mensuels, retours en quarantaine, plaintes
 *   ouvertes, fraîcheur des imports, dernier rappel simulé) et échéances ouvertes.
 * - `GET /work-items` : chaque dossier ouvert (rappel, pénurie, plainte, incident RSD) avec son
 *   état, sa prochaine échéance (compte à rebours à la minute pour les règles en heures), son
 *   responsable et sa prochaine action.
 *
 * @packageDocumentation
 */
import type { DeadlineView, EntityRef, RequestContext, UUID } from '@biovigil/contracts';
import { m4DeadlineRule } from '@biovigil/contracts/m4';
import { m4Ref, nowIso, type M4Platform } from '../common/platform.js';
import { recallNextAction } from '../recalls/core/recall.service.js';
import { incidentNextAction } from '../rsd/incidents/incident.service.js';
import type { M4Store } from '../store/store.js';

/** Dossier de la file de travail. */
export interface M4WorkItem {
  kind: 'recall' | 'shortage' | 'complaint' | 'rsd_incident';
  id: UUID;
  number: string;
  status: string;
  nextAction: string;
  ownerRole: string;
  deadline: { rule: string; dueAt: string; status: string; hourly: boolean } | null;
}

const COMPLAINT_NEXT: Record<string, string> = {
  received: 'triage',
  triaged: 'notify_licensor',
  investigating: 'record_licensor_response',
  licensor_responded: 'define_capa',
  under_hha: 'define_capa',
  capa: 'close',
};

const SHORTAGE_NEXT: Record<string, string> = {
  signal: 'confirm_or_dismiss',
  confirmed: 'post_on_hps',
  posted_anticipated: 'post_updates',
  posted_actual: 'post_updates',
};

const CLOSED = new Set([
  'closed',
  'cancelled',
  'dismissed',
  'avoided',
  'resolved',
  'not_applicable',
  'converted_to_discontinuation',
]);

/** Service du tableau de bord. */
export class M4DashboardService {
  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
  ) {}

  /** Prochaine échéance ouverte (ou manquée) d'une entité. */
  private async nextDeadline(entity: EntityRef): Promise<M4WorkItem['deadline']> {
    const open = (await this.p.deadlines.listForEntity(entity))
      .filter((d: DeadlineView) => d.status === 'open' || d.status === 'missed')
      .sort((a, b) => (a.dueAt < b.dueAt ? -1 : 1));
    const d = open[0];
    if (!d) return null;
    let hourly = false;
    try {
      hourly = m4DeadlineRule(d.rule).computation.kind === 'hours';
    } catch {
      hourly = false;
    }
    return { rule: d.rule, dueAt: d.dueAt, status: d.status, hourly };
  }

  /** `GET /work-items`. */
  async workItems(ctx: RequestContext): Promise<M4WorkItem[]> {
    await this.p.authz.assert(ctx, 'm4.dashboard.read');
    const canRsd = await this.p.authz.can(ctx, 'm4.rsd_incident.read');
    const out: M4WorkItem[] = [];
    for (const r of await this.store.find('m4Recall')) {
      if (CLOSED.has(r.status)) continue;
      out.push({
        kind: 'recall',
        id: r.id,
        number: r.number,
        status: r.status,
        nextAction: recallNextAction(r.status),
        ownerRole: 'qa',
        deadline: await this.nextDeadline(m4Ref('recall', r.id)),
      });
    }
    for (const s of await this.store.find('m4Shortage')) {
      if (CLOSED.has(s.status)) continue;
      out.push({
        kind: 'shortage',
        id: s.id,
        number: s.number,
        status: s.status,
        nextAction: SHORTAGE_NEXT[s.status] ?? 'none',
        ownerRole: 'regulatory_affairs',
        deadline: await this.nextDeadline(m4Ref('shortage', s.id)),
      });
    }
    for (const c of await this.store.find('m4Complaint')) {
      if (CLOSED.has(c.status) || c.deletedAt) continue;
      out.push({
        kind: 'complaint',
        id: c.id,
        number: c.number,
        status: c.status,
        nextAction: COMPLAINT_NEXT[c.status] ?? 'none',
        ownerRole: 'qa',
        deadline: await this.nextDeadline(m4Ref('complaint', c.id)),
      });
    }
    if (canRsd) {
      for (const i of await this.store.find('m4RsdIncident')) {
        if (CLOSED.has(i.status) && i.status !== 'not_applicable') continue;
        const deadline = await this.nextDeadline(m4Ref('rsd_incident', i.id));
        if (i.status === 'not_applicable' && !deadline) continue;
        out.push({
          kind: 'rsd_incident',
          id: i.id,
          number: i.number,
          status: i.status,
          nextAction: incidentNextAction(i),
          ownerRole: 'qp_rsd',
          deadline,
        });
      }
    }
    // Les plus urgents d'abord (sans échéance à la fin).
    return out.sort((a, b) =>
      (a.deadline?.dueAt ?? '9999') < (b.deadline?.dueAt ?? '9999') ? -1 : 1,
    );
  }

  /** `GET /dashboard`. */
  async dashboard(ctx: RequestContext) {
    const items = await this.workItems(ctx);
    const now = this.p.clock.now().getTime();
    const consignees = await this.store.find('m4RecallConsignee');
    const pct = (n: number, d: number) => (d === 0 ? 100 : Math.round((100 * n) / d));
    const notified = pct(consignees.filter((c) => c.notifiedAt).length, consignees.length);
    const responded = pct(consignees.filter((c) => c.ackReceivedAt).length, consignees.length);
    const missed = items.filter((i) => i.deadline?.status === 'missed').length;
    const urgent = items.filter(
      (i) => i.deadline && Date.parse(i.deadline.dueAt) - now < 24 * 3600_000,
    ).length;
    const imports = await this.store.find('m4ImportBatch', { status: 'accepted' });
    const lastImport = imports
      .map((b) => b.acceptedAt ?? b.receivedAt)
      .sort()
      .at(-1);
    const stale = !lastImport || now - Date.parse(lastImport) > 24 * 3600_000;
    const count = (k: M4WorkItem['kind']) => items.filter((i) => i.kind === k).length;
    const quarantined = (await this.store.find('m4Return', { status: 'quarantined' })).length;
    const indicators = [
      { key: 'deadlines.missed', value: missed, status: missed > 0 ? 'critical' : 'ok' },
      { key: 'deadlines.due_24h', value: urgent, status: urgent > 0 ? 'warning' : 'ok' },
      { key: 'recalls.open', value: count('recall'), status: 'ok' },
      {
        key: 'recalls.consignees_notified_pct',
        value: notified,
        status: notified < 100 ? 'warning' : 'ok',
      },
      {
        key: 'recalls.consignees_responded_pct',
        value: responded,
        status: responded < 100 ? 'warning' : 'ok',
      },
      { key: 'shortages.open', value: count('shortage'), status: 'ok' },
      { key: 'complaints.open', value: count('complaint'), status: 'ok' },
      {
        key: 'rsd.incidents_open',
        value: count('rsd_incident'),
        status: count('rsd_incident') > 0 ? 'warning' : 'ok',
      },
      { key: 'returns.quarantined', value: quarantined, status: 'ok' },
      { key: 'imports.stale', value: stale ? 1 : 0, status: stale ? 'warning' : 'ok' },
    ] as const;
    const openDeadlines: DeadlineView[] = [];
    for (const i of items) {
      const type = i.kind;
      for (const d of await this.p.deadlines.listForEntity(m4Ref(type, i.id))) {
        if (d.status === 'open' || d.status === 'missed') openDeadlines.push(d);
      }
    }
    return { generatedAt: nowIso(this.p.clock), indicators: [...indicators], openDeadlines };
  }
}
