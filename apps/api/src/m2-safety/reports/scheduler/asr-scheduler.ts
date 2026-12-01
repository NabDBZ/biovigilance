/**
 * Planificateur des RSA (lot M2-04 ; M2 §3.1 étapes 3 et 4, REQ-M2-001, 002, 009, 010, 012) :
 *
 * - **création anticipée** : à l'approbation d'un calendrier puis à chaque cycle, chaque période
 *   dont la DLP tombe dans l'année qui vient (ou est déjà passée) reçoit son `M2PeriodicReport`
 *   (`scheduled`, numéro `BIO-ASR-AAAA-NNNN`, conservation 25 ans) et son échéance
 *   `M2_HC_ASR_DLP` (forme `explicit` : fin de la DLP, 23:59:59 HE) ;
 * - **gel à la DLP** : passé la fin de la DLP, le rapport passe à `data_locked` (horodatage de gel),
 *   l'échéance de DLP est satisfaite et `M2_HC_ASR_FINALIZE_70D` est planifiée (jour 0 = DLP) ;
 * - **statut des DIN** (`core.presentation.din_status_changed`) : un DIN `dormant` reste assujetti
 *   (les rapports suivants restent planifiés) ; un DIN annulé ne crée plus de rapport dès que
 *   tous les DIN du calendrier sont annulés (l'annulation des rapports déjà planifiés reste une
 *   transition motivée du pv_head, M2-08, après l'expiration du dernier lot vendu).
 *
 * Délai de finalisation : la règle déclare 70 j (valeur la plus prudente) ; la variante de 90 j
 * pour une période de plus de 12 mois n'est pas appliquée (demande de contrat
 * `2026-11-28-m2-variantes-echeance`, valeur prudente).
 *
 * @packageDocumentation
 */
import type { JsonValue, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  addMonthsToDate,
  computePeriods,
  safetyReportDataLocked,
  safetyReportScheduled,
} from '@biovigil/contracts/m2';
import {
  audit,
  easternDate,
  easternYear,
  endOfEasternDay,
  fail,
  m2Ref,
  newId,
  nowIso,
  publish,
  write,
  type M2Platform,
} from '../../common/platform.js';
import type { ReportRecord, ScheduleRecord } from '../../store/model.js';
import type { M2Store } from '../../store/store.js';

/** Horizon de création anticipée (un an, §3.1 étape 3). */
export const M2_ASR_CREATE_AHEAD_MONTHS = 12;
/** Conservation des dossiers (RAD C.01.020, `M2_RETENTION_25Y`). */
export const M2_RETENTION_YEARS = 25;

const reportRef = (id: string) => m2Ref('m2_periodic_report', id);

/** Résultat d'un cycle du planificateur. */
export interface AsrTickReport {
  created: number;
  locked: number;
}

/** Statut DIN connu de M2 (dernier reçu par présentation). */
type DinStatus = string;

/** Planificateur des RSA. */
export class AsrScheduler {
  /** Dernier statut connu des DIN (alimenté par l'événement du socle). */
  private readonly dinStatus = new Map<string, DinStatus>();

  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
  ) {}

  /** Vrai si tous les DIN du calendrier sont annulés (aucun nouveau rapport). */
  private allCancelled(s: ScheduleRecord): boolean {
    return (
      s.presentationIds.length > 0 &&
      s.presentationIds.every((id) => this.dinStatus.get(id) === 'cancelled')
    );
  }

  /** Crée les rapports des périodes dont la DLP est dans l'horizon (idempotent). */
  async planReports(tctx: TxRequestContext, s: ScheduleRecord): Promise<ReportRecord[]> {
    if (!s.active || !s.approvedAt || this.allCancelled(s)) return [];
    const today = easternDate(this.p.clock.now());
    const horizon = addMonthsToDate(today, M2_ASR_CREATE_AHEAD_MONTHS);
    const existing = new Set(
      (await this.store.find('report', { scheduleId: s.id })).map((r) => r.periodStart),
    );
    const created: ReportRecord[] = [];
    for (const period of computePeriods(s.firstPeriodStart, s.anchorDate, s.periodMonths, 60)) {
      if (period.end > horizon) break;
      if (existing.has(period.start)) continue;
      created.push(await this.createReport(tctx, s, period.start, period.end));
    }
    return created;
  }

  private async createReport(
    tctx: TxRequestContext,
    s: ScheduleRecord,
    periodStart: string,
    periodEnd: string,
  ): Promise<ReportRecord> {
    const now = nowIso(this.p.clock);
    const rec: ReportRecord = {
      id: newId(this.p.clock),
      number: await this.store.nextNumber(tctx, 'ASR', easternYear(this.p.clock)),
      type: 'asr',
      scheduleId: s.id,
      substanceId: s.substanceId,
      presentationIds: [...s.presentationIds],
      format: s.defaultFormat,
      periodStart,
      periodEnd,
      dataLockedAt: null,
      status: 'scheduled',
      documentId: null,
      finalVersionId: null,
      noteToReviewerVersionId: null,
      rsiDocumentVersionId: null,
      licensorPbrerAttachmentId: null,
      foreignReviewAttachmentIds: [],
      sigChangeConclusion: 'pending',
      sigChangeRationale: null,
      language: 'fr',
      hcRequestId: null,
      submissionId: null,
      retentionUntil: addMonthsToDate(easternDate(now), M2_RETENTION_YEARS * 12),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedReason: null,
    };
    await this.store.insert(tctx, 'report', rec);
    await audit(this.p, tctx, {
      action: 'create',
      entity: reportRef(rec.id),
      after: { number: rec.number, periodStart, periodEnd, scheduleId: s.id } as JsonValue,
    });
    await this.p.deadlines.schedule(tctx, {
      rule: 'M2_HC_ASR_DLP',
      entity: reportRef(rec.id),
      day0: periodStart,
      dueAt: endOfEasternDay(periodEnd),
      owner: { role: 'pv_specialist' },
    });
    await publish(this.p, tctx, safetyReportScheduled, {
      reportId: rec.id as UUID,
      substanceId: rec.substanceId as UUID,
      periodStart,
      periodEnd,
      dlp: periodEnd,
    });
    return rec;
  }

  /** Gèle un rapport à la DLP (contrôle : la DLP est entièrement passée). */
  async lockReport(tctx: TxRequestContext, r: ReportRecord): Promise<ReportRecord> {
    if (r.status !== 'scheduled') {
      fail('INVALID_STATE', 'report_not_scheduled', { reportId: r.id, status: r.status });
    }
    const now = nowIso(this.p.clock);
    if (now <= endOfEasternDay(r.periodEnd)) {
      fail('INVALID_STATE', 'dlp_not_reached', { reportId: r.id, dlp: r.periodEnd });
    }
    const locked: ReportRecord = { ...r, status: 'data_locked', dataLockedAt: now, updatedAt: now };
    await this.store.update(tctx, 'report', locked);
    await audit(this.p, tctx, {
      action: 'status_change',
      entity: reportRef(r.id),
      before: { status: r.status },
      after: { status: locked.status, dataLockedAt: now },
      reason: 'dlp_reached',
    });
    for (const d of await this.p.deadlines.listForEntity(reportRef(r.id))) {
      if (d.rule === 'M2_HC_ASR_DLP' && d.status !== 'met') {
        await this.p.deadlines.markMet(tctx, d.id, {
          kind: 'entity_state',
          ref: `m2_periodic_report:${r.id}:data_locked`,
          // Le gel prend effet à la fin de la DLP (données reçues après exclues, §3.1 étape 4).
          metAt: endOfEasternDay(r.periodEnd),
        });
      }
    }
    await this.p.deadlines.schedule(tctx, {
      rule: 'M2_HC_ASR_FINALIZE_70D',
      entity: reportRef(r.id),
      day0: r.periodEnd,
      owner: { role: 'pv_specialist' },
    });
    await publish(this.p, tctx, safetyReportDataLocked, {
      reportId: r.id as UUID,
      substanceId: r.substanceId as UUID,
      periodStart: r.periodStart,
      periodEnd: r.periodEnd,
      lockedAt: now,
    });
    return locked;
  }

  /** `POST /reports/:id/lock` (pv_head) : gel manuel, mêmes contrôles que le travailleur. */
  async lock(ctx: RequestContext, reportId: UUID): Promise<ReportRecord> {
    return write(this.p, ctx, 'm2.report.lock', { entity: reportRef(reportId) }, async (tctx) => {
      const r = await this.store.get('report', reportId);
      if (!r || r.deletedAt) fail('NOT_FOUND', 'report_not_found', { reportId });
      return this.lockReport(tctx, r);
    });
  }

  /** Cycle du travailleur : création anticipée puis gel des rapports dont la DLP est passée. */
  async tick(ctx: RequestContext): Promise<AsrTickReport> {
    return this.p.transactions.run(ctx, async (tctx) => {
      let created = 0;
      for (const s of await this.store.find('schedule', { active: true })) {
        created += (await this.planReports(tctx, s)).length;
      }
      let locked = 0;
      const now = nowIso(this.p.clock);
      for (const r of await this.store.find('report', { status: 'scheduled' })) {
        if (now > endOfEasternDay(r.periodEnd)) {
          await this.lockReport(tctx, r);
          locked += 1;
        }
      }
      return { created, locked };
    });
  }

  /** Réaction au changement de statut d'un DIN (REQ-M2-010). */
  async onDinStatusChanged(
    tctx: TxRequestContext,
    input: { presentationId: UUID; from: string; to: string },
  ): Promise<{ affectedSchedules: number }> {
    this.dinStatus.set(input.presentationId, input.to);
    const schedules = (await this.store.find('schedule', { active: true })).filter((s) =>
      s.presentationIds.includes(input.presentationId),
    );
    for (const s of schedules) {
      await audit(this.p, tctx, {
        action: 'update',
        entity: m2Ref('m2_reporting_schedule', s.id),
        metadata: {
          presentationId: input.presentationId,
          dinStatusFrom: input.from,
          dinStatusTo: input.to,
          // Dormant : maintien ; annulé : aucun nouveau rapport si tous les DIN le sont.
          effect:
            input.to === 'cancelled' && this.allCancelled(s) ? 'no_new_reports' : 'maintained',
        },
        reason: 'din_status_changed',
      });
      if (input.to !== 'cancelled') await this.planReports(tctx, s);
    }
    return { affectedSchedules: schedules.length };
  }
}
