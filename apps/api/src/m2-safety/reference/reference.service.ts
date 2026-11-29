/**
 * Référentiel et calendriers de M2 (lot M2-03 ; M2 §3.1 étapes 1 et 2, REQ-M2-001, 002, 010) :
 * date de naissance internationale (IBD) et sa preuve, calendriers de RSA, aperçu des périodes
 * (`computePeriods`, `findPeriodGaps`) et approbation signée (`approved`, pv_head).
 *
 * Contrôle « aucun écart » **bloquant** : un nouveau calendrier d'une substance doit commencer le
 * lendemain de la dernière période du calendrier actif précédent (`GAP_DETECTED`) ; ses propres
 * périodes sont contiguës et la période initiale ne dépasse jamais `periodMonths` mois.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type EsignProof,
  type JsonValue,
  type RequestContext,
  type SignatureChallenge,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  computePeriods,
  dueCalendarDays,
  findPeriodGaps,
  m2PeriodsQuerySchema,
  m2ReferenceDateBodySchema,
  m2ScheduleCreateBodySchema,
  m2ScheduleListQuerySchema,
  type M2Period,
  type M2PeriodGap,
} from '@biovigil/contracts/m2';
import {
  audit,
  fail,
  m2Ref,
  must,
  newId,
  nowIso,
  paginate,
  parseInput,
  signedTargetHash,
  write,
  type M2Platform,
} from '../common/platform.js';
import type { ReferenceDateRecord, ScheduleRecord } from '../store/model.js';
import type { M2Store } from '../store/store.js';

/** Crochet appelé après l'approbation d'un calendrier (planificateur des RSA, M2-04). */
export type ScheduleApprovedHook = (
  tctx: TxRequestContext,
  schedule: ScheduleRecord,
) => Promise<void>;

const scheduleRef = (id: string) => m2Ref('m2_reporting_schedule', id);

/** Vue d'une date de référence (contrat `m2ReferenceDateSchema`). */
export function referenceDateView(r: ReferenceDateRecord) {
  return {
    id: r.id,
    substanceId: r.substanceId,
    ibd: r.ibd,
    ibdSource: r.ibdSource,
    eurdDlpFrequencyMonths: r.eurdDlpFrequencyMonths,
    evidenceAttachmentId: r.evidenceAttachmentId,
    canadianAuthorizationDate: r.canadianAuthorizationDate,
    notes: r.notes,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/** Vue d'un calendrier (contrat `m2ScheduleSchema`). */
export function scheduleView(s: ScheduleRecord) {
  return {
    id: s.id,
    substanceId: s.substanceId,
    productIds: s.productIds,
    presentationIds: s.presentationIds,
    anchor: s.anchor,
    anchorDate: s.anchorDate,
    periodMonths: s.periodMonths,
    firstPeriodStart: s.firstPeriodStart,
    defaultFormat: s.defaultFormat,
    contractedPartnerId: s.contractedPartnerId,
    justification: s.justification,
    approvedDocumentVersionId: s.approvedDocumentVersionId,
    approvedAt: s.approvedAt,
    approvedSignatureId: s.approvedSignatureId,
    active: s.active,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

/** Instantané signé d'un calendrier (calculé côté serveur). */
function scheduleSnapshot(s: ScheduleRecord, periods: M2Period[]): JsonValue {
  return {
    substanceId: s.substanceId,
    presentationIds: [...s.presentationIds].sort(),
    anchor: s.anchor,
    anchorDate: s.anchorDate,
    periodMonths: s.periodMonths,
    firstPeriodStart: s.firstPeriodStart,
    defaultFormat: s.defaultFormat,
    justification: s.justification,
    periods: periods.map((p) => ({ index: p.index, start: p.start, end: p.end })),
  };
}

/** Service du référentiel et des calendriers. */
export class ReferenceService {
  private readonly approvedHooks: ScheduleApprovedHook[] = [];

  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
  ) {}

  /** Branche le planificateur (M2-04) sur l'approbation. */
  onApproved(hook: ScheduleApprovedHook): void {
    this.approvedHooks.push(hook);
  }

  async getReferenceDate(ctx: RequestContext, substanceId: UUID) {
    await this.p.authz.assert(ctx, 'm2.reference.read');
    const [r] = await this.store.find('referenceDate', { substanceId });
    if (!r) fail('NOT_FOUND', 'reference_date_not_found', { substanceId });
    return referenceDateView(r);
  }

  /** Enregistre l'IBD et sa preuve (création ou modification motivée, auditée). */
  async putReferenceDate(ctx: RequestContext, substanceId: UUID, body: unknown) {
    const input = parseInput(m2ReferenceDateBodySchema, body);
    return write(this.p, ctx, 'm2.reference.manage', undefined, async (tctx) => {
      const [prev] = await this.store.find('referenceDate', { substanceId });
      const now = nowIso(this.p.clock);
      const rec: ReferenceDateRecord = {
        id: prev?.id ?? newId(this.p.clock),
        substanceId,
        ibd: input.ibd,
        ibdSource: input.ibdSource,
        eurdDlpFrequencyMonths: input.eurdDlpFrequencyMonths ?? null,
        evidenceAttachmentId: input.evidenceAttachmentId,
        canadianAuthorizationDate: input.canadianAuthorizationDate ?? null,
        notes: input.notes ?? null,
        createdAt: prev?.createdAt ?? now,
        updatedAt: now,
        deletedAt: null,
        deletedReason: null,
      };
      if (prev) await this.store.update(tctx, 'referenceDate', rec);
      else await this.store.insert(tctx, 'referenceDate', rec);
      await audit(this.p, tctx, {
        action: prev ? 'update' : 'create',
        entity: m2Ref('m2_reference_date', rec.id),
        before: prev ? (referenceDateView(prev) as JsonValue) : null,
        after: referenceDateView(rec) as JsonValue,
        ...(prev ? { reason: 'reference_date_updated' } : {}),
      });
      return referenceDateView(rec);
    });
  }

  async listSchedules(ctx: RequestContext, query: unknown) {
    const q = parseInput(m2ScheduleListQuerySchema, query);
    await this.p.authz.assert(ctx, 'm2.reference.read');
    const all = await this.store.find(
      'schedule',
      q.substanceId ? { substanceId: q.substanceId } : {},
    );
    return paginate(all.map(scheduleView), q);
  }

  async getSchedule(ctx: RequestContext, id: UUID): Promise<ScheduleRecord> {
    await this.p.authz.assert(ctx, 'm2.reference.read');
    return this.requireSchedule(id);
  }

  private async requireSchedule(id: string): Promise<ScheduleRecord> {
    const s = await this.store.get('schedule', id);
    if (!s || s.deletedAt) fail('NOT_FOUND', 'schedule_not_found', { id });
    return s;
  }

  /** Fin de la dernière période couverte d'un calendrier (rapports créés, sinon 1re période). */
  private async lastCoveredEnd(s: ScheduleRecord): Promise<string> {
    const reports = (await this.store.find('report', { scheduleId: s.id })).filter(
      (r) => r.status !== 'cancelled',
    );
    const last = reports
      .map((r) => r.periodEnd)
      .sort()
      .at(-1);
    if (last) return last;
    return must(computePeriods(s.firstPeriodStart, s.anchorDate, s.periodMonths, 1)[0], 'period')
      .end;
  }

  /**
   * Crée un calendrier. Refus `GAP_DETECTED` (422 VALIDATION) si la 1re période ne suit pas
   * immédiatement la dernière période du calendrier actif de la même substance ; ce dernier est
   * alors désactivé (remplacé).
   */
  async createSchedule(ctx: RequestContext, body: unknown) {
    const input = parseInput(m2ScheduleCreateBodySchema, body);
    return write(this.p, ctx, 'm2.reference.manage', undefined, async (tctx) => {
      const previous = (await this.store.find('schedule', { substanceId: input.substanceId })).find(
        (s) => s.active,
      );
      const periods = computePeriods(
        input.firstPeriodStart,
        input.anchorDate,
        input.periodMonths,
        2,
      );
      if (previous) {
        const end = await this.lastCoveredEnd(previous);
        const gaps = findPeriodGaps([
          { start: previous.firstPeriodStart, end },
          must(periods[0], 'period'),
        ]);
        if (gaps.length) {
          throw new BiovigilError('VALIDATION', 'm2.errors.gap_detected', {
            reason: 'GAP_DETECTED',
            expectedStart: dueCalendarDays(end, 1),
            actualStart: input.firstPeriodStart,
          });
        }
      }
      const now = nowIso(this.p.clock);
      const rec: ScheduleRecord = {
        id: newId(this.p.clock),
        substanceId: input.substanceId,
        productIds: [],
        presentationIds: input.presentationIds,
        anchor: input.anchor,
        anchorDate: input.anchorDate,
        periodMonths: input.periodMonths,
        firstPeriodStart: input.firstPeriodStart,
        defaultFormat: input.defaultFormat,
        contractedPartnerId: input.contractedPartnerId ?? null,
        justification: input.justification ?? null,
        approvedDocumentVersionId: null,
        approvedAt: null,
        approvedSignatureId: null,
        active: true,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deletedReason: null,
      };
      await this.store.insert(tctx, 'schedule', rec);
      await audit(this.p, tctx, {
        action: 'create',
        entity: scheduleRef(rec.id),
        after: scheduleView(rec) as JsonValue,
      });
      if (previous) {
        const closed = { ...previous, active: false, updatedAt: now };
        await this.store.update(tctx, 'schedule', closed);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: scheduleRef(previous.id),
          before: { active: true },
          after: { active: false },
          reason: `superseded_by:${rec.id}`,
        });
      }
      return scheduleView(rec);
    });
  }

  /** Aperçu des périodes et contrôle d'écart (rapports existants + périodes calculées). */
  async periods(
    ctx: RequestContext,
    id: UUID,
    query: unknown,
  ): Promise<{ periods: M2Period[]; gaps: M2PeriodGap[] }> {
    const q = parseInput(m2PeriodsQuerySchema, query);
    const s = await this.getSchedule(ctx, id);
    const periods = computePeriods(s.firstPeriodStart, s.anchorDate, s.periodMonths, q.count);
    const reports = (await this.store.find('report', { scheduleId: s.id }))
      .filter((r) => r.status !== 'cancelled')
      .sort((a, b) => (a.periodStart < b.periodStart ? -1 : 1));
    const gaps = findPeriodGaps(
      reports.length ? reports.map((r) => ({ start: r.periodStart, end: r.periodEnd })) : periods,
    );
    return { periods, gaps };
  }

  /** Défi de signature `approved` (instantané du calendrier et de ses 10 périodes). */
  async approvalChallenge(ctx: RequestContext, id: UUID): Promise<SignatureChallenge> {
    await this.p.authz.assert(ctx, 'm2.schedule.approve', { entity: scheduleRef(id) });
    const s = await this.requireSchedule(id);
    if (s.approvedAt) fail('INVALID_STATE', 'schedule_already_approved', { id });
    return this.p.esign.createChallenge(ctx, {
      target: { kind: 'entity_snapshot', entity: scheduleRef(id), snapshot: this.snapshot(s) },
      meaning: 'approved',
    });
  }

  private snapshot(s: ScheduleRecord): JsonValue {
    return scheduleSnapshot(s, computePeriods(s.firstPeriodStart, s.anchorDate, s.periodMonths));
  }

  /** Approbation signée par le pv_head ; déclenche la création des rapports (M2-04). */
  async approve(ctx: RequestContext, id: UUID, esign: EsignProof) {
    const entity = scheduleRef(id);
    return write(this.p, ctx, 'm2.schedule.approve', { entity }, async (tctx) => {
      const s = await this.requireSchedule(id);
      if (s.approvedAt) fail('INVALID_STATE', 'schedule_already_approved', { id });
      if (!s.active) fail('INVALID_STATE', 'schedule_inactive', { id });
      const sig = await this.p.esign.sign(tctx, esign);
      if (
        sig.meaning !== 'approved' ||
        sig.signedHash !== signedTargetHash(entity, this.snapshot(s))
      ) {
        throw new BiovigilError('HASH_MISMATCH', 'm2.errors.schedule_changed', { id });
      }
      const now = nowIso(this.p.clock);
      const approved: ScheduleRecord = {
        ...s,
        approvedAt: now,
        approvedSignatureId: sig.id,
        updatedAt: now,
      };
      await this.store.update(tctx, 'schedule', approved);
      await audit(this.p, tctx, {
        action: 'sign',
        entity,
        after: { approvedAt: now, signatureId: sig.id },
        metadata: { meaning: 'approved' },
      });
      for (const hook of this.approvedHooks) await hook(tctx, approved);
      return scheduleView(approved);
    });
  }
}
