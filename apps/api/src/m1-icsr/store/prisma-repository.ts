/**
 * Dépôt PostgreSQL de M1 (`PrismaIcsrRepository`) sur les tables `icsr_*` des migrations m1 :
 * intakes, cas, versions et leurs sections (déclarants, patient, produits, posologies,
 * indications, réactions, examens, causalité, récit, littérature, étude, pièces jointes,
 * indicateurs, caractère prévu, décisions), RSI et conditions d'entente.
 *
 * Transactions : les écritures utilisent `ctx.tx` (client Prisma de la transaction) ; les lectures
 * utilisent la transaction en cours ({@link m1TxScope}, `AsyncLocalStorage` ouvert par
 * {@link prismaM1Transactions}), sinon le client global : un service relit ainsi ses propres
 * écritures avant validation. Les invariants (version verrouillée immuable, numéros uniques,
 * aucune suppression d'une décision) sont garantis par la base (déclencheurs, contraintes) et
 * traduits en erreurs de M1.
 *
 * Les sections d'une version brouillon sont réécrites (suppression puis insertion, sauf les
 * décisions de déclarabilité, jamais supprimées : mise à jour par identifiant).
 *
 * @packageDocumentation
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { Prisma, type PrismaClient } from '@prisma/client';
import type {
  IsoInstant,
  RequestContext,
  TxClient,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import { fail, type M1TransactionRunner } from '../common/platform.js';
import {
  emptySections,
  type CaseRecord,
  type CodedTerm,
  type IntakeRecord,
  type RsiRecord,
  type SdeaTermsRecord,
  type StoredCriteria,
  type VersionRecord,
  type VersionSections,
} from './model.js';
import type { IcsrRepository } from './repository.js';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaClient;

/** Transaction Prisma en cours (lectures de M1 dans la transaction). */
export const m1TxScope = new AsyncLocalStorage<Tx>();

/** Vrai si `tx` est un client Prisma (et non une transaction simulée des tests). */
export function isPrismaTx(tx: unknown): tx is Tx {
  return Boolean(tx && typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function');
}

/**
 * Exécuteur de transactions de M1 sur Prisma : ouvre `$transaction`, expose le client dans
 * `ctx.tx` et dans {@link m1TxScope}. Réentrant (un contexte déjà transactionnel est réutilisé).
 */
export function prismaM1Transactions(
  prisma: PrismaClient,
  base?: { run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T> },
): M1TransactionRunner {
  return {
    run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T> {
      if (isPrismaTx(ctx.tx)) {
        const tx = ctx.tx;
        return m1TxScope.run(tx, () => fn(ctx as TxRequestContext));
      }
      const exec = (c: RequestContext) =>
        isPrismaTx(c.tx)
          ? m1TxScope.run(c.tx, () => fn(c as TxRequestContext))
          : prisma.$transaction(
              (tx) => m1TxScope.run(tx, () => fn({ ...c, tx: tx as unknown as TxClient })),
              { timeout: 60_000, maxWait: 10_000 },
            );
      return base ? base.run(ctx, (c) => exec(c)) : exec(ctx);
    },
  };
}

const iso = (d: Date | null | undefined): IsoInstant | undefined =>
  d ? (d.toISOString() as IsoInstant) : undefined;
const date = (s: string | undefined | null): Date | null => (s ? new Date(s) : null);
const bytes = (b: Uint8Array | null | undefined): Uint8Array | undefined =>
  b ? new Uint8Array(b) : undefined;
const buf = (b: Uint8Array | undefined): Uint8Array<ArrayBuffer> | null =>
  b ? (new Uint8Array(b) as Uint8Array<ArrayBuffer>) : null;
const num = (d: Prisma.Decimal | null | undefined): number | undefined =>
  d === null || d === undefined ? undefined : Number(d);
const opt = <T>(v: T | null | undefined): T | undefined => (v === null ? undefined : v);
/** Supprime les clés `undefined` (types optionnels stricts). */
function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}
const json = (v: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull =>
  v === undefined || v === null ? Prisma.DbNull : (v as Prisma.InputJsonValue);

function pgMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Traduit une violation de contrainte en erreur de M1 (sans valeur : jamais de PII). */
function translate(e: unknown, context: Record<string, string> = {}): never {
  const msg = pgMessage(e);
  if (/verrouill|locked/i.test(msg)) fail('LOCKED', 'version_locked', context);
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
    const target = JSON.stringify(e.meta?.target ?? '');
    if (target.includes('intake_number')) fail('CONFLICT', 'intake_number_taken');
    if (target.includes('version_no')) fail('CONFLICT', 'version_exists');
    fail('CONFLICT', 'case_number_taken');
  }
  throw e;
}

/** Dépôt PostgreSQL de M1. */
export class PrismaIcsrRepository implements IcsrRepository {
  constructor(private readonly prisma: PrismaClient) {}

  /** Client de lecture : transaction en cours, sinon client global. */
  private get r(): Db {
    return m1TxScope.getStore() ?? this.prisma;
  }

  /** Client d'écriture : `ctx.tx` (Prisma) ou transaction en cours. */
  private w(tctx: TxRequestContext): Db {
    return isPrismaTx(tctx.tx) ? tctx.tx : (m1TxScope.getStore() ?? this.prisma);
  }

  private async guarded<T>(fn: () => Promise<T>, context?: Record<string, string>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      return translate(e, context);
    }
  }

  // ───────────────────────────── Intakes ─────────────────────────────

  private intakeOf(r: Prisma.IcsrIntakeGetPayload<object>): IntakeRecord {
    return clean({
      id: r.id as UUID,
      intakeNumber: r.intakeNumber,
      channel: r.channel,
      sourceNature: r.sourceNature,
      status: r.status,
      statusReason: opt(r.statusReason),
      receivedAt: iso(r.receivedAt) as IsoInstant,
      receivedByUserId: opt(r.receivedByUserId) as UUID | undefined,
      awarenessPartyOrgId: r.awarenessPartyOrgId as UUID,
      partnerReceivedAt: iso(r.partnerReceivedAt),
      minimumCriteria: (r.minimumCriteria ?? {}) as StoredCriteria,
      day0At: iso(r.day0At),
      externalRef: opt(r.externalRef),
      externalRefType: opt(r.externalRefType),
      rawAttachmentId: opt(r.rawAttachmentId) as UUID | undefined,
      summaryFree: bytes(r.summaryFree),
      specialSituations: r.specialSituations,
      exclusionRationale: opt(r.exclusionRationale),
      caseId: opt(r.caseId) as UUID | undefined,
      createdAt: iso(r.createdAt) as IsoInstant,
      updatedAt: iso(r.updatedAt) as IsoInstant,
    }) as IntakeRecord;
  }

  private intakeData(rec: IntakeRecord) {
    return {
      intakeNumber: rec.intakeNumber,
      channel: rec.channel,
      sourceNature: rec.sourceNature,
      status: rec.status,
      statusReason: rec.statusReason ?? null,
      receivedAt: new Date(rec.receivedAt),
      receivedByUserId: rec.receivedByUserId ?? null,
      awarenessPartyOrgId: rec.awarenessPartyOrgId,
      partnerReceivedAt: date(rec.partnerReceivedAt),
      minimumCriteria: rec.minimumCriteria as Prisma.InputJsonValue,
      day0At: date(rec.day0At),
      externalRef: rec.externalRef ?? null,
      externalRefType: rec.externalRefType ?? null,
      rawAttachmentId: rec.rawAttachmentId ?? null,
      summaryFree: buf(rec.summaryFree),
      specialSituations: rec.specialSituations,
      exclusionRationale: rec.exclusionRationale ?? null,
      caseId: rec.caseId ?? null,
      updatedAt: new Date(rec.updatedAt),
    };
  }

  async getIntake(id: UUID) {
    const r = await this.r.icsrIntake.findUnique({ where: { id } });
    return r ? this.intakeOf(r) : undefined;
  }
  async findIntakeByExternalRef(type: string, ref: string) {
    const r = await this.r.icsrIntake.findFirst({
      where: { externalRefType: type, externalRef: ref, deletedAt: null },
    });
    return r ? this.intakeOf(r) : undefined;
  }
  async listIntakesForCase(caseId: UUID) {
    const rows = await this.r.icsrIntake.findMany({
      where: { caseId },
      orderBy: { receivedAt: 'asc' },
    });
    return rows.map((r) => this.intakeOf(r));
  }
  async listIntakes(
    filter: { status?: readonly string[]; channel?: readonly string[]; limit?: number } = {},
  ) {
    const rows = await this.r.icsrIntake.findMany({
      where: {
        ...(filter.status?.length ? { status: { in: filter.status as never } } : {}),
        ...(filter.channel?.length ? { channel: { in: filter.channel as never } } : {}),
      },
      orderBy: { receivedAt: 'desc' },
      take: filter.limit ?? 200,
    });
    return rows.map((r) => this.intakeOf(r));
  }
  async insertIntake(tctx: TxRequestContext, rec: IntakeRecord) {
    await this.guarded(() =>
      this.w(tctx).icsrIntake.create({
        data: { id: rec.id, ...this.intakeData(rec), createdAt: new Date(rec.createdAt) },
      }),
    );
  }
  async updateIntake(tctx: TxRequestContext, rec: IntakeRecord) {
    await this.guarded(() =>
      this.w(tctx).icsrIntake.update({ where: { id: rec.id }, data: this.intakeData(rec) }),
    );
  }

  // ───────────────────────────── Cas ─────────────────────────────

  private caseOf(r: Prisma.IcsrCaseGetPayload<object>): CaseRecord {
    return clean({
      id: r.id as UUID,
      caseNumber: r.caseNumber,
      safetyReportId: r.safetyReportId,
      worldwideUid: r.worldwideUid,
      firstSender: r.firstSender as 1 | 2,
      status: r.status,
      reportType: r.reportType,
      sourceNature: r.sourceNature,
      initialReceiptAt: iso(r.initialReceiptAt) as IsoInstant,
      day0At: iso(r.day0At) as IsoInstant,
      isDomestic: r.isDomestic,
      occurrenceCountry: opt(r.occurrenceCountry),
      primarySourceCountry: opt(r.primarySourceCountry),
      isSerious: r.isSerious,
      isUnexpectedAnySuspect: r.isUnexpectedAnySuspect,
      isControlledSubstance: r.isControlledSubstance,
      licensorPartnerId: opt(r.licensorPartnerId) as UUID | undefined,
      cvAerNumber: opt(r.cvAerNumber),
      duplicateOfCaseId: opt(r.duplicateOfCaseId) as UUID | undefined,
      currentVersionId: opt(r.currentVersionId) as UUID | undefined,
      closedAt: iso(r.closedAt),
      closureReason: opt(r.closureReason),
      nullifiedAt: iso(r.nullifiedAt),
      createdAt: iso(r.createdAt) as IsoInstant,
      updatedAt: iso(r.updatedAt) as IsoInstant,
    }) as CaseRecord;
  }

  private caseData(rec: CaseRecord) {
    return {
      caseNumber: rec.caseNumber,
      safetyReportId: rec.safetyReportId,
      worldwideUid: rec.worldwideUid,
      firstSender: rec.firstSender,
      status: rec.status,
      reportType: rec.reportType,
      sourceNature: rec.sourceNature,
      initialReceiptAt: new Date(rec.initialReceiptAt),
      day0At: new Date(rec.day0At),
      isDomestic: rec.isDomestic,
      occurrenceCountry: rec.occurrenceCountry ?? null,
      primarySourceCountry: rec.primarySourceCountry ?? null,
      isSerious: rec.isSerious,
      isUnexpectedAnySuspect: rec.isUnexpectedAnySuspect,
      isControlledSubstance: rec.isControlledSubstance,
      licensorPartnerId: rec.licensorPartnerId ?? null,
      cvAerNumber: rec.cvAerNumber ?? null,
      duplicateOfCaseId: rec.duplicateOfCaseId ?? null,
      currentVersionId: rec.currentVersionId ?? null,
      closedAt: date(rec.closedAt),
      closureReason: rec.closureReason ?? null,
      nullifiedAt: date(rec.nullifiedAt),
      updatedAt: new Date(rec.updatedAt),
    };
  }

  async getCase(id: UUID) {
    const r = await this.r.icsrCase.findUnique({ where: { id } });
    return r ? this.caseOf(r) : undefined;
  }
  async listCases(filter: { status?: readonly string[]; limit?: number } = {}) {
    const rows = await this.r.icsrCase.findMany({
      where: {
        deletedAt: null,
        ...(filter.status?.length
          ? { status: { in: filter.status as Prisma.EnumCaseStatusFilter['in'] } }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: filter.limit ?? 200,
    });
    return rows.map((r) => this.caseOf(r));
  }
  async insertCase(tctx: TxRequestContext, rec: CaseRecord) {
    // La version courante est insérée après le cas : clé posée par `updateCase`.
    const { currentVersionId: _ignored, ...data } = this.caseData(rec);
    await this.guarded(() =>
      this.w(tctx).icsrCase.create({
        data: { id: rec.id, ...data, createdAt: new Date(rec.createdAt) },
      }),
    );
    if (rec.currentVersionId) await this.updateCase(tctx, rec);
  }
  async updateCase(tctx: TxRequestContext, rec: CaseRecord) {
    await this.guarded(() =>
      this.w(tctx).icsrCase.update({ where: { id: rec.id }, data: this.caseData(rec) }),
    );
  }

  // ───────────────────────────── Versions ─────────────────────────────

  private versionOf(r: Prisma.IcsrCaseVersionGetPayload<object>): VersionRecord {
    return clean({
      id: r.id as UUID,
      caseId: r.caseId as UUID,
      versionNo: r.versionNo,
      kind: r.kind,
      status: r.status,
      latestInfoAt: iso(r.latestInfoAt) as IsoInstant,
      significantNewInfo: r.significantNewInfo,
      day0At: iso(r.day0At),
      changeSummary: r.changeSummary,
      nullificationReason: opt(r.nullificationReason),
      meddraVersion: r.meddraVersion,
      rsiVersionId: opt(r.rsiVersionId) as UUID | undefined,
      snapshot: opt(r.snapshot) as unknown,
      snapshotSha256: opt(r.snapshotSha256),
      reviewSignatureId: opt(r.reviewSignatureId) as UUID | undefined,
      approvalSignatureId: opt(r.approvalSignatureId) as UUID | undefined,
      lockedAt: iso(r.lockedAt),
      createdById: r.createdById as UUID,
      createdAt: iso(r.createdAt) as IsoInstant,
    }) as VersionRecord;
  }

  private versionData(rec: VersionRecord) {
    return {
      caseId: rec.caseId,
      versionNo: rec.versionNo,
      kind: rec.kind,
      status: rec.status,
      latestInfoAt: new Date(rec.latestInfoAt),
      significantNewInfo: rec.significantNewInfo,
      day0At: date(rec.day0At),
      changeSummary: rec.changeSummary,
      nullificationReason: rec.nullificationReason ?? null,
      meddraVersion: rec.meddraVersion,
      rsiVersionId: rec.rsiVersionId ?? null,
      snapshot: json(rec.snapshot),
      snapshotSha256: rec.snapshotSha256 ?? null,
      reviewSignatureId: rec.reviewSignatureId ?? null,
      approvalSignatureId: rec.approvalSignatureId ?? null,
      lockedAt: date(rec.lockedAt),
      createdById: rec.createdById,
    };
  }

  async getVersion(caseId: UUID, versionNo: number) {
    const r = await this.r.icsrCaseVersion.findUnique({
      where: { caseId_versionNo: { caseId, versionNo } },
    });
    return r ? this.versionOf(r) : undefined;
  }
  async getVersionById(id: UUID) {
    const r = await this.r.icsrCaseVersion.findUnique({ where: { id } });
    return r ? this.versionOf(r) : undefined;
  }
  async listVersions(caseId: UUID) {
    const rows = await this.r.icsrCaseVersion.findMany({
      where: { caseId },
      orderBy: { versionNo: 'asc' },
    });
    return rows.map((r) => this.versionOf(r));
  }
  async insertVersion(tctx: TxRequestContext, rec: VersionRecord, sections: VersionSections) {
    if ((rec.kind === 'amendment') !== (rec.day0At === undefined)) {
      fail('VALIDATION', 'amendment_day0');
    }
    await this.guarded(() =>
      this.w(tctx).icsrCaseVersion.create({
        data: { id: rec.id, ...this.versionData(rec), createdAt: new Date(rec.createdAt) },
      }),
    );
    await this.writeSections(this.w(tctx), rec.id, sections);
  }
  async updateVersion(tctx: TxRequestContext, rec: VersionRecord) {
    if (rec.lockedAt && (!rec.snapshot || !rec.snapshotSha256 || rec.status !== 'locked')) {
      fail('VALIDATION', 'lock_requires_snapshot');
    }
    const cur = await this.w(tctx).icsrCaseVersion.findUnique({
      where: { id: rec.id },
      select: { lockedAt: true },
    });
    if (cur?.lockedAt) fail('LOCKED', 'version_locked', { versionId: rec.id });
    await this.guarded(
      () =>
        this.w(tctx).icsrCaseVersion.update({
          where: { id: rec.id },
          data: this.versionData(rec),
        }),
      { versionId: rec.id },
    );
  }

  // ───────────────────────────── Sections ─────────────────────────────

  async getSections(versionId: UUID): Promise<VersionSections> {
    const db = this.r;
    const where = { caseVersionId: versionId };
    const [
      reporters,
      patient,
      products,
      reactions,
      tests,
      causalities,
      narrative,
      literature,
      study,
      attachments,
      flags,
      expectedness,
      decisions,
    ] = await Promise.all([
      db.icsrReporter.findMany({ where, orderBy: { seq: 'asc' } }),
      db.icsrPatient.findUnique({
        where,
        include: { medicalHistory: true, pastDrugs: true, deathCauses: true },
      }),
      db.icsrProduct.findMany({
        where,
        orderBy: { seq: 'asc' },
        include: { dosages: true, indications: true },
      }),
      db.icsrReaction.findMany({ where, orderBy: { seq: 'asc' } }),
      db.icsrTest.findMany({ where }),
      db.icsrCausality.findMany({ where, include: { product: true, reaction: true } }),
      db.icsrNarrative.findUnique({ where }),
      db.icsrLiteratureRef.findMany({ where }),
      db.icsrStudy.findUnique({ where }),
      db.icsrAttachmentLink.findMany({ where }),
      db.icsrCaseFlag.findMany({ where }),
      db.icsrExpectedness.findMany({ where, include: { product: true, reaction: true } }),
      db.icsrReportabilityDecision.findMany({ where, orderBy: { decidedAt: 'asc' } }),
    ]);
    const s = emptySections();
    const term = (v: string | null, llt: number | null): CodedTerm | undefined =>
      v && llt !== null ? { meddraVersion: v, lltCode: llt } : undefined;
    s.reporters = reporters.map((r) =>
      clean({
        id: r.id as UUID,
        seq: r.seq,
        title: bytes(r.title),
        givenName: bytes(r.givenName),
        familyName: bytes(r.familyName),
        nameHmac: opt(r.nameHmac),
        organisation: opt(r.organisation),
        department: opt(r.department),
        street: bytes(r.street),
        city: opt(r.city),
        province: opt(r.province),
        postcode: bytes(r.postcode),
        phone: bytes(r.phone),
        email: bytes(r.email),
        country: opt(r.country),
        qualification: r.qualification,
        isPrimaryForRegulatory: r.isPrimaryForRegulatory,
        consentToContact: opt(r.consentToContact),
        preferredLanguage: opt(r.preferredLanguage),
      }),
    );
    if (patient) {
      s.patient = clean({
        id: patient.id as UUID,
        initials: bytes(patient.initials),
        initialsHmac: opt(patient.initialsHmac),
        recordNumbers: bytes(patient.recordNumbers),
        hasRecordNumber: patient.hasRecordNumber,
        birthDate: bytes(patient.birthDate),
        birthDateHmac: opt(patient.birthDateHmac),
        ageAtOnset:
          patient.ageAtOnsetValue !== null && patient.ageAtOnsetUnit
            ? { value: Number(patient.ageAtOnsetValue), unit: patient.ageAtOnsetUnit }
            : undefined,
        gestationAtOnset: opt(patient.gestationAtOnset) as
          | { value: number; unit: string }
          | undefined,
        ageGroup: opt(patient.ageGroup),
        weightKg: num(patient.weightKg),
        heightCm: num(patient.heightCm),
        sex: patient.sex,
        lastMenstrualDate: bytes(patient.lastMenstrualDate),
        medicalHistoryText: opt(patient.medicalHistoryText),
        concomitantTherapies: opt(patient.concomitantTherapies),
        deathDate: bytes(patient.deathDate),
        autopsyDone: opt(patient.autopsyDone),
        parent: bytes(patient.parent),
        medicalHistory: patient.medicalHistory.map((h) =>
          clean({
            term: { meddraVersion: h.meddraVersion, lltCode: h.lltCode },
            startDate: opt(h.startDate),
            continuing: opt(h.continuing),
            endDate: opt(h.endDate),
            comments: opt(h.comments),
            familyHistory: h.familyHistory,
          }),
        ),
        pastDrugs: patient.pastDrugs.map((d) =>
          clean({
            nameAsReported: d.nameAsReported,
            startDate: opt(d.startDate),
            endDate: opt(d.endDate),
            indication: term(d.meddraVersion, d.indicationLlt),
            reaction: term(d.meddraVersion, d.reactionLlt),
          }),
        ),
        deathCauses: patient.deathCauses.map((d) =>
          clean({
            kind: d.kind as 'reported' | 'autopsy',
            term: { meddraVersion: d.meddraVersion, lltCode: d.lltCode },
            freeText: opt(d.freeText),
          }),
        ),
      });
    }
    s.products = products.map((p) =>
      clean({
        id: p.id as UUID,
        seq: p.seq,
        role: p.role,
        isBiomedProduct: p.isBiomedProduct,
        productPresentationId: opt(p.productPresentationId) as UUID | undefined,
        productId: opt(p.productId) as UUID | undefined,
        nameAsReported: p.nameAsReported,
        substances: (p.substances ?? []) as VersionSections['products'][number]['substances'],
        countryObtained: opt(p.countryObtained),
        authorisationNumber: opt(p.authorisationNumber),
        authorisationCountry: opt(p.authorisationCountry),
        mahName: opt(p.mahName),
        cumulativeDose: opt(p.cumulativeDose) as { value: number; unit: string } | undefined,
        gestationAtExposure: opt(p.gestationAtExposure) as
          | { value: number; unit: string }
          | undefined,
        actionTaken: opt(p.actionTaken),
        additionalInfoCodes: p.additionalInfoCodes,
        additionalInfoText: opt(p.additionalInfoText),
        dosages: p.dosages.map((d) =>
          clean({
            doseValue: num(d.doseValue),
            doseUnit: opt(d.doseUnit),
            numberOfUnits: opt(d.numberOfUnits),
            intervalValue: num(d.intervalValue),
            intervalUnit: opt(d.intervalUnit),
            startDate: opt(d.startDate),
            endDate: opt(d.endDate),
            batchLot: opt(d.batchLot),
            dosageText: opt(d.dosageText),
            doseFormText: opt(d.doseFormText),
            doseFormTermId: opt(d.doseFormTermId),
            doseFormTermIdVer: opt(d.doseFormTermIdVer),
            routeText: opt(d.routeText),
            routeTermId: opt(d.routeTermId),
            routeTermIdVer: opt(d.routeTermIdVer),
            parentRouteTermId: opt(d.parentRouteTermId),
          }),
        ),
        indications: p.indications.map((i) =>
          clean({ asReported: opt(i.asReported), term: term(i.meddraVersion, i.lltCode) }),
        ),
      }),
    );
    s.reactions = reactions.map((r) =>
      clean({
        id: r.id as UUID,
        seq: r.seq,
        verbatim: r.verbatim,
        verbatimLanguage: r.verbatimLanguage,
        translation: opt(r.translation),
        meddraVersion: r.meddraVersion,
        lltCode: r.lltCode,
        ptCode: r.ptCode,
        primarySocCode: r.primarySocCode,
        termHighlighted: opt(r.termHighlighted),
        seriousDeath: r.seriousDeath,
        seriousLifeThreat: r.seriousLifeThreat,
        seriousHospital: r.seriousHospital,
        seriousDisability: r.seriousDisability,
        seriousCongenital: r.seriousCongenital,
        seriousOtherMedical: r.seriousOtherMedical,
        seriousnessSource: r.seriousnessSource as 'reporter' | 'company' | 'both',
        startDate: opt(r.startDate),
        endDate: opt(r.endDate),
        duration: opt(r.duration) as { value: number; unit: string } | undefined,
        outcome: r.outcome,
        medicallyConfirmed: opt(r.medicallyConfirmed),
        country: opt(r.country),
      }),
    );
    s.tests = tests.map((t) =>
      clean({
        date: opt(t.testDate),
        name: opt(t.testNameFree),
        term: term(t.meddraVersion, t.lltCode),
        resultCode: opt(t.resultCode),
        resultValue: opt(t.resultValue),
        resultUnit: opt(t.resultUnit),
        normalLow: opt(t.normalLow),
        normalHigh: opt(t.normalHigh),
        comments: opt(t.comments),
        moreInformationAvailable: opt(t.moreInfo),
      }),
    );
    s.causalities = causalities.map((c) =>
      clean({
        productSeq: c.product.seq,
        reactionSeq: c.reaction.seq,
        source: c.source as 'reporter' | 'company' | 'regulator',
        method: c.method,
        result: c.result,
        reasonablePossibility: c.reasonablePossibility,
        onsetFromStart: opt(c.onsetFromStart) as { value: number; unit: string } | undefined,
        onsetFromLastDose: opt(c.onsetFromLastDose) as { value: number; unit: string } | undefined,
        rechallenge: opt(c.rechallenge),
        dechallenge: opt(c.dechallenge) as 'positive' | 'negative' | 'unknown' | 'na' | undefined,
        assessedById: opt(c.assessedById) as UUID | undefined,
        assessedAt: iso(c.assessedAt),
      }),
    );
    if (narrative) {
      s.narrative = clean({
        documentVersionId: opt(narrative.documentVersionId) as UUID | undefined,
        narrativeEn: narrative.narrativeEn,
        narrativeFr: opt(narrative.narrativeFr),
        reporterComments: opt(narrative.reporterComments),
        senderDiagnosis: (narrative.senderDiagnosis ?? []) as unknown as CodedTerm[],
        senderComments: opt(narrative.senderComments),
      });
    }
    s.literatureRefs = literature.map((l) =>
      clean({
        citation: l.citation,
        doi: opt(l.doi),
        m3ArticleId: opt(l.m3ArticleId) as UUID | undefined,
        attachmentId: opt(l.attachmentId) as UUID | undefined,
      }),
    );
    if (study) {
      s.study = clean({
        registrations: (study.registrations ?? []) as { number: string; country: string }[],
        studyName: opt(study.studyName),
        sponsorStudyNo: opt(study.sponsorStudyNo),
        studyTypeCode: opt(study.studyTypeCode),
        programType: opt(study.programType) as 'psp' | 'market_research' | 'nis' | undefined,
      });
    }
    s.attachments = attachments.map((a) => ({
      attachmentId: a.attachmentId as UUID,
      documentTitle: a.documentTitle,
      includeInE2b: a.includeInE2b,
    }));
    s.flags = flags.map((f) =>
      clean({ situation: f.situation, m4NotifiedAt: iso(f.m4NotifiedAt) }),
    );
    s.expectedness = expectedness.map((e) =>
      clean({
        productSeq: e.product.seq,
        reactionSeq: e.reaction.seq,
        rsiId: e.rsiId as UUID,
        systemProposal: e.systemProposal,
        expected: e.expected,
        rationale: opt(e.rationale),
        assessedById: e.assessedById as UUID,
        assessedAt: iso(e.assessedAt) as IsoInstant,
      }),
    );
    s.decisions = decisions.map((d) =>
      clean({
        id: d.id as UUID,
        destination: d.destination,
        partnerId: opt(d.partnerId) as UUID | undefined,
        required: d.required,
        ruleCode: opt(d.ruleCode),
        ruleSetVersion: d.ruleSetVersion,
        rationale: d.rationale,
        deadlineId: opt(d.deadlineId) as UUID | undefined,
        decidedById: d.decidedById as UUID,
        decidedAt: iso(d.decidedAt) as IsoInstant,
      }),
    );
    return s;
  }

  async saveSections(tctx: TxRequestContext, versionId: UUID, sections: VersionSections) {
    if (sections.reporters.filter((r) => r.isPrimaryForRegulatory).length > 1) {
      fail('VALIDATION', 'primary_reporter_unique');
    }
    const db = this.w(tctx);
    const v = await db.icsrCaseVersion.findUnique({
      where: { id: versionId },
      select: { lockedAt: true },
    });
    if (v?.lockedAt) fail('LOCKED', 'version_locked', { versionId });
    await this.guarded(() => this.clearSections(db, versionId), { versionId });
    await this.guarded(() => this.writeSections(db, versionId, sections), { versionId });
  }

  /**
   * Supprime les lignes de sections d'une version **brouillon** (sauf les décisions) avant leur
   * réécriture : ce ne sont pas des enregistrements réglementés figés (copie à l'écriture ; une
   * version verrouillée est immuable en base), et chaque modification est auditée avant/après par
   * le service des cas (`sectionsAudit`).
   */
  /* eslint-disable no-restricted-syntax -- réécriture d'une version brouillon, auditée (voir ci-dessus) */
  private async clearSections(db: Db, versionId: UUID): Promise<void> {
    const where = { caseVersionId: versionId };
    await db.icsrCausality.deleteMany({ where });
    await db.icsrExpectedness.deleteMany({ where });
    const products = await db.icsrProduct.findMany({ where, select: { id: true } });
    const productIds = products.map((p) => p.id);
    await db.icsrDosage.deleteMany({ where: { productId: { in: productIds } } });
    await db.icsrIndication.deleteMany({ where: { productId: { in: productIds } } });
    await db.icsrProduct.deleteMany({ where });
    const patient = await db.icsrPatient.findUnique({ where, select: { id: true } });
    if (patient) {
      await db.icsrMedicalHistory.deleteMany({ where: { patientId: patient.id } });
      await db.icsrPastDrug.deleteMany({ where: { patientId: patient.id } });
      await db.icsrDeathCause.deleteMany({ where: { patientId: patient.id } });
      await db.icsrPatient.delete({ where: { id: patient.id } });
    }
    await db.icsrReporter.deleteMany({ where });
    await db.icsrReaction.deleteMany({ where });
    await db.icsrTest.deleteMany({ where });
    await db.icsrNarrative.deleteMany({ where });
    await db.icsrLiteratureRef.deleteMany({ where });
    await db.icsrStudy.deleteMany({ where });
    await db.icsrAttachmentLink.deleteMany({ where });
    await db.icsrCaseFlag.deleteMany({ where });
  }
  /* eslint-enable no-restricted-syntax */

  private async writeSections(db: Db, versionId: UUID, s: VersionSections): Promise<void> {
    const caseVersionId = versionId;
    for (const r of s.reporters) {
      await db.icsrReporter.create({
        data: {
          caseVersionId,
          seq: r.seq,
          title: buf(r.title),
          givenName: buf(r.givenName),
          familyName: buf(r.familyName),
          nameHmac: r.nameHmac ?? null,
          organisation: r.organisation ?? null,
          department: r.department ?? null,
          street: buf(r.street),
          city: r.city ?? null,
          province: r.province ?? null,
          postcode: buf(r.postcode),
          phone: buf(r.phone),
          email: buf(r.email),
          country: r.country ?? null,
          qualification: r.qualification,
          isPrimaryForRegulatory: r.isPrimaryForRegulatory,
          consentToContact: r.consentToContact ?? null,
          preferredLanguage: r.preferredLanguage ?? null,
        },
      });
    }
    const p = s.patient;
    if (p) {
      await db.icsrPatient.create({
        data: {
          caseVersionId,
          initials: buf(p.initials),
          initialsHmac: p.initialsHmac ?? null,
          recordNumbers: buf(p.recordNumbers),
          hasRecordNumber: p.hasRecordNumber,
          birthDate: buf(p.birthDate),
          birthDateHmac: p.birthDateHmac ?? null,
          ageAtOnsetValue: p.ageAtOnset ? new Prisma.Decimal(p.ageAtOnset.value) : null,
          ageAtOnsetUnit: p.ageAtOnset?.unit ?? null,
          gestationAtOnset: json(p.gestationAtOnset),
          ageGroup: p.ageGroup ?? null,
          weightKg: p.weightKg !== undefined ? new Prisma.Decimal(p.weightKg) : null,
          heightCm: p.heightCm !== undefined ? new Prisma.Decimal(p.heightCm) : null,
          sex: p.sex,
          lastMenstrualDate: buf(p.lastMenstrualDate),
          medicalHistoryText: p.medicalHistoryText ?? null,
          concomitantTherapies: p.concomitantTherapies ?? null,
          deathDate: buf(p.deathDate),
          autopsyDone: p.autopsyDone ?? null,
          parent: buf(p.parent),
          medicalHistory: {
            create: p.medicalHistory.map((h) => ({
              meddraVersion: h.term.meddraVersion,
              lltCode: h.term.lltCode,
              startDate: h.startDate ?? null,
              continuing: h.continuing ?? null,
              endDate: h.endDate ?? null,
              comments: h.comments ?? null,
              familyHistory: h.familyHistory,
            })),
          },
          pastDrugs: {
            create: p.pastDrugs.map((d) => ({
              nameAsReported: d.nameAsReported,
              startDate: d.startDate ?? null,
              endDate: d.endDate ?? null,
              indicationLlt: d.indication?.lltCode ?? null,
              reactionLlt: d.reaction?.lltCode ?? null,
              meddraVersion: d.indication?.meddraVersion ?? d.reaction?.meddraVersion ?? null,
            })),
          },
          deathCauses: {
            create: p.deathCauses.map((d) => ({
              kind: d.kind,
              meddraVersion: d.term.meddraVersion,
              lltCode: d.term.lltCode,
              freeText: d.freeText ?? null,
            })),
          },
        },
      });
    }
    const productIds = new Map<number, string>();
    for (const pr of s.products) {
      const row = await db.icsrProduct.create({
        data: {
          caseVersionId,
          seq: pr.seq,
          role: pr.role,
          isBiomedProduct: pr.isBiomedProduct,
          productPresentationId: pr.productPresentationId ?? null,
          productId: pr.productId ?? null,
          nameAsReported: pr.nameAsReported,
          substances: pr.substances as Prisma.InputJsonValue,
          countryObtained: pr.countryObtained ?? null,
          authorisationNumber: pr.authorisationNumber ?? null,
          authorisationCountry: pr.authorisationCountry ?? null,
          mahName: pr.mahName ?? null,
          cumulativeDose: json(pr.cumulativeDose),
          gestationAtExposure: json(pr.gestationAtExposure),
          actionTaken: pr.actionTaken ?? null,
          additionalInfoCodes: pr.additionalInfoCodes,
          additionalInfoText: pr.additionalInfoText ?? null,
          dosages: {
            create: pr.dosages.map((d) => ({
              doseValue: d.doseValue !== undefined ? new Prisma.Decimal(d.doseValue) : null,
              doseUnit: d.doseUnit ?? null,
              numberOfUnits: d.numberOfUnits ?? null,
              intervalValue:
                d.intervalValue !== undefined ? new Prisma.Decimal(d.intervalValue) : null,
              intervalUnit: d.intervalUnit ?? null,
              startDate: d.startDate ?? null,
              endDate: d.endDate ?? null,
              batchLot: d.batchLot ?? null,
              dosageText: d.dosageText ?? null,
              doseFormText: d.doseFormText ?? null,
              doseFormTermId: d.doseFormTermId ?? null,
              doseFormTermIdVer: d.doseFormTermIdVer ?? null,
              routeText: d.routeText ?? null,
              routeTermId: d.routeTermId ?? null,
              routeTermIdVer: d.routeTermIdVer ?? null,
              parentRouteTermId: d.parentRouteTermId ?? null,
            })),
          },
          indications: {
            create: pr.indications.map((i) => ({
              asReported: i.asReported ?? null,
              meddraVersion: i.term?.meddraVersion ?? null,
              lltCode: i.term?.lltCode ?? null,
            })),
          },
        },
        select: { id: true },
      });
      productIds.set(pr.seq, row.id);
    }
    const reactionIds = new Map<number, string>();
    for (const r of s.reactions) {
      const row = await db.icsrReaction.create({
        data: {
          caseVersionId,
          seq: r.seq,
          verbatim: r.verbatim,
          verbatimLanguage: r.verbatimLanguage,
          translation: r.translation ?? null,
          meddraVersion: r.meddraVersion,
          lltCode: r.lltCode,
          ptCode: r.ptCode,
          primarySocCode: r.primarySocCode,
          termHighlighted: r.termHighlighted ?? null,
          seriousDeath: r.seriousDeath,
          seriousLifeThreat: r.seriousLifeThreat,
          seriousHospital: r.seriousHospital,
          seriousDisability: r.seriousDisability,
          seriousCongenital: r.seriousCongenital,
          seriousOtherMedical: r.seriousOtherMedical,
          seriousnessSource: r.seriousnessSource,
          startDate: r.startDate ?? null,
          endDate: r.endDate ?? null,
          duration: json(r.duration),
          outcome: r.outcome,
          medicallyConfirmed: r.medicallyConfirmed ?? null,
          country: r.country ?? null,
        },
        select: { id: true },
      });
      reactionIds.set(r.seq, row.id);
    }
    const pair = (productSeq: number, reactionSeq: number) => {
      const productId = productIds.get(productSeq);
      const reactionId = reactionIds.get(reactionSeq);
      if (!productId || !reactionId) {
        fail('VALIDATION', 'unknown_product_or_reaction', { productSeq, reactionSeq });
      }
      return { productId, reactionId };
    };
    for (const t of s.tests) {
      const x = t as Record<string, unknown>;
      const tm = x.term as CodedTerm | undefined;
      await db.icsrTest.create({
        data: {
          caseVersionId,
          testDate: (x.date as string | undefined) ?? null,
          meddraVersion: tm?.meddraVersion ?? null,
          lltCode: tm?.lltCode ?? null,
          testNameFree: (x.name as string | undefined) ?? null,
          resultCode: (x.resultCode as number | undefined) ?? null,
          resultValue: x.resultValue !== undefined ? String(x.resultValue) : null,
          resultUnit: (x.resultUnit as string | undefined) ?? null,
          normalLow: (x.normalLow as string | undefined) ?? null,
          normalHigh: (x.normalHigh as string | undefined) ?? null,
          comments: (x.comments as string | undefined) ?? null,
          moreInfo: (x.moreInformationAvailable as boolean | undefined) ?? null,
        },
      });
    }
    for (const c of s.causalities) {
      await db.icsrCausality.create({
        data: {
          caseVersionId,
          ...pair(c.productSeq, c.reactionSeq),
          source: c.source,
          method: c.method,
          result: c.result,
          reasonablePossibility: c.reasonablePossibility,
          onsetFromStart: json(c.onsetFromStart),
          onsetFromLastDose: json(c.onsetFromLastDose),
          rechallenge: c.rechallenge ?? null,
          dechallenge: c.dechallenge ?? null,
          assessedById: c.assessedById ?? null,
          assessedAt: date(c.assessedAt),
        },
      });
    }
    if (s.narrative) {
      await db.icsrNarrative.create({
        data: {
          caseVersionId,
          documentVersionId: s.narrative.documentVersionId ?? null,
          narrativeEn: s.narrative.narrativeEn,
          narrativeFr: s.narrative.narrativeFr ?? null,
          reporterComments: s.narrative.reporterComments ?? null,
          senderDiagnosis: s.narrative.senderDiagnosis as unknown as Prisma.InputJsonValue,
          senderComments: s.narrative.senderComments ?? null,
        },
      });
    }
    for (const l of s.literatureRefs) {
      await db.icsrLiteratureRef.create({
        data: {
          caseVersionId,
          citation: l.citation,
          doi: l.doi ?? null,
          m3ArticleId: l.m3ArticleId ?? null,
          attachmentId: l.attachmentId ?? null,
        },
      });
    }
    if (s.study) {
      await db.icsrStudy.create({
        data: {
          caseVersionId,
          registrations: s.study.registrations as Prisma.InputJsonValue,
          studyName: s.study.studyName ?? null,
          sponsorStudyNo: s.study.sponsorStudyNo ?? null,
          studyTypeCode: s.study.studyTypeCode ?? null,
          programType: s.study.programType ?? null,
        },
      });
    }
    for (const a of s.attachments) {
      await db.icsrAttachmentLink.create({
        data: {
          caseVersionId,
          attachmentId: a.attachmentId,
          documentTitle: a.documentTitle,
          includeInE2b: a.includeInE2b,
        },
      });
    }
    for (const f of s.flags) {
      await db.icsrCaseFlag.create({
        data: { caseVersionId, situation: f.situation, m4NotifiedAt: date(f.m4NotifiedAt) },
      });
    }
    for (const e of s.expectedness) {
      await db.icsrExpectedness.create({
        data: {
          caseVersionId,
          ...pair(e.productSeq, e.reactionSeq),
          rsiId: e.rsiId,
          systemProposal: e.systemProposal,
          expected: e.expected,
          rationale: e.rationale ?? null,
          assessedById: e.assessedById,
          assessedAt: new Date(e.assessedAt),
        },
      });
    }
    for (const d of s.decisions) {
      const data = {
        destination: d.destination,
        partnerId: d.partnerId ?? null,
        required: d.required,
        ruleCode: d.ruleCode ?? null,
        ruleSetVersion: d.ruleSetVersion,
        rationale: d.rationale,
        deadlineId: d.deadlineId ?? null,
        decidedById: d.decidedById,
        decidedAt: new Date(d.decidedAt),
      };
      await db.icsrReportabilityDecision.upsert({
        where: { id: d.id },
        create: { id: d.id, caseVersionId, ...data },
        update: data,
      });
    }
  }

  // ───────────────────────────── RSI et ententes ─────────────────────────────

  private rsiOf(
    r: Prisma.IcsrReferenceSafetyInfoGetPayload<{ include: { terms: true } }>,
  ): RsiRecord {
    return clean({
      id: r.id as UUID,
      productId: r.productId as UUID,
      documentVersionId: r.documentVersionId as UUID,
      effectiveFrom: iso(r.effectiveFrom) as IsoInstant,
      effectiveTo: iso(r.effectiveTo),
      meddraVersion: r.meddraVersion,
      status: r.status as RsiRecord['status'],
      approvedSignatureId: opt(r.approvedSignatureId) as UUID | undefined,
      activatedAt: iso(r.activatedAt),
      createdAt: iso(r.createdAt) as IsoInstant,
      terms: r.terms
        .map((t) =>
          clean({ ptCode: t.ptCode, qualifier: opt(t.qualifier), fatalListed: t.fatalListed }),
        )
        .sort((a, b) => a.ptCode - b.ptCode),
    }) as RsiRecord;
  }

  async getRsi(id: UUID) {
    const r = await this.r.icsrReferenceSafetyInfo.findUnique({
      where: { id },
      include: { terms: true },
    });
    return r ? this.rsiOf(r) : undefined;
  }
  async listRsi(productId: UUID) {
    const rows = await this.r.icsrReferenceSafetyInfo.findMany({
      where: { productId },
      include: { terms: true },
      orderBy: { effectiveFrom: 'asc' },
    });
    return rows.map((r) => this.rsiOf(r));
  }
  async saveRsi(tctx: TxRequestContext, rec: RsiRecord) {
    const db = this.w(tctx);
    const prev = await db.icsrReferenceSafetyInfo.findUnique({
      where: { id: rec.id },
      include: { terms: true },
    });
    if (prev && prev.status !== 'draft') {
      const before = JSON.stringify(this.rsiOf(prev).terms);
      const after = JSON.stringify(
        rec.terms
          .map((t) =>
            clean({ ptCode: t.ptCode, qualifier: t.qualifier, fatalListed: t.fatalListed }),
          )
          .sort((a, b) => a.ptCode - b.ptCode),
      );
      if (before !== after) fail('INVALID_STATE', 'rsi_terms_frozen', { rsiId: rec.id });
    }
    const data = {
      productId: rec.productId,
      documentVersionId: rec.documentVersionId,
      effectiveFrom: new Date(rec.effectiveFrom),
      effectiveTo: date(rec.effectiveTo),
      meddraVersion: rec.meddraVersion,
      status: rec.status,
      approvedSignatureId: rec.approvedSignatureId ?? null,
      activatedAt: date(rec.activatedAt),
    };
    await this.guarded(async () => {
      if (!prev) {
        await db.icsrReferenceSafetyInfo.create({
          data: { id: rec.id, ...data, createdAt: new Date(rec.createdAt) },
        });
      }
      if (!prev || prev.status === 'draft') {
        // Termes écrits tant que la RSI est un brouillon (figés à l'activation par la base).
        // eslint-disable-next-line no-restricted-syntax -- termes d'une RSI brouillon (audités par le service des RSI)
        await db.icsrRsiTerm.deleteMany({ where: { rsiId: rec.id } });
        for (const t of rec.terms) {
          await db.icsrRsiTerm.create({
            data: {
              rsiId: rec.id,
              ptCode: t.ptCode,
              qualifier: t.qualifier ?? null,
              fatalListed: t.fatalListed,
            },
          });
        }
      }
      if (prev) await db.icsrReferenceSafetyInfo.update({ where: { id: rec.id }, data });
    });
  }

  async listSdeaTerms(partnerId: UUID) {
    const rows = await this.r.icsrSdeaTerms.findMany({
      where: { partnerId },
      orderBy: { effectiveFrom: 'asc' },
    });
    return rows.map(
      (r) =>
        clean({
          id: r.id as UUID,
          partnerId: r.partnerId as UUID,
          agreementDocumentId: r.agreementDocumentId as UUID,
          effectiveFrom: iso(r.effectiveFrom) as IsoInstant,
          effectiveTo: iso(r.effectiveTo),
          productIds: r.productIds as UUID[],
          inboundSeriousDays: r.inboundSeriousDays,
          inboundNonSeriousDays: r.inboundNonSeriousDays,
          outboundSeriousDays: r.outboundSeriousDays,
          outboundNonSeriousDays: r.outboundNonSeriousDays,
          dayType: r.dayType as SdeaTermsRecord['dayType'],
          exchangeFormat: r.exchangeFormat as SdeaTermsRecord['exchangeFormat'],
          literatureOwner: r.literatureOwner as SdeaTermsRecord['literatureOwner'],
          foreignCasesScope: r.foreignCasesScope,
          reconciliationFrequency:
            r.reconciliationFrequency as SdeaTermsRecord['reconciliationFrequency'],
        }) as SdeaTermsRecord,
    );
  }
  async saveSdeaTerms(tctx: TxRequestContext, rec: SdeaTermsRecord) {
    const data = {
      partnerId: rec.partnerId,
      agreementDocumentId: rec.agreementDocumentId,
      effectiveFrom: new Date(rec.effectiveFrom),
      effectiveTo: date(rec.effectiveTo),
      productIds: rec.productIds,
      inboundSeriousDays: rec.inboundSeriousDays,
      inboundNonSeriousDays: rec.inboundNonSeriousDays,
      outboundSeriousDays: rec.outboundSeriousDays,
      outboundNonSeriousDays: rec.outboundNonSeriousDays,
      dayType: rec.dayType,
      exchangeFormat: rec.exchangeFormat,
      literatureOwner: rec.literatureOwner,
      foreignCasesScope: rec.foreignCasesScope,
      reconciliationFrequency: rec.reconciliationFrequency,
    };
    await this.guarded(() =>
      this.w(tctx).icsrSdeaTerms.upsert({
        where: { id: rec.id },
        create: { id: rec.id, ...data },
        update: data,
      }),
    );
  }
}
