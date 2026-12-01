/**
 * Dépôts PostgreSQL des lots « M1 fin 2 » : candidats doublons (M1-18), suivis (M1-25), échanges et
 * réconciliations avec les partenaires (M1-29), mode dégradé (M1-37) et index AER de l'extrait
 * Canada Vigilance (M1-16). Mêmes ports que les versions en mémoire ; les écritures se font dans la
 * transaction du contexte (`tctx.tx`).
 *
 * @packageDocumentation
 */
import type { IsoInstant, TxRequestContext, UUID } from '@biovigil/contracts';
import type { Prisma, PrismaClient } from '@prisma/client';
import { isPrismaTx, m1TxScope } from './prisma-repository.js';
import type { CvExtractIndex } from '../intake/connectors/connectors.service.js';
import type {
  DuplicateFirstApproval,
  DuplicateRecord,
  DuplicateStore,
} from '../duplicates/store.js';
import type { FallbackStore, DegradedEntry, DegradedEpisode } from '../fallback/store.js';
import type { FollowUpRecord, FollowUpStore } from '../followup/store.js';
import type {
  PartnerExchangeRecord,
  PartnerStore,
  ReconciliationDiscrepancy,
  ReconciliationRecord,
} from '../partners/store.js';

type Db = PrismaClient | Prisma.TransactionClient;

const iso = (d: Date | null | undefined): IsoInstant | undefined =>
  d ? (d.toISOString() as IsoInstant) : undefined;
/** Lecture : transaction en cours (portée de M1), sinon client global. */
const rd = (prisma: PrismaClient): Db => m1TxScope.getStore() ?? prisma;
/** Écriture : `ctx.tx` s'il s'agit d'un client Prisma, sinon transaction en cours ou client global. */
const w = (prisma: PrismaClient, tctx: TxRequestContext): Db =>
  isPrismaTx(tctx.tx) ? tctx.tx : (m1TxScope.getStore() ?? prisma);
const clean = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

// ───────────────────────────── Doublons ─────────────────────────────

/** `icsr_duplicate_candidate`. */
export class PrismaDuplicateStore implements DuplicateStore {
  constructor(private readonly prisma: PrismaClient) {}

  private map(r: {
    id: string;
    intakeId: string | null;
    caseAId: string | null;
    caseBId: string;
    score: Prisma.Decimal;
    ruleHits: Prisma.JsonValue;
    decision: string;
    masterCaseId: string | null;
    decidedById: string | null;
    decidedAt: Date | null;
    rationale: string | null;
    firstApproval: Prisma.JsonValue | null;
    createdAt: Date;
  }): DuplicateRecord {
    return clean({
      id: r.id as UUID,
      intakeId: (r.intakeId ?? undefined) as UUID | undefined,
      caseAId: (r.caseAId ?? undefined) as UUID | undefined,
      caseBId: r.caseBId as UUID,
      score: Number(r.score),
      ruleHits: r.ruleHits as string[],
      decision: r.decision as DuplicateRecord['decision'],
      masterCaseId: (r.masterCaseId ?? undefined) as UUID | undefined,
      decidedById: (r.decidedById ?? undefined) as UUID | undefined,
      decidedAt: iso(r.decidedAt),
      rationale: r.rationale ?? undefined,
      firstApproval: (r.firstApproval ?? undefined) as DuplicateFirstApproval | undefined,
      createdAt: r.createdAt.toISOString() as IsoInstant,
    });
  }

  async get(id: UUID) {
    const r = await rd(this.prisma).icsrDuplicateCandidate.findUnique({ where: { id } });
    return r ? this.map(r) : undefined;
  }
  async list(filter: { decision?: readonly string[]; limit?: number } = {}) {
    const rows = await rd(this.prisma).icsrDuplicateCandidate.findMany({
      where: filter.decision?.length ? { decision: { in: filter.decision as never[] } } : {},
      orderBy: [{ score: 'desc' }, { createdAt: 'asc' }],
      take: filter.limit ?? 200,
    });
    return rows.map((r) => this.map(r));
  }
  async findPair(subject: { intakeId?: UUID; caseAId?: UUID }, caseBId: UUID) {
    const r = await rd(this.prisma).icsrDuplicateCandidate.findFirst({
      where: {
        caseBId,
        ...(subject.intakeId
          ? { intakeId: subject.intakeId }
          : { caseAId: subject.caseAId ?? null }),
      },
    });
    return r ? this.map(r) : undefined;
  }
  async save(tctx: TxRequestContext, rec: DuplicateRecord) {
    const data = {
      intakeId: rec.intakeId ?? null,
      caseAId: rec.caseAId ?? null,
      caseBId: rec.caseBId,
      score: rec.score,
      ruleHits: rec.ruleHits,
      decision: rec.decision,
      masterCaseId: rec.masterCaseId ?? null,
      decidedById: rec.decidedById ?? null,
      decidedAt: rec.decidedAt ? new Date(rec.decidedAt) : null,
      rationale: rec.rationale ?? null,
      firstApproval: (rec.firstApproval ?? null) as Prisma.InputJsonValue | null,
    };
    const db = w(this.prisma, tctx);
    await db.icsrDuplicateCandidate.upsert({
      where: { id: rec.id },
      create: {
        id: rec.id,
        createdAt: new Date(rec.createdAt),
        ...data,
        firstApproval: data.firstApproval ?? undefined,
      },
      update: { ...data, firstApproval: data.firstApproval ?? undefined },
    });
  }
}

// ───────────────────────────── Suivis ─────────────────────────────

/** `icsr_follow_up_request`. */
export class PrismaFollowUpStore implements FollowUpStore {
  constructor(private readonly prisma: PrismaClient) {}

  private map(r: {
    id: string;
    caseId: string;
    reporterRef: string | null;
    attemptNo: number;
    channel: string;
    questions: Prisma.JsonValue;
    documentVersionId: string | null;
    plannedAt: Date;
    sentAt: Date | null;
    dueAt: Date | null;
    answeredAt: Date | null;
    status: string;
    stopReason: string | null;
    templateKey: string;
    language: string;
  }): FollowUpRecord {
    return clean({
      id: r.id as UUID,
      caseId: r.caseId as UUID,
      reporterRef: (r.reporterRef ?? undefined) as UUID | undefined,
      attemptNo: r.attemptNo,
      channel: r.channel as FollowUpRecord['channel'],
      questionCodes: r.questions as string[],
      templateKey: r.templateKey,
      language: r.language as 'fr' | 'en',
      documentVersionId: (r.documentVersionId ?? undefined) as UUID | undefined,
      plannedAt: r.plannedAt.toISOString() as IsoInstant,
      sentAt: iso(r.sentAt),
      dueAt: iso(r.dueAt),
      answeredAt: iso(r.answeredAt),
      status: r.status as FollowUpRecord['status'],
      stopReason: r.stopReason ?? undefined,
    });
  }

  async get(id: UUID) {
    const r = await rd(this.prisma).icsrFollowUpRequest.findUnique({ where: { id } });
    return r ? this.map(r) : undefined;
  }
  async listForCase(caseId: UUID) {
    const rows = await rd(this.prisma).icsrFollowUpRequest.findMany({
      where: { caseId },
      orderBy: { attemptNo: 'asc' },
    });
    return rows.map((r) => this.map(r));
  }
  async save(tctx: TxRequestContext, rec: FollowUpRecord) {
    const data = {
      caseId: rec.caseId,
      reporterRef: rec.reporterRef ?? null,
      attemptNo: rec.attemptNo,
      channel: rec.channel,
      questions: rec.questionCodes,
      templateKey: rec.templateKey,
      language: rec.language,
      documentVersionId: rec.documentVersionId ?? null,
      plannedAt: new Date(rec.plannedAt),
      sentAt: rec.sentAt ? new Date(rec.sentAt) : null,
      dueAt: rec.dueAt ? new Date(rec.dueAt) : null,
      answeredAt: rec.answeredAt ? new Date(rec.answeredAt) : null,
      status: rec.status,
      stopReason: rec.stopReason ?? null,
    };
    await w(this.prisma, tctx).icsrFollowUpRequest.upsert({
      where: { id: rec.id },
      create: { id: rec.id, ...data },
      update: data,
    });
  }
}

// ───────────────────────────── Partenaires ─────────────────────────────

/** `icsr_partner_exchange` et `icsr_partner_reconciliation`. */
export class PrismaPartnerStore implements PartnerStore {
  constructor(private readonly prisma: PrismaClient) {}

  async saveExchange(tctx: TxRequestContext, rec: PartnerExchangeRecord) {
    const data = {
      partnerId: rec.partnerId,
      caseId: rec.caseId,
      caseVersionId: rec.caseVersionId ?? null,
      direction: rec.direction,
      partnerCaseNo: rec.partnerCaseNo ?? null,
      partnerAwareAt: rec.partnerAwareAt ? new Date(rec.partnerAwareAt) : null,
      dueAt: rec.dueAt ? new Date(rec.dueAt) : null,
      exchangedAt: rec.exchangedAt ? new Date(rec.exchangedAt) : null,
      method: rec.method,
      messageId: rec.messageId ?? null,
      acknowledgedAt: rec.acknowledgedAt ? new Date(rec.acknowledgedAt) : null,
      lateDays: rec.lateDays ?? null,
      transferAuthorizationId: rec.transferAuthorizationId ?? null,
    };
    await w(this.prisma, tctx).icsrPartnerExchange.upsert({
      where: { id: rec.id },
      create: { id: rec.id, ...data },
      update: data,
    });
  }

  async listExchanges(filter: { partnerId?: UUID; caseId?: UUID }) {
    const rows = await rd(this.prisma).icsrPartnerExchange.findMany({
      where: {
        ...(filter.partnerId ? { partnerId: filter.partnerId } : {}),
        ...(filter.caseId ? { caseId: filter.caseId } : {}),
      },
      include: { caseVersion: { select: { versionNo: true } } },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) =>
      clean<PartnerExchangeRecord>({
        id: r.id as UUID,
        partnerId: r.partnerId as UUID,
        caseId: r.caseId as UUID,
        caseVersionId: (r.caseVersionId ?? undefined) as UUID | undefined,
        versionNo: r.caseVersion?.versionNo,
        direction: r.direction,
        partnerCaseNo: r.partnerCaseNo ?? undefined,
        partnerAwareAt: iso(r.partnerAwareAt),
        dueAt: iso(r.dueAt),
        exchangedAt: iso(r.exchangedAt),
        method: r.method as PartnerExchangeRecord['method'],
        messageId: (r.messageId ?? undefined) as UUID | undefined,
        acknowledgedAt: iso(r.acknowledgedAt),
        lateDays: r.lateDays ?? undefined,
        transferAuthorizationId: (r.transferAuthorizationId ?? undefined) as UUID | undefined,
      }),
    );
  }

  private mapRec(r: {
    id: string;
    partnerId: string;
    periodStart: Date;
    periodEnd: Date;
    biomedCount: number;
    partnerCount: number;
    discrepancies: Prisma.JsonValue;
    status: string;
    documentVersionId: string | null;
    signatureId: string | null;
    signedAt: Date | null;
  }): ReconciliationRecord {
    return clean({
      id: r.id as UUID,
      partnerId: r.partnerId as UUID,
      periodStart: r.periodStart.toISOString().slice(0, 10),
      periodEnd: r.periodEnd.toISOString().slice(0, 10),
      biomedCount: r.biomedCount,
      partnerCount: r.partnerCount,
      discrepancies: r.discrepancies as unknown as ReconciliationDiscrepancy[],
      status: r.status as ReconciliationRecord['status'],
      documentVersionId: (r.documentVersionId ?? undefined) as UUID | undefined,
      signatureId: (r.signatureId ?? undefined) as UUID | undefined,
      signedAt: iso(r.signedAt),
    });
  }

  async saveReconciliation(tctx: TxRequestContext, rec: ReconciliationRecord) {
    const data = {
      partnerId: rec.partnerId,
      periodStart: new Date(`${rec.periodStart}T00:00:00Z`),
      periodEnd: new Date(`${rec.periodEnd}T00:00:00Z`),
      biomedCount: rec.biomedCount,
      partnerCount: rec.partnerCount,
      discrepancies: rec.discrepancies as unknown as Prisma.InputJsonValue,
      status: rec.status,
      documentVersionId: rec.documentVersionId ?? null,
      signatureId: rec.signatureId ?? null,
      signedAt: rec.signedAt ? new Date(rec.signedAt) : null,
    };
    await w(this.prisma, tctx).icsrPartnerReconciliation.upsert({
      where: { id: rec.id },
      create: { id: rec.id, ...data },
      update: data,
    });
  }
  async getReconciliation(id: UUID) {
    const r = await rd(this.prisma).icsrPartnerReconciliation.findUnique({ where: { id } });
    return r ? this.mapRec(r) : undefined;
  }
  async listReconciliations(partnerId: UUID) {
    const rows = await rd(this.prisma).icsrPartnerReconciliation.findMany({
      where: { partnerId },
      orderBy: { periodStart: 'desc' },
    });
    return rows.map((r) => this.mapRec(r));
  }
}

// ───────────────────────────── Mode dégradé ─────────────────────────────

/** `icsr_degraded_episode` et `icsr_degraded_entry`. */
export class PrismaFallbackStore implements FallbackStore {
  constructor(private readonly prisma: PrismaClient) {}

  private ep(r: {
    id: string;
    startedAt: Date;
    endedAt: Date | null;
    reason: string;
    drill: boolean;
    declaredById: string;
  }): DegradedEpisode {
    return clean({
      id: r.id as UUID,
      startedAt: r.startedAt.toISOString() as IsoInstant,
      endedAt: iso(r.endedAt),
      reason: r.reason,
      drill: r.drill,
      declaredById: r.declaredById as UUID,
    });
  }
  async getEpisode(id: UUID) {
    const r = await rd(this.prisma).icsrDegradedEpisode.findUnique({ where: { id } });
    return r ? this.ep(r) : undefined;
  }
  async openEpisode() {
    const r = await rd(this.prisma).icsrDegradedEpisode.findFirst({ where: { endedAt: null } });
    return r ? this.ep(r) : undefined;
  }
  async saveEpisode(tctx: TxRequestContext, e: DegradedEpisode) {
    const data = {
      startedAt: new Date(e.startedAt),
      endedAt: e.endedAt ? new Date(e.endedAt) : null,
      reason: e.reason,
      drill: e.drill,
      declaredById: e.declaredById,
    };
    await w(this.prisma, tctx).icsrDegradedEpisode.upsert({
      where: { id: e.id },
      create: { id: e.id, ...data },
      update: data,
    });
  }
  async listEpisodes() {
    const rows = await rd(this.prisma).icsrDegradedEpisode.findMany({
      orderBy: { startedAt: 'desc' },
    });
    return rows.map((r) => this.ep(r));
  }
  async saveEntry(tctx: TxRequestContext, e: DegradedEntry) {
    await w(this.prisma, tctx).icsrDegradedEntry.create({
      data: {
        id: e.id,
        episodeId: e.episodeId,
        kind: e.kind,
        intakeId: e.kind === 'paper_intake' ? e.intakeId : null,
        caseId: e.kind === 'cioms_sent' ? e.caseId : null,
        realAt: new Date(e.kind === 'paper_intake' ? e.receivedAt : e.sentAt),
        enteredAt: new Date(e.enteredAt),
        channel: e.channel,
        trackingRef: e.kind === 'cioms_sent' ? (e.trackingRef ?? null) : null,
        taskId: e.kind === 'cioms_sent' ? (e.taskId ?? null) : null,
      },
    });
  }
  async listEntries(episodeId: UUID): Promise<DegradedEntry[]> {
    const rows = await rd(this.prisma).icsrDegradedEntry.findMany({
      where: { episodeId },
      orderBy: { enteredAt: 'asc' },
    });
    return rows.map((r): DegradedEntry => {
      const base = {
        id: r.id as UUID,
        episodeId: r.episodeId as UUID,
        enteredAt: r.enteredAt.toISOString() as IsoInstant,
      };
      return r.kind === 'paper_intake'
        ? {
            ...base,
            kind: 'paper_intake',
            intakeId: r.intakeId as UUID,
            receivedAt: r.realAt.toISOString() as IsoInstant,
            channel: r.channel as 'fax' | 'mail' | 'phone' | 'email',
          }
        : clean({
            ...base,
            kind: 'cioms_sent' as const,
            caseId: r.caseId as UUID,
            sentAt: r.realAt.toISOString() as IsoInstant,
            channel: r.channel as 'fax' | 'mail' | 'email',
            trackingRef: r.trackingRef ?? undefined,
            taskId: (r.taskId ?? undefined) as UUID | undefined,
          });
    });
  }
}

// ───────────────────────────── Extrait Canada Vigilance ─────────────────────────────

/** `icsr_cv_aer` : numéros AER seulement (aucune donnée de patient). */
export class PrismaCvExtractIndex implements CvExtractIndex {
  constructor(private readonly prisma: PrismaClient) {}
  async merge(tctx: TxRequestContext, runId: UUID, aerNumbers: readonly string[]) {
    if (aerNumbers.length === 0) return;
    await w(this.prisma, tctx).icsrCvAer.createMany({
      data: aerNumbers.map((aerNumber) => ({ aerNumber, runId })),
      skipDuplicates: true,
    });
  }
  async has(aerNumber: string) {
    return (await rd(this.prisma).icsrCvAer.count({ where: { aerNumber } })) > 0;
  }
  async count() {
    return rd(this.prisma).icsrCvAer.count();
  }
}
