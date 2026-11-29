/**
 * Dépôt de M1 (port) et implémentation en mémoire. L'implémentation en mémoire respecte les mêmes
 * invariants que la base (migrations m1) : version verrouillée immuable (sections comprises),
 * aucune suppression, numéros uniques, une seule version courante ; les écritures d'une
 * transaction annulée sont restaurées (crochet `onRollback`).
 *
 * L'implémentation Prisma (`PrismaIcsrRepository`) relève de l'intégration dans `apps/api`
 * (coquille M0-09 et client Prisma partagé) : elle traduit ces opérations vers les tables
 * `icsr_*` dans la transaction `ctx.tx`.
 *
 * @packageDocumentation
 */
import type { TxClient, TxRequestContext, UUID } from '@biovigil/contracts';
import { fail } from '../common/platform.js';
import {
  emptySections,
  type CaseRecord,
  type IntakeRecord,
  type RsiRecord,
  type SdeaTermsRecord,
  type VersionRecord,
  type VersionSections,
} from './model.js';

/** Port du dépôt de M1. Toutes les écritures reçoivent le contexte transactionnel. */
export interface IcsrRepository {
  getIntake(id: UUID): Promise<IntakeRecord | undefined>;
  findIntakeByExternalRef(type: string, ref: string): Promise<IntakeRecord | undefined>;
  listIntakesForCase(caseId: UUID): Promise<IntakeRecord[]>;
  /** Réceptions, les plus récentes d'abord (boîte de réception PV, §9.2). */
  listIntakes(filter?: {
    status?: readonly string[];
    channel?: readonly string[];
    limit?: number;
  }): Promise<IntakeRecord[]>;
  insertIntake(tctx: TxRequestContext, rec: IntakeRecord): Promise<void>;
  updateIntake(tctx: TxRequestContext, rec: IntakeRecord): Promise<void>;

  getCase(id: UUID): Promise<CaseRecord | undefined>;
  /** Cas, les plus récents d'abord (liste du poste de travail, sans PII). */
  listCases(filter?: { status?: readonly string[]; limit?: number }): Promise<CaseRecord[]>;
  insertCase(tctx: TxRequestContext, rec: CaseRecord): Promise<void>;
  updateCase(tctx: TxRequestContext, rec: CaseRecord): Promise<void>;

  getVersion(caseId: UUID, versionNo: number): Promise<VersionRecord | undefined>;
  getVersionById(id: UUID): Promise<VersionRecord | undefined>;
  listVersions(caseId: UUID): Promise<VersionRecord[]>;
  insertVersion(
    tctx: TxRequestContext,
    rec: VersionRecord,
    sections: VersionSections,
  ): Promise<void>;
  updateVersion(tctx: TxRequestContext, rec: VersionRecord): Promise<void>;
  getSections(versionId: UUID): Promise<VersionSections>;
  saveSections(tctx: TxRequestContext, versionId: UUID, sections: VersionSections): Promise<void>;

  getRsi(id: UUID): Promise<RsiRecord | undefined>;
  listRsi(productId: UUID): Promise<RsiRecord[]>;
  saveRsi(tctx: TxRequestContext, rec: RsiRecord): Promise<void>;

  listSdeaTerms(partnerId: UUID): Promise<SdeaTermsRecord[]>;
  saveSdeaTerms(tctx: TxRequestContext, rec: SdeaTermsRecord): Promise<void>;
}

const clone = <T>(v: T): T => structuredClone(v);

interface State {
  intakes: Map<UUID, IntakeRecord>;
  cases: Map<UUID, CaseRecord>;
  versions: Map<UUID, VersionRecord>;
  sections: Map<UUID, VersionSections>;
  rsi: Map<UUID, RsiRecord>;
  sdea: Map<UUID, SdeaTermsRecord>;
}

/** Dépôt en mémoire (tests et simulateurs). */
export class InMemoryIcsrRepository implements IcsrRepository {
  private s: State = {
    intakes: new Map(),
    cases: new Map(),
    versions: new Map(),
    sections: new Map(),
    rsi: new Map(),
    sdea: new Map(),
  };
  private readonly snapshotted = new WeakSet<object>();

  /**
   * @param onRollback crochet d'annulation de la transaction (ex. `InMemoryTransactions.onRollback`)
   */
  constructor(private readonly onRollback?: (tx: TxClient, fn: () => void) => void) {}

  /** Première écriture d'une transaction : instantané de l'état, restauré si elle est annulée. */
  private stage(tctx: TxRequestContext): void {
    const tx = tctx.tx as unknown as object;
    if (!this.onRollback || this.snapshotted.has(tx)) return;
    this.snapshotted.add(tx);
    const before = clone(this.s);
    this.onRollback(tctx.tx, () => {
      this.s = before;
    });
  }

  private assertUnlocked(versionId: UUID): void {
    if (this.s.versions.get(versionId)?.lockedAt) {
      fail('LOCKED', 'version_locked', { versionId });
    }
  }

  async getIntake(id: UUID) {
    const r = this.s.intakes.get(id);
    return r && clone(r);
  }
  async findIntakeByExternalRef(type: string, ref: string) {
    const r = [...this.s.intakes.values()].find(
      (i) => i.externalRefType === type && i.externalRef === ref,
    );
    return r && clone(r);
  }
  async listIntakesForCase(caseId: UUID) {
    return [...this.s.intakes.values()].filter((i) => i.caseId === caseId).map(clone);
  }
  async listIntakes(
    filter: { status?: readonly string[]; channel?: readonly string[]; limit?: number } = {},
  ) {
    return [...this.s.intakes.values()]
      .filter((i) => !filter.status?.length || filter.status.includes(i.status))
      .filter((i) => !filter.channel?.length || filter.channel.includes(i.channel))
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
      .slice(0, filter.limit ?? 200)
      .map(clone);
  }
  async insertIntake(tctx: TxRequestContext, rec: IntakeRecord) {
    this.stage(tctx);
    if ([...this.s.intakes.values()].some((i) => i.intakeNumber === rec.intakeNumber)) {
      fail('CONFLICT', 'intake_number_taken');
    }
    this.s.intakes.set(rec.id, clone(rec));
  }
  async updateIntake(tctx: TxRequestContext, rec: IntakeRecord) {
    this.stage(tctx);
    if (!this.s.intakes.has(rec.id)) fail('NOT_FOUND', 'intake_not_found', { intakeId: rec.id });
    this.s.intakes.set(rec.id, clone(rec));
  }

  async getCase(id: UUID) {
    const r = this.s.cases.get(id);
    return r && clone(r);
  }
  async listCases(filter: { status?: readonly string[]; limit?: number } = {}) {
    return [...this.s.cases.values()]
      .filter((c) => !filter.status?.length || filter.status.includes(c.status))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, filter.limit ?? 200)
      .map(clone);
  }
  async insertCase(tctx: TxRequestContext, rec: CaseRecord) {
    this.stage(tctx);
    for (const c of this.s.cases.values()) {
      if (c.caseNumber === rec.caseNumber || c.safetyReportId === rec.safetyReportId) {
        fail('CONFLICT', 'case_number_taken');
      }
    }
    this.s.cases.set(rec.id, clone(rec));
  }
  async updateCase(tctx: TxRequestContext, rec: CaseRecord) {
    this.stage(tctx);
    if (!this.s.cases.has(rec.id)) fail('NOT_FOUND', 'case_not_found', { caseId: rec.id });
    this.s.cases.set(rec.id, clone(rec));
  }

  async getVersion(caseId: UUID, versionNo: number) {
    const r = [...this.s.versions.values()].find(
      (v) => v.caseId === caseId && v.versionNo === versionNo,
    );
    return r && clone(r);
  }
  async getVersionById(id: UUID) {
    const r = this.s.versions.get(id);
    return r && clone(r);
  }
  async listVersions(caseId: UUID) {
    return [...this.s.versions.values()]
      .filter((v) => v.caseId === caseId)
      .sort((a, b) => a.versionNo - b.versionNo)
      .map(clone);
  }
  async insertVersion(tctx: TxRequestContext, rec: VersionRecord, sections: VersionSections) {
    this.stage(tctx);
    if ((rec.kind === 'amendment') !== (rec.day0At === undefined)) {
      fail('VALIDATION', 'amendment_day0');
    }
    if (await this.getVersion(rec.caseId, rec.versionNo)) fail('CONFLICT', 'version_exists');
    this.s.versions.set(rec.id, clone(rec));
    this.s.sections.set(rec.id, clone(sections));
  }
  async updateVersion(tctx: TxRequestContext, rec: VersionRecord) {
    this.stage(tctx);
    this.assertUnlocked(rec.id);
    if (rec.lockedAt && (!rec.snapshot || !rec.snapshotSha256 || rec.status !== 'locked')) {
      fail('VALIDATION', 'lock_requires_snapshot');
    }
    this.s.versions.set(rec.id, clone(rec));
  }
  async getSections(versionId: UUID) {
    return clone(this.s.sections.get(versionId) ?? emptySections());
  }
  async saveSections(tctx: TxRequestContext, versionId: UUID, sections: VersionSections) {
    this.stage(tctx);
    this.assertUnlocked(versionId);
    if (sections.reporters.filter((r) => r.isPrimaryForRegulatory).length > 1) {
      fail('VALIDATION', 'primary_reporter_unique');
    }
    this.s.sections.set(versionId, clone(sections));
  }

  async getRsi(id: UUID) {
    const r = this.s.rsi.get(id);
    return r && clone(r);
  }
  async listRsi(productId: UUID) {
    return [...this.s.rsi.values()].filter((r) => r.productId === productId).map(clone);
  }
  async saveRsi(tctx: TxRequestContext, rec: RsiRecord) {
    this.stage(tctx);
    const prev = this.s.rsi.get(rec.id);
    if (
      prev &&
      prev.status !== 'draft' &&
      JSON.stringify(prev.terms) !== JSON.stringify(rec.terms)
    ) {
      fail('INVALID_STATE', 'rsi_terms_frozen', { rsiId: rec.id });
    }
    this.s.rsi.set(rec.id, clone(rec));
  }

  async listSdeaTerms(partnerId: UUID) {
    return [...this.s.sdea.values()].filter((t) => t.partnerId === partnerId).map(clone);
  }
  async saveSdeaTerms(tctx: TxRequestContext, rec: SdeaTermsRecord) {
    this.stage(tctx);
    this.s.sdea.set(rec.id, clone(rec));
  }
}
