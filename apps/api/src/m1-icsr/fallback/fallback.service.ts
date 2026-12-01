/**
 * Mode dégradé (lot M1-37, REQ-M1-022, REQ-M1-006 ; procédure `docs/specs/m1-mode-degrade.md`) :
 * quand BioVigil ou le canal électronique est indisponible, les signalements arrivent sur papier
 * (télécopie, poste) ou par courriel et le CIOMS I est transmis hors système. Le responsable PV
 * ouvre un **épisode** ; les signalements sont saisis **a posteriori** avec leur **date réelle de
 * réception conservée** (le jour 0 ne se déplace jamais vers la date de saisie) ; chaque envoi de
 * CIOMS I est **consigné** (date réelle, canal, référence de confirmation) et ouvre une tâche de
 * rapprochement : à la reprise, le cas est (re)soumis par M6 et la confirmation de Santé Canada est
 * versée au dossier. Le délai de saisie est audité (date réelle, date de saisie).
 *
 * @packageDocumentation
 */
import type { IsoInstant, RequestContext, UUID } from '@biovigil/contracts';
import type { CaseService } from '../cases/case.service.js';
import { audit, fail, m1Ref, newId, nowIso, write, type M1Platform } from '../common/platform.js';
import type { IntakeService } from '../validity/intake.service.js';
import type { DegradedEntry, DegradedEpisode, FallbackStore } from './store.js';

/** Type de tâche de rapprochement après un envoi CIOMS hors système. */
export const FALLBACK_RECONCILE_TASK_TYPE = 'm1.fallback_reconcile';

/** Rapport de clôture d'un épisode. */
export interface EpisodeReport {
  episodeId: UUID;
  paperIntakes: number;
  ciomsSent: number;
  /** Intakes encore à valider (jour 0 réel conservé). */
  pendingValidation: number;
  maxEntryDelayHours: number;
}

const hours = (a: string, b: string) => Math.max(0, (Date.parse(b) - Date.parse(a)) / 3_600_000);

/** Service du mode dégradé. */
export class FallbackService {
  constructor(
    private readonly p: M1Platform,
    private readonly intakes: IntakeService,
    private readonly cases: CaseService,
    private readonly store: FallbackStore,
  ) {}

  /** Ouvre un épisode (`m1.case.approve` : responsable PV). */
  async declare(
    ctx: RequestContext,
    input: { reason: string; startedAt?: IsoInstant; drill?: boolean },
  ): Promise<DegradedEpisode> {
    return write(this.p, ctx, 'm1.case.approve', undefined, async (tctx) => {
      if (!input.reason.trim()) fail('REASON_REQUIRED', 'reason_required');
      if (await this.store.openEpisode()) fail('CONFLICT', 'degraded_episode_open');
      const now = nowIso(this.p.clock);
      const startedAt = input.startedAt ?? (now as IsoInstant);
      if (Date.parse(startedAt) > Date.parse(now)) fail('VALIDATION', 'started_at_in_future');
      const e: DegradedEpisode = {
        id: newId(this.p.clock),
        startedAt,
        reason: input.reason,
        drill: input.drill ?? false,
        declaredById: ctx.actor.id,
      };
      await this.store.saveEpisode(tctx, e);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m1Ref('icsr_degraded_episode', e.id),
        after: { episodeId: e.id, startedAt, drill: e.drill },
        reason: input.reason,
        metadata: { kind: 'degraded_mode_declared' },
      });
      return e;
    });
  }

  /** Saisie a posteriori d'un signalement reçu sur papier ; la date réelle de réception est conservée. */
  async recordPaperIntake(
    ctx: RequestContext,
    episodeId: UUID,
    input: { receivedAt: IsoInstant; channel: 'fax' | 'mail' | 'phone' | 'email'; summary: string },
  ) {
    await this.p.authz.assert(ctx, 'm1.intake.import');
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const ep = await this.requireEpisode(episodeId);
      const now = nowIso(this.p.clock);
      if (Date.parse(input.receivedAt) < Date.parse(ep.startedAt)) {
        fail('VALIDATION', 'received_before_episode');
      }
      if (ep.endedAt && Date.parse(input.receivedAt) > Date.parse(ep.endedAt)) {
        fail('VALIDATION', 'received_after_episode');
      }
      const created = await this.intakes.create(tctx, {
        channel:
          input.channel === 'phone' ? 'phone' : input.channel === 'email' ? 'email' : 'other',
        receivedAt: input.receivedAt,
        summaryFree: `[degraded:${episodeId}:${input.channel}]\n${input.summary}`,
      });
      const entry: DegradedEntry = {
        id: newId(this.p.clock),
        episodeId,
        kind: 'paper_intake',
        intakeId: created.id,
        receivedAt: input.receivedAt,
        enteredAt: now,
        channel: input.channel,
      };
      await this.store.saveEntry(tctx, entry);
      await audit(this.p, tctx, {
        action: 'import',
        entity: m1Ref('icsr_intake', created.id),
        reason: 'degraded_mode_entry',
        metadata: {
          episodeId,
          channel: input.channel,
          receivedAt: input.receivedAt,
          enteredAt: now,
          entryDelayHours: Math.round(hours(input.receivedAt, now) * 10) / 10,
        },
      });
      return { ...created, receivedAt: input.receivedAt, enteredAt: now };
    });
  }

  /** Consigne l'envoi d'un CIOMS I hors système (télécopie, courrier, courriel). */
  async recordCiomsSent(
    ctx: RequestContext,
    episodeId: UUID,
    caseId: UUID,
    input: { sentAt: IsoInstant; channel: 'fax' | 'mail' | 'email'; trackingRef?: string },
  ) {
    return write(this.p, ctx, 'm1.message.submit', undefined, async (tctx) => {
      await this.requireEpisode(episodeId);
      const c = await this.cases.requireCase(caseId);
      const now = nowIso(this.p.clock);
      if (Date.parse(input.sentAt) > Date.parse(now)) fail('VALIDATION', 'sent_at_in_future');
      const task = await this.p.tasks.create(tctx, {
        type: FALLBACK_RECONCILE_TASK_TYPE,
        entity: m1Ref('icsr_case', caseId),
        titleParams: { caseNumber: c.caseNumber, channel: input.channel },
        assigneeRole: 'pv_head',
        priority: 'high',
      });
      const entry: DegradedEntry = {
        id: newId(this.p.clock),
        episodeId,
        kind: 'cioms_sent',
        caseId,
        sentAt: input.sentAt,
        enteredAt: now,
        channel: input.channel,
        ...(input.trackingRef ? { trackingRef: input.trackingRef } : {}),
        taskId: task.id,
      };
      await this.store.saveEntry(tctx, entry);
      await audit(this.p, tctx, {
        action: 'submit',
        entity: m1Ref('icsr_case', caseId),
        reason: 'cioms_sent_outside_system',
        metadata: {
          episodeId,
          channel: input.channel,
          sentAt: input.sentAt,
          enteredAt: now,
          trackingRef: input.trackingRef ?? null,
          taskId: task.id,
        },
      });
      return entry;
    });
  }

  /** Clôture l'épisode et renvoie le rapport de reprise. */
  async close(ctx: RequestContext, episodeId: UUID): Promise<EpisodeReport> {
    return write(this.p, ctx, 'm1.case.approve', undefined, async (tctx) => {
      const ep = await this.requireEpisode(episodeId);
      if (ep.endedAt) fail('INVALID_STATE', 'degraded_episode_closed');
      const now = nowIso(this.p.clock);
      await this.store.saveEpisode(tctx, { ...ep, endedAt: now });
      const report = await this.report(episodeId);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m1Ref('icsr_degraded_episode', episodeId),
        reason: 'degraded_mode_closed',
        metadata: { ...report },
      });
      return report;
    });
  }

  /** État de l'épisode ouvert et de ses entrées (écran). */
  async state(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm1.intake.read');
    const open = await this.store.openEpisode();
    const episodes = await this.store.listEpisodes();
    const current = open ?? episodes[0];
    return {
      open: open ?? null,
      entries: current ? await this.store.listEntries(current.id) : [],
      report: current ? await this.report(current.id) : null,
      episodeId: current?.id ?? null,
    };
  }

  private async report(episodeId: UUID): Promise<EpisodeReport> {
    const entries = await this.store.listEntries(episodeId);
    const papers = entries.filter((e) => e.kind === 'paper_intake');
    let pending = 0;
    for (const e of papers) {
      if (e.kind === 'paper_intake') {
        const i = await this.intakes.require(e.intakeId);
        if (['received', 'incomplete', 'valid'].includes(i.status)) pending += 1;
      }
    }
    const delays = entries.map((e) =>
      e.kind === 'paper_intake' ? hours(e.receivedAt, e.enteredAt) : hours(e.sentAt, e.enteredAt),
    );
    return {
      episodeId,
      paperIntakes: papers.length,
      ciomsSent: entries.filter((e) => e.kind === 'cioms_sent').length,
      pendingValidation: pending,
      maxEntryDelayHours: Math.round(Math.max(0, ...delays) * 10) / 10,
    };
  }

  private async requireEpisode(id: UUID): Promise<DegradedEpisode> {
    return (
      (await this.store.getEpisode(id)) ?? fail('NOT_FOUND', 'degraded_episode_not_found', { id })
    );
  }
}
