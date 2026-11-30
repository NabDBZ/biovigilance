/**
 * Incidents de substances désignées (lot M4-14 ; M4 §3.1 E, §3.2 « Incident RSD » ; RSD art. 67
 * à 69, CS-GD-016 ; REQ-M4-040 à REQ-M4-049).
 *
 * - Jour 0 = `knowledgeAt`, à la minute, jamais postérieur à la création
 *   (`M4_KNOWLEDGE_AFTER_CREATION`) ; découverte antérieure par le mandataire = jour 0
 *   (`m4.rsd.day0_from_agent_discovery`, QO-34). Saisie antérieure de plus d'une heure : motif.
 * - Échéances programmées **dès la création** ; tant que la nature n'est pas établie, police 24 h et
 *   ministre 72 h courent (`m4.rsd.treat_undetermined_as_theft`).
 * - Qualification : vol, perte inexpliquée ou explicable (sous le seuil documenté et approuvé,
 *   sinon `M4_EXPLAINED_LOSS_OVER_THRESHOLD` ; sans seuil : seuil 0, QO-64), écart d'inventaire,
 *   perte en transit, perte de licence ou de permis, transaction douteuse ; `not_applicable`
 *   justifié et signé (INT-05 : aucun stock de Biomed ni de son mandataire).
 * - Rapport à la police (n° de dossier, service, heure) ; rapport au ministre : portail SSCP
 *   (référence consignée par la personne officielle) ou PDF par courriel via M6 (mode paquet,
 *   destination prudente QO-32) ; aucune PII de patient.
 * - INT-05 : alerte de M1 (`icsr.case.special_situation_flagged`, détournement ou contrefaçon d'une
 *   substance désignée) → incident `detected` immédiat, `knowledgeAt = intakeReceivedAt`.
 *
 * Dérogation des échéances (`waived`) : par l'API de M0 (`POST /core/deadlines/{id}/waive`, motif
 * + signature `approved` du `qp_rsd`) ; M4 liste les échéances à déroger.
 *
 * @packageDocumentation
 */
import type {
  DeadlineView,
  JsonValue,
  RequestContext,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  m4LossThresholdBodySchema,
  m4PoliceReportBodySchema,
  m4RsdHcReportBodySchema,
  m4RsdIncidentAmendBodySchema,
  m4RsdIncidentCreateBodySchema,
  m4RsdIncidentQualifyBodySchema,
  rsdIncidentRules,
  supplyRsdIncidentClosed,
  supplyRsdIncidentDetected,
  supplyRsdIncidentPoliceReported,
  supplyRsdIncidentQualified,
  supplyRsdIncidentReported,
  type m4RsdIncidentSchema,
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
import type {
  ExplainedLossThresholdRow,
  RsdIncidentLineRow,
  RsdIncidentRow,
} from '../../store/model.js';
import { mustGet, type M4Store } from '../../store/store.js';

/** Vue d'un incident (`m4RsdIncidentSchema`). */
export type RsdIncidentView = z.infer<typeof m4RsdIncidentSchema>;
/** Entrée de qualification (contrat + quantité de l'opération, demande de contrat). */
export type QualifyInput = z.infer<typeof m4RsdIncidentQualifyBodySchema> & {
  /** Quantité de l'opération (réception, préparation…) qui sert de base au pourcentage. */
  operationQtyUnits?: number;
};

/** Situations de M1 qui ouvrent un incident RSD (INT-05). */
export const INT05_SITUATIONS = ['diversion', 'counterfeit', 'theft', 'loss'] as const;

/** Délai au-delà duquel une saisie antérieure exige un motif (§12). */
const BACKDATE_TOLERANCE_MS = 3600 * 1000;

const ref = (id: UUID) => m4Ref('rsd_incident', id);

/** États depuis lesquels chaque action est permise (§3.2). */
const FROM: Record<string, string[]> = {
  qualify: ['detected'],
  not_applicable: ['detected', 'qualified'],
  police: ['detected', 'qualified'],
  hc: ['qualified', 'police_reported'],
  record: ['qualified'],
  investigate: ['hc_reported', 'recorded', 'amendment_submitted'],
  amend: ['hc_reported', 'investigated'],
  close: ['investigated'],
};

/** Prochaine action d'un incident (liste E10). */
export function incidentNextAction(row: Pick<RsdIncidentRow, 'status' | 'type'>): string {
  switch (row.status) {
    case 'detected':
      return row.type === 'undetermined' ? 'qualify_or_report_police' : 'qualify';
    case 'qualified':
      if (row.type === 'theft') return 'report_police';
      return row.type === 'explained_loss' ? 'record_explained_loss' : 'report_minister';
    case 'police_reported':
      return 'report_minister';
    case 'hc_reported':
    case 'recorded':
    case 'amendment_submitted':
      return 'investigate';
    case 'investigated':
      return 'close';
    case 'not_applicable':
      return 'waive_deadlines';
    default:
      return 'none';
  }
}

/** Service des incidents RSD. */
export class RsdIncidentService {
  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
    private readonly numbers: M4NumberAllocator,
  ) {}

  // ───────────────────────────── Lecture ─────────────────────────────

  async view(row: RsdIncidentRow, tctx?: TxRequestContext): Promise<RsdIncidentView> {
    const lines = await this.store.find('m4RsdIncidentLine', { incidentId: row.id }, tctx);
    return {
      id: row.id,
      number: row.number,
      facilityLicenceId: row.facilityLicenceId,
      type: row.type as RsdIncidentView['type'],
      knowledgeAt: row.knowledgeAt,
      agentDiscoveredAt: row.agentDiscoveredAt,
      agentPartnerId: row.agentPartnerId,
      inTransit: row.inTransit,
      description: row.description,
      explanation: row.explanation,
      thresholdId: row.thresholdId,
      policeService: row.policeService,
      policeFileNumber: row.policeFileNumber,
      policeReportedAt: row.policeReportedAt,
      hcChannel: row.hcChannel as RsdIncidentView['hcChannel'],
      hcReportedAt: row.hcReportedAt,
      hcReference: row.hcReference,
      submissionId: row.submissionId,
      rootCause: row.rootCause,
      capaRef: row.capaRef,
      complaintId: row.complaintId,
      status: row.status as RsdIncidentView['status'],
      closedAt: row.closedAt,
      lines: lines.map((l) => ({
        substanceId: l.substanceId,
        ...(l.lotId ? { lotId: l.lotId } : {}),
        qtyUnits: l.qtyUnits,
        qtyBase: l.qtyBase,
      })),
      deadlines: await this.p.deadlines.listForEntity(ref(row.id)),
    };
  }

  async get(ctx: RequestContext, id: UUID): Promise<RsdIncidentView> {
    await this.p.authz.assert(ctx, 'm4.rsd_incident.read');
    return this.view(await mustGet(this.store, 'm4RsdIncident', id));
  }

  async list(ctx: RequestContext, filter: { status?: string } = {}): Promise<RsdIncidentView[]> {
    await this.p.authz.assert(ctx, 'm4.rsd_incident.read');
    const rows = await this.store.find(
      'm4RsdIncident',
      filter.status ? { status: filter.status } : {},
    );
    return Promise.all(rows.map((r) => this.view(r)));
  }

  /** Échéances ouvertes à déroger (incident `not_applicable` ou perte explicable). */
  async deadlinesToWaive(id: UUID): Promise<DeadlineView[]> {
    const row = await mustGet(this.store, 'm4RsdIncident', id);
    if (row.status !== 'not_applicable' && row.type !== 'explained_loss') return [];
    return openDeadlines(this.p, ref(id));
  }

  // ───────────────────────────── Création ─────────────────────────────

  /** Programme les échéances d'un type depuis le jour 0 de l'incident. */
  private async scheduleFor(tctx: TxRequestContext, row: RsdIncidentRow, type: string) {
    let rules = rsdIncidentRules(type);
    if (type === 'undetermined' && !(await this.p.flags.bool('RSD_TREAT_UNDETERMINED_AS_THEFT'))) {
      rules = ['M4_RSD_LOSS_MINISTER_72H'];
    }
    for (const rule of rules) {
      await scheduleDeadline(this.p, tctx, rule, ref(row.id), row.day0At, { ownerRole: 'qp_rsd' });
    }
  }

  /** Crée l'incident dans une transaction ouverte (saisie ou alerte de M1). */
  async createInTx(
    tctx: TxRequestContext,
    body: z.infer<typeof m4RsdIncidentCreateBodySchema>,
    link: { m1CaseId?: UUID; m1IntakeId?: UUID } = {},
  ): Promise<RsdIncidentRow> {
    const now = this.p.clock.now();
    const knowledgeAt = iso(body.knowledgeAt);
    if (Date.parse(knowledgeAt) > now.getTime()) {
      m4Fail('M4_KNOWLEDGE_AFTER_CREATION', { field: 'knowledgeAt' });
    }
    if (body.agentDiscoveredAt && Date.parse(body.agentDiscoveredAt) > now.getTime()) {
      m4Fail('M4_KNOWLEDGE_AFTER_CREATION', { field: 'agentDiscoveredAt' });
    }
    const fromM1 = Boolean(link.m1IntakeId);
    if (
      !fromM1 &&
      now.getTime() - Date.parse(knowledgeAt) > BACKDATE_TOLERANCE_MS &&
      !body.backdatedReason
    ) {
      m4Fail('M4_BACKDATED_REASON_REQUIRED', { field: 'knowledgeAt' });
    }
    const agentFirst =
      body.agentDiscoveredAt &&
      Date.parse(body.agentDiscoveredAt) < Date.parse(knowledgeAt) &&
      (await this.p.flags.bool('RSD_DAY0_FROM_AGENT_DISCOVERY'));
    const id = newId(this.p.clock);
    const row: RsdIncidentRow = {
      id,
      number: await this.numbers.next(tctx, 'RSDINC', torontoYear(knowledgeAt)),
      facilityLicenceId: body.facilityLicenceId as UUID,
      type: body.type,
      knowledgeAt,
      agentDiscoveredAt: body.agentDiscoveredAt ? iso(body.agentDiscoveredAt) : null,
      day0At: agentFirst && body.agentDiscoveredAt ? iso(body.agentDiscoveredAt) : knowledgeAt,
      agentPartnerId: (body.agentPartnerId as UUID | undefined) ?? null,
      inTransit: body.inTransit ?? false,
      carrierName: body.carrierName ?? null,
      trackingNumber: body.trackingNumber ?? null,
      counterpartyCustomerId: null,
      description: body.description,
      explanation: null,
      thresholdId: null,
      policeService: null,
      policeFileNumber: null,
      policeReportedAt: null,
      hcChannel: null,
      hcReportedAt: null,
      hcReference: null,
      hcDocumentVersionId: null,
      submissionId: null,
      rootCause: null,
      capaRef: null,
      complaintId: (body.complaintId as UUID | undefined) ?? null,
      m1CaseId: link.m1CaseId ?? null,
      m1IntakeId: link.m1IntakeId ?? null,
      notApplicableReason: null,
      decisionSignatureId: null,
      backdatedReason: body.backdatedReason ?? null,
      status: 'detected',
      closedAt: null,
      createdAt: now.toISOString(),
    };
    await this.store.insert(tctx, 'm4RsdIncident', row);
    for (const l of body.lines) {
      const line: RsdIncidentLineRow = {
        id: newId(this.p.clock),
        incidentId: id,
        substanceId: l.substanceId as UUID,
        lotId: (l.lotId as UUID | undefined) ?? null,
        qtyUnits: l.qtyUnits,
        qtyBase: l.qtyBase ?? '0',
      };
      await this.store.insert(tctx, 'm4RsdIncidentLine', line);
    }
    await audit(this.p, tctx, {
      action: 'create',
      entity: ref(id),
      after: {
        number: row.number,
        type: row.type,
        knowledgeAt,
        day0At: row.day0At,
        facilityLicenceId: row.facilityLicenceId,
        ...(link.m1IntakeId ? { m1IntakeId: link.m1IntakeId } : {}),
      },
      ...(row.backdatedReason ? { reason: row.backdatedReason } : {}),
      metadata: { flags: await this.p.flags.snapshot() },
    });
    await this.scheduleFor(tctx, row, row.type);
    await publish(this.p, tctx, supplyRsdIncidentDetected, {
      incidentId: id,
      type: row.type as 'undetermined',
      facilityLicenceId: row.facilityLicenceId,
      knowledgeAt,
    });
    return row;
  }

  /** `POST /rsd/incidents`. */
  async create(ctx: RequestContext, raw: unknown): Promise<RsdIncidentView> {
    const body = parseM4Input(m4RsdIncidentCreateBodySchema, raw);
    const row = await write(this.p, ctx, 'm4.rsd_incident.create', undefined, (tctx) =>
      this.createInTx(tctx, body),
    );
    return this.view(row);
  }

  /**
   * INT-05 : alerte de M1 (détournement, vol, perte ou contrefaçon d'une substance désignée).
   * Idempotent par intake ; aucune PII (la description renvoie au cas M1).
   */
  async fromM1Alert(
    tctx: TxRequestContext,
    alert: {
      caseId?: UUID;
      intakeId: UUID;
      intakeReceivedAt: string;
      situations: string[];
      substanceIds: UUID[];
      rsdSchedules: string[];
    },
  ): Promise<RsdIncidentRow | undefined> {
    const relevant = alert.situations.filter((s) =>
      (INT05_SITUATIONS as readonly string[]).includes(s),
    );
    if (relevant.length === 0 || alert.substanceIds.length === 0) return undefined;
    const existing = await this.store.find('m4RsdIncident', { m1IntakeId: alert.intakeId }, tctx);
    if (existing[0]) return existing[0];
    const row = await this.createInTx(
      tctx,
      {
        facilityLicenceId: this.p.options.defaultFacilityLicenceId,
        knowledgeAt: iso(alert.intakeReceivedAt),
        type: 'undetermined',
        description: `Alerte M1 (situations : ${relevant.join(', ')} ; annexes : ${
          alert.rsdSchedules.join(', ') || 'n.d.'
        }). Aucune PII : voir le cas M1.`,
        lines: [],
      } as unknown as z.infer<typeof m4RsdIncidentCreateBodySchema>,
      { ...(alert.caseId ? { m1CaseId: alert.caseId } : {}), m1IntakeId: alert.intakeId },
    );
    // Substances visées (quantités à préciser à la qualification).
    await audit(this.p, tctx, {
      action: 'link',
      entity: ref(row.id),
      after: { m1CaseId: alert.caseId ?? null, substanceIds: alert.substanceIds },
    });
    return row;
  }

  // ───────────────────────────── Qualification ─────────────────────────────

  private assertFrom(row: RsdIncidentRow, action: string) {
    if (!FROM[action]?.includes(row.status)) {
      m4Fail('M4_INVALID_TRANSITION', { entity: 'rsd_incident', from: row.status, action });
    }
  }

  /** Vérifie qu'une perte explicable est sous le seuil documenté et approuvé (REQ-M4-046). */
  private async checkThreshold(
    tctx: TxRequestContext,
    row: RsdIncidentRow,
    body: QualifyInput,
  ): Promise<ExplainedLossThresholdRow | undefined> {
    const lines = await this.store.find('m4RsdIncidentLine', { incidentId: row.id }, tctx);
    const lost = lines.reduce((s, l) => s + l.qtyUnits, 0);
    const threshold = body.thresholdId
      ? await this.store.get('m4ExplainedLossThreshold', body.thresholdId as UUID, tctx)
      : undefined;
    const day = torontoDate(row.knowledgeAt);
    const valid =
      threshold?.approvedAt &&
      threshold.validFrom <= day &&
      (!threshold.validTo || threshold.validTo >= day);
    // Sans seuil documenté, approuvé et en vigueur : seuil 0 (QO-64).
    const maxPercent = valid ? Number(threshold.maxPercent) : 0;
    const maxUnits = valid ? threshold.maxUnits : 0;
    const percent =
      body.operationQtyUnits && body.operationQtyUnits > 0
        ? (100 * lost) / body.operationQtyUnits
        : undefined;
    const overPercent = percent === undefined ? maxUnits === null : percent > maxPercent;
    const overUnits = maxUnits !== null && lost > maxUnits;
    if (lost > 0 && (overPercent || overUnits)) {
      m4Fail('M4_EXPLAINED_LOSS_OVER_THRESHOLD', {
        lostUnits: lost,
        ...(percent !== undefined ? { percent: Number(percent.toFixed(4)) } : {}),
        maxPercent,
      });
    }
    return threshold ?? undefined;
  }

  /** Défi de signature d'une décision `not_applicable` ou d'une clôture. */
  async challenge(
    ctx: RequestContext,
    id: UUID,
    action: 'not_applicable' | 'close' | 'amend',
    text: string,
  ) {
    await this.p.authz.assert(ctx, 'm4.rsd_incident.report', { entity: ref(id) });
    const row = await mustGet(this.store, 'm4RsdIncident', id);
    return signatureChallenge(this.p, ctx, ref(id), this.snapshot(row, action, text), 'approved');
  }

  private snapshot(row: RsdIncidentRow, action: string, text: string): JsonValue {
    return {
      id: row.id,
      number: row.number,
      action,
      status: row.status,
      type: row.type,
      knowledgeAt: row.knowledgeAt,
      text,
    };
  }

  /** `POST /rsd/incidents/{id}/qualify`. */
  async qualify(ctx: RequestContext, id: UUID, raw: unknown): Promise<RsdIncidentView> {
    const { operationQtyUnits, ...rest } = raw as QualifyInput;
    const body: QualifyInput = {
      ...parseM4Input(m4RsdIncidentQualifyBodySchema, rest),
      ...(operationQtyUnits !== undefined ? { operationQtyUnits } : {}),
    };
    const row = await write(
      this.p,
      ctx,
      'm4.rsd_incident.report',
      { entity: ref(id) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4RsdIncident', id, tctx);
        const before = { status: r.status, type: r.type };
        if (body.notApplicable) {
          this.assertFrom(r, 'not_applicable');
          const sig = await consumeSignature(this.p, tctx, body.notApplicable.esign, 'approved', {
            entity: ref(id),
            snapshot: this.snapshot(r, 'not_applicable', body.notApplicable.justification),
          });
          Object.assign(r, {
            status: 'not_applicable',
            notApplicableReason: body.notApplicable.justification,
            decisionSignatureId: sig.id,
          });
        } else {
          this.assertFrom(r, 'qualify');
          if (body.type === 'explained_loss') {
            await this.checkThreshold(tctx, r, body);
            r.thresholdId = (body.thresholdId as UUID | undefined) ?? null;
          }
          Object.assign(r, {
            status: 'qualified',
            type: body.type,
            explanation: body.explanation ?? r.explanation,
          });
          // Nouvelles règles du type qualifié (idempotent : les règles déjà programmées restent).
          await this.scheduleFor(tctx, r, body.type);
        }
        await this.store.update(tctx, 'm4RsdIncident', r);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: ref(id),
          before,
          after: { status: r.status, type: r.type },
          ...(body.notApplicable ? { reason: body.notApplicable.justification } : {}),
        });
        await publish(this.p, tctx, supplyRsdIncidentQualified, {
          incidentId: id,
          occurredAt: nowIso(this.p.clock),
          actorId: tctx.actor.id,
        });
        return r;
      },
    );
    return this.view(row);
  }

  /** `POST /rsd/incidents/{id}/police-report` (vol ou indéterminé, REQ-M4-040). */
  async policeReport(ctx: RequestContext, id: UUID, raw: unknown): Promise<RsdIncidentView> {
    const body = parseM4Input(m4PoliceReportBodySchema, raw);
    const row = await write(
      this.p,
      ctx,
      'm4.rsd_incident.report',
      { entity: ref(id) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4RsdIncident', id, tctx);
        this.assertFrom(r, 'police');
        if (!['theft', 'undetermined'].includes(r.type)) {
          m4Fail('M4_INVALID_TRANSITION', { from: r.type, action: 'police_report' });
        }
        const at = iso(body.reportedAt);
        if (Date.parse(at) > this.p.clock.now().getTime()) {
          m4Fail('M4_KNOWLEDGE_AFTER_CREATION', { field: 'reportedAt' });
        }
        const from = r.status;
        Object.assign(r, {
          policeService: body.policeService,
          policeFileNumber: body.policeFileNumber,
          policeReportedAt: at,
          ...(r.status === 'qualified' ? { status: 'police_reported' } : {}),
        });
        await this.store.update(tctx, 'm4RsdIncident', r);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: ref(id),
          before: { status: from },
          after: { status: r.status, policeReportedAt: at, policeService: body.policeService },
        });
        await meetDeadlines(this.p, tctx, ref(id), 'M4_RSD_THEFT_POLICE_24H', {
          kind: 'entity_state',
          ref: `police:${body.policeFileNumber}`,
          metAt: at,
        });
        await publish(this.p, tctx, supplyRsdIncidentPoliceReported, {
          incidentId: id,
          occurredAt: nowIso(this.p.clock),
          actorId: tctx.actor.id,
        });
        return r;
      },
    );
    return this.view(row);
  }

  /** Règles « ministre » satisfaites par un rapport à Santé Canada selon le type. */
  private ministerRules(type: string): string[] {
    return rsdIncidentRules(type).filter((r) => r !== 'M4_RSD_THEFT_POLICE_24H');
  }

  /** Destination prudente d'un rapport au ministre (§11.1, QO-32). */
  private destinationFor(type: string) {
    if (type === 'suspicious_transaction') return m4Destination('rsd_suspicious_tx');
    if (type === 'licence_permit_loss') return m4Destination('rsd_licence_loss');
    return m4Destination('rsd_loss_theft');
  }

  /**
   * `POST /rsd/incidents/{id}/hc-report` : portail SSCP (référence et document consignés ;
   * échéance `met` à l'heure déclarée) ou PDF par courriel via M6 (échéance `met` à l'envoi
   * consigné par M6).
   */
  async hcReport(ctx: RequestContext, id: UUID, raw: unknown): Promise<RsdIncidentView> {
    const body = parseM4Input(m4RsdHcReportBodySchema, raw);
    await this.p.authz.assert(ctx, 'm4.rsd_incident.report', { entity: ref(id) });
    const r0 = await mustGet(this.store, 'm4RsdIncident', id);
    this.assertFrom(r0, 'hc');
    if (r0.type === 'theft' && !r0.policeReportedAt) {
      m4Fail('M4_MISSING_FIELD', { field: 'policeReportedAt' });
    }
    const portal = body.hcChannel === 'portal';
    if (portal && !body.hcReference) m4Fail('M4_MISSING_FIELD', { field: 'hcReference' });
    let submissionId: UUID | null = null;
    const destination = this.destinationFor(r0.type);
    if (!portal) {
      const sub = await this.p.submissions.request({
        sourceModule: 'm4',
        sourceRef: `m4:rsd_incident:${id}:hc_report`,
        sourceEntity: ref(id),
        authority: destination.authority,
        ...(destination.channel ? { channelHint: destination.channel } : {}),
        documentVersionIds: [body.documentVersionId as UUID],
        ...(await this.firstMinisterDeadline(r0)),
      });
      submissionId = sub.submissionId;
    }
    const row = await write(this.p, ctx, null, undefined, async (tctx) => {
      const r = await mustGet(this.store, 'm4RsdIncident', id, tctx);
      const from = r.status;
      const reportedAt = portal ? iso(body.reportedAt ?? nowIso(this.p.clock)) : null;
      Object.assign(r, {
        status: 'hc_reported',
        hcChannel: body.hcChannel,
        hcReference: body.hcReference ?? null,
        hcDocumentVersionId: body.documentVersionId,
        submissionId,
        ...(reportedAt ? { hcReportedAt: reportedAt } : {}),
      });
      await this.store.update(tctx, 'm4RsdIncident', r);
      await audit(this.p, tctx, {
        action: 'submit',
        entity: ref(id),
        before: { status: from },
        after: {
          status: r.status,
          hcChannel: r.hcChannel,
          submissionId,
          authority: destination.authority,
          addresses: destination.addresses,
        },
        metadata: { realSend: await this.p.flags.bool('REAL_SEND_ENABLED') },
      });
      if (reportedAt) {
        for (const rule of this.ministerRules(r.type)) {
          await meetDeadlines(this.p, tctx, ref(id), rule, {
            kind: 'manual_with_document',
            ref: `portal:${r.hcReference}`,
            documentId: body.documentVersionId as UUID,
            metAt: reportedAt,
          });
        }
        await this.reported(tctx, r);
      }
      return r;
    });
    return this.view(row);
  }

  private async firstMinisterDeadline(r: RsdIncidentRow): Promise<{ deadlineId?: UUID }> {
    for (const rule of this.ministerRules(r.type)) {
      const [d] = await openDeadlines(this.p, ref(r.id), rule);
      if (d) return { deadlineId: d.id };
    }
    return {};
  }

  private reported(tctx: TxRequestContext, r: RsdIncidentRow) {
    return publish(this.p, tctx, supplyRsdIncidentReported, {
      incidentId: r.id,
      type: r.type as 'theft',
      facilityLicenceId: r.facilityLicenceId,
      knowledgeAt: r.knowledgeAt,
    });
  }

  /** Envoi consigné par M6 d'un rapport au ministre. */
  async onSubmissionSent(tctx: TxRequestContext, submissionId: UUID, sentAt: string) {
    const [r] = await this.store.find('m4RsdIncident', { submissionId }, tctx);
    if (!r) return false;
    if (r.hcReportedAt) return true;
    r.hcReportedAt = iso(sentAt);
    await this.store.update(tctx, 'm4RsdIncident', r);
    for (const rule of this.ministerRules(r.type)) {
      await meetDeadlines(this.p, tctx, ref(r.id), rule, {
        kind: 'submission_ack',
        ref: `submission:${submissionId}`,
        metAt: r.hcReportedAt,
      });
    }
    await audit(this.p, tctx, {
      action: 'status_change',
      entity: ref(r.id),
      after: { hcReportedAt: r.hcReportedAt },
      metadata: { submissionId },
    });
    await this.reported(tctx, r);
    return true;
  }

  /** Perte explicable consignée au registre (art. 83) : `qualified` → `recorded`. */
  async record(ctx: RequestContext, id: UUID): Promise<RsdIncidentView> {
    return this.simpleTransition(ctx, id, 'record', 'recorded', (r) => {
      if (r.type !== 'explained_loss') {
        m4Fail('M4_INVALID_TRANSITION', { from: r.type, action: 'record' });
      }
    });
  }

  /** Enquête terminée (cause, CAPA) : → `investigated`. */
  async investigate(
    ctx: RequestContext,
    id: UUID,
    input: { rootCause: string; capaRef?: string },
  ): Promise<RsdIncidentView> {
    if (!input.rootCause?.trim()) m4Fail('M4_MISSING_FIELD', { field: 'rootCause' });
    return this.simpleTransition(ctx, id, 'investigate', 'investigated', (r) => {
      r.rootCause = input.rootCause;
      r.capaRef = input.capaRef ?? r.capaRef;
    });
  }

  private async simpleTransition(
    ctx: RequestContext,
    id: UUID,
    action: string,
    to: string,
    mutate: (r: RsdIncidentRow) => void,
  ): Promise<RsdIncidentView> {
    const row = await write(
      this.p,
      ctx,
      'm4.rsd_incident.report',
      { entity: ref(id) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4RsdIncident', id, tctx);
        this.assertFrom(r, action);
        mutate(r);
        const from = r.status;
        r.status = to;
        await this.store.update(tctx, 'm4RsdIncident', r);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: ref(id),
          before: { status: from },
          after: { status: to },
        });
        return r;
      },
    );
    return this.view(row);
  }

  /** `POST /rsd/incidents/{id}/amend` : modification après l'examen par SC (explication). */
  async amend(ctx: RequestContext, id: UUID, raw: unknown): Promise<RsdIncidentView> {
    const body = parseM4Input(m4RsdIncidentAmendBodySchema, raw);
    return this.signedTransition(ctx, id, 'amend', 'investigated', body);
  }

  /** `POST /rsd/incidents/{id}/close` : signature `approved` du `qp_rsd`. */
  async close(ctx: RequestContext, id: UUID, raw: unknown): Promise<RsdIncidentView> {
    const body = parseM4Input(m4RsdIncidentAmendBodySchema, raw);
    return this.signedTransition(ctx, id, 'close', 'closed', body);
  }

  private async signedTransition(
    ctx: RequestContext,
    id: UUID,
    action: 'amend' | 'close',
    to: string,
    body: z.infer<typeof m4RsdIncidentAmendBodySchema>,
  ): Promise<RsdIncidentView> {
    const row = await write(
      this.p,
      ctx,
      'm4.rsd_incident.report',
      { entity: ref(id) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4RsdIncident', id, tctx);
        this.assertFrom(r, action);
        await consumeSignature(this.p, tctx, body.esign, 'approved', {
          entity: ref(id),
          snapshot: this.snapshot(r, action, body.explanation),
        });
        const from = r.status;
        Object.assign(r, {
          status: to,
          explanation: body.explanation,
          rootCause: body.rootCause ?? r.rootCause,
          capaRef: body.capaRef ?? r.capaRef,
          ...(to === 'closed' ? { closedAt: nowIso(this.p.clock) } : {}),
        });
        await this.store.update(tctx, 'm4RsdIncident', r);
        await audit(this.p, tctx, {
          action: 'sign',
          entity: ref(id),
          before: { status: from },
          after: { status: to },
          metadata: { action },
        });
        if (to === 'closed') {
          await publish(this.p, tctx, supplyRsdIncidentClosed, {
            incidentId: id,
            type: r.type as 'theft',
            facilityLicenceId: r.facilityLicenceId,
            knowledgeAt: r.knowledgeAt,
          });
        }
        return r;
      },
    );
    return this.view(row);
  }

  // ───────────────────────────── Seuils de perte explicable ─────────────────────────────

  /** `GET /rsd/loss-thresholds` : seuils de perte explicable (en vigueur ou non). */
  async listThresholds(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm4.rsd_incident.read');
    return (await this.store.find('m4ExplainedLossThreshold', {})).sort((a, b) =>
      a.validFrom < b.validFrom ? 1 : -1,
    );
  }

  /** Défi de signature d'un seuil (`authored` par le `qp_rsd`, `approved` par l'AQ). */
  async thresholdChallenge(
    ctx: RequestContext,
    input: Record<string, unknown>,
    meaning: 'authored' | 'approved',
    thresholdId?: UUID,
  ) {
    const entity = m4Ref('rsd_threshold', thresholdId ?? (input.id as UUID));
    return signatureChallenge(this.p, ctx, entity, input as JsonValue, meaning);
  }

  /** `POST /rsd/loss-thresholds` (signature `authored` du `qp_rsd` ; données à l'appui). */
  async createThreshold(
    ctx: RequestContext,
    id: UUID,
    raw: unknown,
  ): Promise<ExplainedLossThresholdRow> {
    const body = parseM4Input(m4LossThresholdBodySchema, raw);
    return write(this.p, ctx, 'm4.rsd_threshold.author', undefined, async (tctx) => {
      const { esign, ...data } = body;
      const sig = await consumeSignature(this.p, tctx, esign, 'authored', {
        entity: m4Ref('rsd_threshold', id),
        snapshot: { id, ...data } as JsonValue,
      });
      const row: ExplainedLossThresholdRow = {
        id,
        scope: body.scope,
        productPresentationId: (body.productPresentationId as UUID | undefined) ?? null,
        maxPercent: body.maxPercent.toFixed(4),
        maxUnits: body.maxUnits ?? null,
        justificationDocVersionId: body.justificationDocVersionId as UUID,
        validFrom: body.validFrom,
        validTo: body.validTo ?? null,
        authoredSignatureId: sig.id,
        authoredById: sig.signerUserId,
        approvedSignatureId: null,
        approvedAt: null,
      };
      await this.store.insert(tctx, 'm4ExplainedLossThreshold', row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m4Ref('rsd_threshold', id),
        after: { scope: row.scope, maxPercent: row.maxPercent, maxUnits: row.maxUnits },
      });
      return row;
    });
  }

  /** Approbation d'un seuil par l'AQ (signature `approved` sur le seuil enregistré). */
  async approveThreshold(
    ctx: RequestContext,
    id: UUID,
    esign: { challengeId: UUID; idToken: string },
  ) {
    return write(this.p, ctx, 'm4.rsd_threshold.approve', undefined, async (tctx) => {
      const t = await mustGet(this.store, 'm4ExplainedLossThreshold', id, tctx);
      const sig = await consumeSignature(this.p, tctx, esign, 'approved', {
        entity: m4Ref('rsd_threshold', id),
        snapshot: { id, approve: true },
      });
      if (sig.signerUserId === t.authoredById) {
        m4Fail('M4_SIGNATURE_MISMATCH', { reason: 'segregation_of_duties' });
      }
      Object.assign(t, { approvedSignatureId: sig.id, approvedAt: sig.signedAt });
      await this.store.update(tctx, 'm4ExplainedLossThreshold', t);
      await audit(this.p, tctx, {
        action: 'sign',
        entity: m4Ref('rsd_threshold', id),
        after: { approvedAt: t.approvedAt },
      });
      return t;
    });
  }
}
