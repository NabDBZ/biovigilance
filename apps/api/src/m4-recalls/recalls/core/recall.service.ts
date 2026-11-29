/**
 * Rappels : domaine, états et échéances (lot M4-07 ; M4 §3.1 C, §3.2 « Rappel », §6).
 *
 * - Décision signée de l'ERS → rappel `decided`, jour 0 = `decisionAt` ; échéances
 *   `M4_RECALL_HC_INITIAL_24H`, `M4_RECALL_HC_STRATEGY_72H` (à la minute) et
 *   `M4_RECALL_COMMS_PRELAUNCH` (échéance = début prévu ; verrou du lancement) (REQ-M4-001 à -003).
 * - Rapports à Santé Canada (FRM-0356, stratégie, copie des communications, rapports
 *   préliminaires et final) : demande de soumission à M6 en mode paquet (INT-02) ; l'envoi
 *   consigné par M6 (`submission.transmission.sent`) fait avancer l'état et marque l'échéance
 *   `met` à l'instant prouvé (INT-03).
 * - Lancement **bloqué** tant que la copie des communications n'est pas transmise
 *   (`M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY`, REQ-M4-002), avec un verrou en base.
 * - Avis aux clients : échéance par classe depuis l'envoi du FRM-0356 initial (REQ-M4-007).
 * - Fin (type I : aucun non-répondant sans dérogation signée, REQ-M4-009), rapport final 30 j
 *   (REQ-M4-004), clôture AQ, annulation motivée ; rappel ordonné 24 h (REQ-M4-015) ; rappel
 *   simulé annuel (REQ-M4-013).
 *
 * @packageDocumentation
 */
import type {
  DeadlineView,
  EsignProof,
  JsonValue,
  RequestContext,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  m4MockRecallBodySchema,
  m4RecallCloseBodySchema,
  m4RecallEndBodySchema,
  m4RecallHcReportBodySchema,
  recallClassRules,
  supplyRecallClosed,
  supplyRecallDecided,
  supplyRecallEnded,
  supplyRecallHcReportPrepared,
  supplyRecallLaunched,
  type m4RecallSchema,
} from '@biovigil/contracts/m4';
import type { z } from 'zod';
import { meetDeadlines, openDeadlines, scheduleDeadline } from '../../common/deadlines.js';
import type { M4NumberAllocator } from '../../common/numbering.js';
import {
  audit,
  consumeSignature,
  iso,
  m4Fail,
  m4Ref,
  newId,
  nowIso,
  parseM4Input,
  publish,
  signatureChallenge,
  torontoDate,
  torontoYear,
  write,
  type M4Platform,
} from '../../common/platform.js';
import { m4Destination } from '../../common/submissions.js';
import type { HhaDecision } from '../../hha/hha.service.js';
import type {
  HhaRow,
  RecallCommunicationRow,
  RecallHcReportRow,
  RecallLotRow,
  RecallRow,
} from '../../store/model.js';
import { mustGet, type M4Store } from '../../store/store.js';
import { lotQuantities } from './quantities.js';

/** Vue d'un rappel (`m4RecallSchema`). */
export type RecallView = z.infer<typeof m4RecallSchema>;

const recallRef = (id: UUID) => m4Ref('recall', id);

/** Règle d'échéance portée par chaque type de rapport (M4 §6). */
export function ruleForReport(type: string, recallClass: 'I' | 'II' | 'III'): string | undefined {
  switch (type) {
    case 'initial_24h':
      return 'M4_RECALL_HC_INITIAL_24H';
    case 'strategy_72h':
      return 'M4_RECALL_HC_STRATEGY_72H';
    case 'comms_prelaunch':
      return 'M4_RECALL_COMMS_PRELAUNCH';
    case 'additional_comms':
      return 'M4_RECALL_HC_ADDITIONAL_COMMS';
    case 'preliminary_effectiveness':
      return recallClassRules(recallClass).preliminaryReport;
    case 'final_30d':
      return 'M4_RECALL_FINAL_REPORT_30D';
    case 'ordered_start':
      return 'M4_RECALL_ORDERED_START_24H';
    case 'ordered_end':
      return 'M4_RECALL_ORDERED_END_24H';
    default:
      return undefined;
  }
}

/** États depuis lesquels un rapport peut être préparé. */
const REPORT_FROM: Record<string, string[]> = {
  initial_24h: ['decided'],
  strategy_72h: ['decided', 'hc_notified'],
  comms_prelaunch: ['decided', 'hc_notified'],
  additional_info: ['decided', 'hc_notified', 'ready_to_launch', 'in_progress', 'ended'],
  additional_comms: ['in_progress', 'ended'],
  preliminary_effectiveness: ['in_progress'],
  final_30d: ['ended'],
  ordered_start: ['in_progress'],
  ordered_end: ['ended'],
};

/** Prochaine action d'un rappel selon son état (poste de commande E5). */
export function recallNextAction(status: string): string {
  return (
    {
      decided: 'send_frm0356_initial',
      hc_notified: 'send_strategy_and_comms_copy',
      ready_to_launch: 'launch',
      in_progress: 'track_consignees_and_end',
      ended: 'send_final_report',
      final_report_submitted: 'close',
      closed: 'none',
      cancelled: 'none',
    }[status] ?? 'none'
  );
}

/** Service du cœur des rappels. */
export class RecallService {
  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
    private readonly numbers: M4NumberAllocator,
  ) {}

  // ───────────────────────────── Lecture ─────────────────────────────

  async view(row: RecallRow, tctx?: TxRequestContext): Promise<RecallView> {
    const lots = await this.store.find('m4RecallLot', { recallId: row.id }, tctx);
    const reports = await this.store.find('m4RecallHcReport', { recallId: row.id }, tctx);
    return {
      id: row.id,
      number: row.number,
      hhaId: row.hhaId,
      recallClass: row.recallClass,
      hcAssignedClass: row.hcAssignedClass,
      levels: row.levels as RecallView['levels'],
      retailExclusionJustification: row.retailExclusionJustification,
      reason: row.reason,
      problemIdentifiedAt: row.problemIdentifiedAt,
      decisionAt: row.decisionAt,
      plannedStartAt: row.plannedStartAt,
      startedAt: row.startedAt,
      plannedEndAt: row.plannedEndAt,
      endedAt: row.endedAt,
      orderedByMinister: row.orderedByMinister,
      orderReceivedAt: row.orderReceivedAt,
      publicCommunication: row.publicCommunication,
      causesShortage: row.causesShortage,
      shortageId: row.shortageId,
      hcReference: row.hcReference,
      hcPhoneNotifiedAt: row.hcPhoneNotifiedAt,
      capaRef: row.capaRef,
      status: row.status as RecallView['status'],
      closedAt: row.closedAt,
      lots: lots.map((l) => ({
        lotId: l.lotId,
        qtyManufacturedOrImported: l.qtyManufacturedOrImported,
        qtyDistributedCa: l.qtyDistributedCa,
        qtyExported: l.qtyExported,
        qtyOnHandAtDecision: l.qtyOnHandAtDecision,
        distributionFrom: l.distributionFrom,
        distributionTo: l.distributionTo,
        qtyReturned: l.qtyReturned,
        qtyDestroyed: l.qtyDestroyed,
        qtyConsumedOrUnrecoverable: l.qtyConsumedOrUnrecoverable,
        qtyUnaccounted: l.qtyUnaccounted,
      })),
      hcReports: reports.map((r) => ({
        id: r.id,
        recallId: r.recallId,
        type: r.type as RecallView['hcReports'][number]['type'],
        deadlineId: r.deadlineId,
        documentVersionId: r.documentVersionId,
        submissionId: r.submissionId,
        sentAt: r.sentAt,
        hcRequestReceivedAt: r.hcRequestReceivedAt,
      })),
      deadlines: await this.p.deadlines.listForEntity(recallRef(row.id)),
    };
  }

  async get(ctx: RequestContext, id: UUID): Promise<RecallView> {
    await this.p.authz.assert(ctx, 'm4.recall.read');
    return this.view(await mustGet(this.store, 'm4Recall', id));
  }

  async list(ctx: RequestContext, filter: { status?: string } = {}): Promise<RecallView[]> {
    await this.p.authz.assert(ctx, 'm4.recall.read');
    const rows = await this.store.find('m4Recall', filter.status ? { status: filter.status } : {});
    return Promise.all(rows.map((r) => this.view(r)));
  }

  communications(id: UUID): Promise<RecallCommunicationRow[]> {
    return this.store.find('m4RecallCommunication', { recallId: id });
  }

  // ───────────────────────────── Décision ─────────────────────────────

  /**
   * Crée le rappel à la signature de l'ERS (dans la transaction de la décision) et programme les
   * échéances de 24 h, 72 h et de prélancement.
   */
  async createFromHha(tctx: TxRequestContext, hha: HhaRow, d: HhaDecision): Promise<UUID> {
    const r = d.recall;
    if (!r || !d.proposedClass || !hha.decidedAt) m4Fail('M4_MISSING_FIELD', { field: 'recall' });
    const decisionAt = hha.decidedAt;
    const id = newId(this.p.clock);
    const row: RecallRow = {
      id,
      number: await this.numbers.next(tctx, 'RAP', torontoYear(decisionAt)),
      hhaId: hha.id,
      recallClass: d.proposedClass,
      hcAssignedClass: null,
      levels: r.levels,
      retailExclusionJustification: r.retailExclusionJustification ?? null,
      reason: r.reason,
      problemIdentifiedAt: iso(r.problemIdentifiedAt),
      decisionAt,
      plannedStartAt: iso(r.plannedStartAt),
      startedAt: null,
      plannedEndAt: iso(r.plannedEndAt),
      endedAt: null,
      orderedByMinister: r.orderedByMinister,
      orderReceivedAt: r.orderReceivedAt ? iso(r.orderReceivedAt) : null,
      publicCommunication: d.proposedClass === 'I',
      causesShortage: r.causesShortage,
      shortageId: null,
      hcReference: null,
      hcPhoneNotifiedAt: null,
      type1WaiverDocVersionId: null,
      consigneesFrozenAt: null,
      consigneesSignatureId: null,
      capaRef: null,
      cancelReason: null,
      status: 'decided',
      closedAt: null,
      createdAt: nowIso(this.p.clock),
    };
    await this.store.insert(tctx, 'm4Recall', row);
    const presentations = new Set<UUID>();
    for (const lotId of r.lotIds as UUID[]) {
      const q = await lotQuantities(this.store, tctx, lotId, decisionAt);
      if (q.productPresentationId) presentations.add(q.productPresentationId);
      const lot: RecallLotRow = {
        id: newId(this.p.clock),
        recallId: id,
        lotId,
        qtyManufacturedOrImported: q.manufacturedOrImported,
        qtyDistributedCa: q.distributedCa,
        qtyExported: q.exported,
        qtyOnHandAtDecision: q.onHand,
        distributionFrom: q.firstShip ?? torontoDate(decisionAt),
        distributionTo: q.lastShip,
        qtyReturned: 0,
        qtyDestroyed: 0,
        qtyConsumedOrUnrecoverable: 0,
        qtyUnaccounted: q.distributedCa,
      };
      await this.store.insert(tctx, 'm4RecallLot', lot);
    }
    await audit(this.p, tctx, {
      action: 'create',
      entity: recallRef(id),
      after: {
        number: row.number,
        recallClass: row.recallClass,
        decisionAt,
        lotIds: r.lotIds,
        levels: r.levels,
      },
    });
    const ref = recallRef(id);
    await scheduleDeadline(this.p, tctx, 'M4_RECALL_HC_INITIAL_24H', ref, decisionAt);
    await scheduleDeadline(this.p, tctx, 'M4_RECALL_HC_STRATEGY_72H', ref, decisionAt);
    await scheduleDeadline(this.p, tctx, 'M4_RECALL_COMMS_PRELAUNCH', ref, decisionAt, {
      dueAt: row.plannedStartAt,
    });
    await publish(this.p, tctx, supplyRecallDecided, {
      recallId: id,
      number: row.number,
      recallClass: row.recallClass,
      decisionAt,
      lotIds: r.lotIds,
      productPresentationIds: presentations.size
        ? [...presentations]
        : [await this.fallbackPresentation(tctx, r.lotIds as UUID[])],
      causesShortage: row.causesShortage,
    });
    return id;
  }

  /** Présentation d'un lot inconnu des imports : refus (la charge utile exige un DIN). */
  private async fallbackPresentation(tctx: TxRequestContext, lotIds: UUID[]): Promise<UUID> {
    for (const lotId of lotIds) {
      const lot = await this.store.get('m4Lot', lotId, tctx);
      if (lot) return lot.productPresentationId;
    }
    return m4Fail('M4_NOT_FOUND', { table: 'm4Lot', ids: lotIds });
  }

  // ───────────────────────────── Communications ─────────────────────────────

  /** Enregistre une communication prévue (lettre FR/EN, formulaire de retour, avis RAMQ…). */
  async addCommunication(
    ctx: RequestContext,
    id: UUID,
    input: { audience: string; language: 'fr' | 'en'; documentVersionId: UUID },
  ): Promise<RecallCommunicationRow> {
    return write(this.p, ctx, 'm4.recall.communicate', { entity: recallRef(id) }, async (tctx) => {
      const r = await mustGet(this.store, 'm4Recall', id, tctx);
      if (['closed', 'cancelled'].includes(r.status)) {
        m4Fail('M4_INVALID_TRANSITION', { from: r.status, action: 'add_communication' });
      }
      const row: RecallCommunicationRow = {
        id: newId(this.p.clock),
        recallId: id,
        audience: input.audience,
        language: input.language,
        documentVersionId: input.documentVersionId,
        copySentToHcAt: null,
        sentAt: null,
      };
      await this.store.insert(tctx, 'm4RecallCommunication', row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: recallRef(id),
        after: { communication: row.id, audience: row.audience, language: row.language },
      });
      return row;
    });
  }

  /** Consigne l'avis téléphonique à Santé Canada (type I, QO-41). */
  async recordPhoneNotice(ctx: RequestContext, id: UUID, at: string): Promise<RecallView> {
    const row = await write(
      this.p,
      ctx,
      'm4.recall.communicate',
      { entity: recallRef(id) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4Recall', id, tctx);
        r.hcPhoneNotifiedAt = iso(at);
        await this.store.update(tctx, 'm4Recall', r);
        await audit(this.p, tctx, {
          action: 'update',
          entity: recallRef(id),
          after: { hcPhoneNotifiedAt: r.hcPhoneNotifiedAt },
          reason: 'avis téléphonique à Santé Canada (type I)',
        });
        return r;
      },
    );
    return this.view(row);
  }

  // ───────────────────────────── Rapports à Santé Canada ─────────────────────────────

  /**
   * `POST /recalls/{id}/hc-reports` : enregistre le rapport, demande la soumission à M6
   * (`HC_ROEB`, mode paquet, adresse prudente QO-41) et publie `supply.recall.hc_report_prepared`.
   */
  async createHcReport(
    ctx: RequestContext,
    id: UUID,
    raw: unknown,
  ): Promise<{ report: RecallHcReportRow; submissionId: UUID }> {
    const body = parseM4Input(m4RecallHcReportBodySchema, raw);
    await this.p.authz.assert(ctx, 'm4.recall.communicate', { entity: recallRef(id) });
    const recall = await mustGet(this.store, 'm4Recall', id);
    if (!REPORT_FROM[body.type]?.includes(recall.status)) {
      m4Fail('M4_INVALID_TRANSITION', { from: recall.status, action: `report:${body.type}` });
    }
    const existing = await this.store.find('m4RecallHcReport', { recallId: id, type: body.type });
    const comms = await this.communications(id);
    if (body.type === 'comms_prelaunch') {
      const letters = comms.filter((c) => c.audience === 'consignees');
      for (const lang of ['fr', 'en']) {
        if (!letters.some((c) => c.language === lang)) {
          m4Fail('M4_MISSING_FIELD', { field: `communications.consignees.${lang}` });
        }
      }
    }
    // Échéance portée par le rapport (planifiée ici pour une demande de Santé Canada).
    const rule = ruleForReport(body.type, recall.recallClass);
    let deadline: DeadlineView | undefined;
    const reportId = newId(this.p.clock);
    const seq = existing.length + 1;
    const sourceRef = `m4:recall:${id}:${body.type}:${seq}`;
    const destination = m4Destination('recall_hc_roeb');
    const pending = await write(this.p, ctx, null, undefined, async (tctx) => {
      if (rule && body.hcRequestReceivedAt) {
        deadline = await scheduleDeadline(
          this.p,
          tctx,
          rule,
          recallRef(id),
          body.hcRequestReceivedAt,
          body.hcDueAt ? { dueAt: body.hcDueAt } : {},
        );
      } else if (rule) {
        deadline = (await openDeadlines(this.p, recallRef(id), rule))[0];
      }
      const report: RecallHcReportRow = {
        id: reportId,
        recallId: id,
        type: body.type,
        deadlineId: deadline?.id ?? null,
        documentVersionId: body.documentVersionId as UUID,
        submissionId: null,
        sentAt: null,
        hcRequestReceivedAt: body.hcRequestReceivedAt ? iso(body.hcRequestReceivedAt) : null,
        createdAt: nowIso(this.p.clock),
      };
      await this.store.insert(tctx, 'm4RecallHcReport', report);
      return report;
    });
    // Soumission à M6 (hors de la transaction de M4 ; idempotente sur `sourceRef`).
    const docs = [pending.documentVersionId];
    if (body.type === 'comms_prelaunch') {
      for (const c of comms)
        if (!docs.includes(c.documentVersionId)) docs.push(c.documentVersionId);
    }
    const sub = await this.p.submissions.request({
      sourceModule: 'm4',
      sourceRef,
      sourceEntity: m4Ref('recall_hc_report', reportId),
      authority: destination.authority,
      ...(destination.channel ? { channelHint: destination.channel } : {}),
      documentVersionIds: docs,
      ...(pending.deadlineId ? { deadlineId: pending.deadlineId } : {}),
    });
    const report = await write(this.p, ctx, null, undefined, async (tctx) => {
      const rep = await mustGet(this.store, 'm4RecallHcReport', reportId, tctx);
      rep.submissionId = sub.submissionId;
      await this.store.update(tctx, 'm4RecallHcReport', rep);
      await audit(this.p, tctx, {
        action: 'submit',
        entity: m4Ref('recall_hc_report', reportId),
        after: {
          type: rep.type,
          submissionId: sub.submissionId,
          deliveryMode: sub.deliveryMode,
          authority: destination.authority,
          addresses: destination.addresses,
          documents: docs,
        },
        metadata: { realSend: await this.p.flags.bool('REAL_SEND_ENABLED') },
      });
      if (rep.deadlineId) {
        await publish(this.p, tctx, supplyRecallHcReportPrepared, {
          recallId: id,
          reportType: rep.type as 'initial_24h',
          documentVersionId: rep.documentVersionId,
          deadlineId: rep.deadlineId,
          submissionId: sub.submissionId,
        });
      }
      return rep;
    });
    return { report, submissionId: sub.submissionId };
  }

  /**
   * Envoi consigné par M6 (`submission.transmission.sent`) : horodate le rapport, marque son
   * échéance `met` à l'instant prouvé, fait avancer l'état et programme l'avis aux clients.
   * Rend `false` si la soumission n'est pas un rapport de rappel.
   */
  async onSubmissionSent(tctx: TxRequestContext, submissionId: UUID, sentAt: string) {
    const [rep] = await this.store.find('m4RecallHcReport', { submissionId }, tctx);
    if (!rep) return false;
    if (rep.sentAt) return true;
    rep.sentAt = iso(sentAt);
    await this.store.update(tctx, 'm4RecallHcReport', rep);
    const recall = await mustGet(this.store, 'm4Recall', rep.recallId, tctx);
    const ref = recallRef(recall.id);
    const rule = ruleForReport(rep.type, recall.recallClass);
    if (rule) {
      await meetDeadlines(this.p, tctx, ref, rule, {
        kind: rule === 'M4_RECALL_COMMS_PRELAUNCH' ? 'entity_state' : 'submission_ack',
        ref: `submission:${submissionId}`,
        metAt: rep.sentAt,
      });
    }
    const before = recall.status;
    if (rep.type === 'comms_prelaunch') {
      for (const c of await this.store.find(
        'm4RecallCommunication',
        { recallId: recall.id },
        tctx,
      )) {
        if (!c.copySentToHcAt) {
          c.copySentToHcAt = rep.sentAt;
          await this.store.update(tctx, 'm4RecallCommunication', c);
        }
      }
    }
    if (rep.type === 'initial_24h' && recall.status === 'decided') {
      recall.status = 'hc_notified';
      // Avis aux clients : 24 h (I), 2 ou 3 jours ouvrables comptés en jours civils (II, III).
      await scheduleDeadline(
        this.p,
        tctx,
        recallClassRules(recall.recallClass).customerNotice,
        ref,
        rep.sentAt,
      );
    }
    if (recall.status === 'hc_notified' && (await this.prelaunchComplete(tctx, recall.id))) {
      recall.status = 'ready_to_launch';
    }
    if (rep.type === 'final_30d' && recall.status === 'ended') {
      recall.status = 'final_report_submitted';
    }
    if (recall.status !== before) {
      await this.store.update(tctx, 'm4Recall', recall);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: ref,
        before: { status: before },
        after: { status: recall.status },
        metadata: { submissionId, reportType: rep.type },
      });
    }
    return true;
  }

  /** Stratégie (72 h) et copie des communications envoyées (§3.2 hc_notified → ready_to_launch). */
  private async prelaunchComplete(tctx: TxRequestContext, recallId: UUID): Promise<boolean> {
    const reports = await this.store.find('m4RecallHcReport', { recallId }, tctx);
    const sent = (type: string) => reports.some((r) => r.type === type && r.sentAt);
    return sent('strategy_72h') && sent('comms_prelaunch');
  }

  /** Copie des communications transmise à SC (REQ-M4-002). */
  async commsCopySent(recallId: UUID, tctx?: TxRequestContext): Promise<boolean> {
    const reports = await this.store.find(
      'm4RecallHcReport',
      { recallId, type: 'comms_prelaunch' },
      tctx,
    );
    return reports.some((r) => r.sentAt);
  }

  // ───────────────────────────── Lancement, fin, clôture ─────────────────────────────

  private snapshot(r: RecallRow, action: string, extra: Record<string, JsonValue> = {}): JsonValue {
    return {
      id: r.id,
      number: r.number,
      action,
      status: r.status,
      recallClass: r.recallClass,
      consigneesSignatureId: r.consigneesSignatureId,
      ...extra,
    };
  }

  /** Défi de signature d'une action (`launch`, `end`, `close`) sur l'instantané actuel. */
  async actionChallenge(
    ctx: RequestContext,
    id: UUID,
    action: 'launch' | 'end' | 'close',
    extra: Record<string, JsonValue> = {},
  ) {
    await this.p.authz.assert(ctx, 'm4.recall.manage', { entity: recallRef(id) });
    const r = await mustGet(this.store, 'm4Recall', id);
    return signatureChallenge(
      this.p,
      ctx,
      recallRef(id),
      this.snapshot(r, action, extra),
      'approved',
    );
  }

  /** Contrôles du lancement (ordre : verrou REQ-M4-002 d'abord). */
  async assertLaunchable(r: RecallRow, tctx?: TxRequestContext): Promise<void> {
    if (!(await this.commsCopySent(r.id, tctx))) {
      m4Fail('M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY', { recallId: r.id, status: r.status });
    }
    if (r.status !== 'ready_to_launch') {
      m4Fail('M4_INVALID_TRANSITION', { from: r.status, action: 'launch' });
    }
    if (!r.consigneesFrozenAt) m4Fail('M4_MISSING_FIELD', { field: 'consigneesFrozen' });
    if (
      r.recallClass === 'I' &&
      !r.hcPhoneNotifiedAt &&
      (await this.p.flags.bool('RECALL_TYPE1_PHONE_NOTICE'))
    ) {
      m4Fail('M4_MISSING_FIELD', { field: 'hcPhoneNotifiedAt' });
    }
  }

  /** `POST /recalls/{id}/launch` (signature `approved`). */
  async launch(ctx: RequestContext, id: UUID, raw: { esign: EsignProof }): Promise<RecallView> {
    const row = await write(
      this.p,
      ctx,
      'm4.recall.manage',
      { entity: recallRef(id) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4Recall', id, tctx);
        await this.assertLaunchable(r, tctx);
        await consumeSignature(this.p, tctx, raw.esign, 'approved', {
          entity: recallRef(id),
          snapshot: this.snapshot(r, 'launch'),
        });
        const at = nowIso(this.p.clock);
        Object.assign(r, { status: 'in_progress', startedAt: at });
        await this.store.update(tctx, 'm4Recall', r);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: recallRef(id),
          before: { status: 'ready_to_launch' },
          after: { status: 'in_progress', startedAt: at },
        });
        if (r.orderedByMinister) {
          await scheduleDeadline(this.p, tctx, 'M4_RECALL_ORDERED_START_24H', recallRef(id), at);
        }
        await publish(this.p, tctx, supplyRecallLaunched, { recallId: id, at });
        return r;
      },
    );
    return this.view(row);
  }

  /** Destinataires sans accusé (non-répondants). */
  async nonResponders(id: UUID, tctx?: TxRequestContext): Promise<number> {
    const consignees = await this.store.find('m4RecallConsignee', { recallId: id }, tctx);
    return consignees.filter((c) => !c.ackReceivedAt).length;
  }

  /**
   * `POST /recalls/{id}/end` : type I ⇒ aucun non-répondant, sinon dérogation signée
   * (`M4_TYPE1_NON_RESPONDERS`) ; programme le rapport final (30 j) et, pour un rappel ordonné,
   * l'avis de fin (24 h).
   */
  async end(ctx: RequestContext, id: UUID, raw: unknown): Promise<RecallView> {
    const body = parseM4Input(m4RecallEndBodySchema, raw);
    const row = await write(
      this.p,
      ctx,
      'm4.recall.manage',
      { entity: recallRef(id) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4Recall', id, tctx);
        if (r.status !== 'in_progress') {
          m4Fail('M4_INVALID_TRANSITION', { from: r.status, action: 'end' });
        }
        const nonResponders = await this.nonResponders(id, tctx);
        if (r.recallClass === 'I' && nonResponders > 0 && !body.type1WaiverDocVersionId) {
          m4Fail('M4_TYPE1_NON_RESPONDERS', { nonResponders });
        }
        const endedAt = iso(body.endedAt);
        await consumeSignature(this.p, tctx, body.esign, 'approved', {
          entity: recallRef(id),
          snapshot: this.snapshot(r, 'end', {
            endedAt,
            type1WaiverDocVersionId: body.type1WaiverDocVersionId ?? null,
          }),
        });
        Object.assign(r, {
          status: 'ended',
          endedAt,
          type1WaiverDocVersionId: body.type1WaiverDocVersionId ?? null,
        });
        await this.store.update(tctx, 'm4Recall', r);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: recallRef(id),
          before: { status: 'in_progress' },
          after: { status: 'ended', endedAt, nonResponders },
        });
        await scheduleDeadline(this.p, tctx, 'M4_RECALL_FINAL_REPORT_30D', recallRef(id), endedAt);
        if (r.orderedByMinister) {
          await scheduleDeadline(this.p, tctx, 'M4_RECALL_ORDERED_END_24H', recallRef(id), endedAt);
        }
        await publish(this.p, tctx, supplyRecallEnded, { recallId: id, at: endedAt });
        return r;
      },
    );
    return this.view(row);
  }

  /** `POST /recalls/{id}/close` : clôture AQ (CAPA liée, signature `approved`). */
  async close(ctx: RequestContext, id: UUID, raw: unknown): Promise<RecallView> {
    const body = parseM4Input(m4RecallCloseBodySchema, raw);
    const row = await write(
      this.p,
      ctx,
      'm4.recall.manage',
      { entity: recallRef(id) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4Recall', id, tctx);
        if (r.status !== 'final_report_submitted') {
          m4Fail('M4_INVALID_TRANSITION', { from: r.status, action: 'close' });
        }
        await consumeSignature(this.p, tctx, body.esign, 'approved', {
          entity: recallRef(id),
          snapshot: this.snapshot(r, 'close', { capaRef: body.capaRef }),
        });
        const at = nowIso(this.p.clock);
        Object.assign(r, { status: 'closed', closedAt: at, capaRef: body.capaRef });
        await this.store.update(tctx, 'm4Recall', r);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: recallRef(id),
          after: { status: 'closed', capaRef: body.capaRef },
        });
        await publish(this.p, tctx, supplyRecallClosed, { recallId: id, at });
        return r;
      },
    );
    return this.view(row);
  }

  /** Annulation justifiée (avis complémentaire FRM-0356 préparé pour SC). */
  async cancel(ctx: RequestContext, id: UUID, reason: string): Promise<RecallView> {
    if (!reason?.trim()) m4Fail('M4_MISSING_FIELD', { field: 'reason' });
    const row = await write(
      this.p,
      ctx,
      'm4.recall.manage',
      { entity: recallRef(id) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4Recall', id, tctx);
        if (!['decided', 'hc_notified'].includes(r.status)) {
          m4Fail('M4_INVALID_TRANSITION', { from: r.status, action: 'cancel' });
        }
        const info = await this.store.find(
          'm4RecallHcReport',
          { recallId: id, type: 'additional_info' },
          tctx,
        );
        if (info.length === 0) m4Fail('M4_MISSING_FIELD', { field: 'additional_info_report' });
        const from = r.status;
        Object.assign(r, { status: 'cancelled', cancelReason: reason });
        await this.store.update(tctx, 'm4Recall', r);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: recallRef(id),
          before: { status: from },
          after: { status: 'cancelled' },
          reason,
        });
        return r;
      },
    );
    return this.view(row);
  }

  // ───────────────────────────── Rappel simulé (REQ-M4-013) ─────────────────────────────

  /** `POST /mock-recalls` : consigne le rappel simulé et programme le suivant (12 mois). */
  async mockRecall(ctx: RequestContext, raw: unknown) {
    const body = parseM4Input(m4MockRecallBodySchema, raw);
    return write(this.p, ctx, 'm4.recall.manage', undefined, async (tctx) => {
      for (const prev of await this.store.find('m4MockRecall', {}, tctx)) {
        await meetDeadlines(this.p, tctx, m4Ref('mock_recall', prev.id), 'M4_RECALL_MOCK_ANNUAL', {
          kind: 'entity_state',
          ref: `mock_recall:${body.lotId}`,
          metAt: body.performedAt,
        });
      }
      const row = {
        id: newId(this.p.clock),
        performedAt: iso(body.performedAt),
        lotId: body.lotId as UUID,
        hoursToFullTraceability: body.hoursToFullTraceability.toFixed(2),
        findings: body.findings,
        documentVersionId: body.documentVersionId as UUID,
      };
      await this.store.insert(tctx, 'm4MockRecall', row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m4Ref('mock_recall', row.id),
        after: { lotId: row.lotId, hours: row.hoursToFullTraceability },
      });
      await scheduleDeadline(
        this.p,
        tctx,
        'M4_RECALL_MOCK_ANNUAL',
        m4Ref('mock_recall', row.id),
        row.performedAt,
      );
      return row;
    });
  }
}
