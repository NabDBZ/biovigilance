/**
 * Dépôt de M6 (port) et implémentation en mémoire. L'implémentation en mémoire respecte les
 * invariants de la migration `m6_01_init` : idempotence (sourceModule, sourceRef), paquet signé
 * immuable, une seule transmission **en vol** par dossier (REQ-M6-010), accusé rapproché une
 * seule fois, aucune suppression. Les écritures d'une transaction annulée sont restaurées
 * (crochet `onRollback`). L'implémentation PostgreSQL est `PrismaM6Store` (`prisma-store.ts`).
 *
 * @packageDocumentation
 */
import type {
  ModuleCode,
  SubmissionAuthority,
  SubmissionChannel,
  TxClient,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  M6_TERMINAL_TRANSMISSION_STATUSES,
  type M6EnrollmentKind,
  type M6Environment,
  type M6TransmissionStatus,
} from '@biovigil/contracts/m6';
import { m6Fail } from '../common/platform.js';
import type {
  AcknowledgementRow,
  CertificateRow,
  ChannelConfigRow,
  CompanyProfileRow,
  ContactRow,
  DossierIdRequestRow,
  OutageRow,
  RepVersionRow,
  ReconciliationRow,
  ValidationFindingRow,
  ValidationRunRow,
  DeliveryProofRow,
  DossierRow,
  EnrollmentRow,
  PackageFileRow,
  PackageRow,
  SubmissionRequestRow,
  SubmissionRow,
  TransmissionRow,
} from './model.js';

/** États « en vol » : ni en file, ni terminaux (index partiel de la migration). */
export function isInFlight(status: M6TransmissionStatus): boolean {
  return status !== 'queued' && !M6_TERMINAL_TRANSMISSION_STATUSES.includes(status);
}

/** Port du dépôt de M6. Les écritures reçoivent le contexte transactionnel. */
export interface M6Store {
  getSubmission(id: UUID): Promise<SubmissionRow | undefined>;
  insertSubmission(tctx: TxRequestContext, row: SubmissionRow): Promise<void>;
  updateSubmission(tctx: TxRequestContext, row: SubmissionRow): Promise<void>;

  findRequest(
    sourceModule: ModuleCode,
    sourceRef: string,
  ): Promise<SubmissionRequestRow | undefined>;
  getRequestForSubmission(submissionId: UUID): Promise<SubmissionRequestRow | undefined>;
  insertRequest(tctx: TxRequestContext, row: SubmissionRequestRow): Promise<void>;

  getDossier(id: UUID): Promise<DossierRow | undefined>;
  insertDossier(tctx: TxRequestContext, row: DossierRow): Promise<void>;

  getPackage(id: UUID): Promise<PackageRow | undefined>;
  listPackages(submissionId: UUID): Promise<PackageRow[]>;
  insertPackage(tctx: TxRequestContext, row: PackageRow): Promise<void>;
  updatePackage(tctx: TxRequestContext, row: PackageRow): Promise<void>;
  listPackageFiles(packageId: UUID): Promise<PackageFileRow[]>;
  insertPackageFiles(tctx: TxRequestContext, rows: PackageFileRow[]): Promise<void>;

  getTransmission(id: UUID): Promise<TransmissionRow | undefined>;
  findTransmissionByIdempotencyKey(key: string): Promise<TransmissionRow | undefined>;
  findTransmissionByMessageId(messageId: string): Promise<TransmissionRow | undefined>;
  findTransmissionByCoreId(coreId: string): Promise<TransmissionRow | undefined>;
  findTransmissionByE2bBatch(batchNumber: string): Promise<TransmissionRow | undefined>;
  listTransmissions(filter: {
    submissionId?: UUID;
    dossierId?: UUID;
    status?: M6TransmissionStatus[];
  }): Promise<TransmissionRow[]>;
  insertTransmission(tctx: TxRequestContext, row: TransmissionRow): Promise<void>;
  updateTransmission(tctx: TxRequestContext, row: TransmissionRow): Promise<void>;

  insertAcknowledgement(tctx: TxRequestContext, row: AcknowledgementRow): Promise<void>;
  /** Rapproche un accusé non rapproché (seule modification permise). */
  matchAcknowledgement(
    tctx: TxRequestContext,
    id: UUID,
    match: Pick<AcknowledgementRow, 'transmissionId' | 'matchMethod' | 'matchedById'>,
  ): Promise<void>;
  getAcknowledgement(id: UUID): Promise<AcknowledgementRow | undefined>;
  listAcknowledgements(transmissionId: UUID): Promise<AcknowledgementRow[]>;

  insertProof(tctx: TxRequestContext, row: DeliveryProofRow): Promise<void>;
  listProofs(transmissionId: UUID): Promise<DeliveryProofRow[]>;

  listEnrollments(): Promise<EnrollmentRow[]>;
  getEnrollment(
    kind: M6EnrollmentKind,
    environment: M6Environment | undefined,
  ): Promise<EnrollmentRow | undefined>;
  saveEnrollment(tctx: TxRequestContext, row: EnrollmentRow): Promise<void>;

  listChannels(): Promise<ChannelConfigRow[]>;
  getChannel(id: UUID): Promise<ChannelConfigRow | undefined>;
  findChannel(
    channel: SubmissionChannel,
    authority: SubmissionAuthority,
    environment: M6Environment,
  ): Promise<ChannelConfigRow | undefined>;
  saveChannel(tctx: TxRequestContext, row: ChannelConfigRow): Promise<void>;

  getCertificate(id: UUID): Promise<CertificateRow | undefined>;
  listCertificates(): Promise<CertificateRow[]>;
  insertCertificate(tctx: TxRequestContext, row: CertificateRow): Promise<void>;
  updateCertificate(tctx: TxRequestContext, row: CertificateRow): Promise<void>;
  // ───── Suite M6 (lots M6-03 à M6-26) ─────
  listSubmissions(): Promise<SubmissionRow[]>;
  listDossiers(): Promise<DossierRow[]>;
  findDossierByCode(code: string): Promise<DossierRow | undefined>;
  updateDossier(tctx: TxRequestContext, row: DossierRow): Promise<void>;

  getCompanyProfile(): Promise<CompanyProfileRow | undefined>;
  saveCompanyProfile(tctx: TxRequestContext, row: CompanyProfileRow): Promise<void>;
  /** Contacts non supprimés (ou tous avec `includeDeleted`). */
  listContacts(profileId: UUID, includeDeleted?: boolean): Promise<ContactRow[]>;
  getContact(id: UUID): Promise<ContactRow | undefined>;
  saveContact(tctx: TxRequestContext, row: ContactRow): Promise<void>;

  listDossierIdRequests(): Promise<DossierIdRequestRow[]>;
  getDossierIdRequest(id: UUID): Promise<DossierIdRequestRow | undefined>;
  saveDossierIdRequest(tctx: TxRequestContext, row: DossierIdRequestRow): Promise<void>;

  insertValidationRun(
    tctx: TxRequestContext,
    run: ValidationRunRow,
    findings: ValidationFindingRow[],
  ): Promise<void>;
  listValidationRuns(
    packageId: UUID,
  ): Promise<{ run: ValidationRunRow; findings: ValidationFindingRow[] }[]>;
  getFinding(id: UUID): Promise<ValidationFindingRow | undefined>;
  /** Accepte un avertissement (seule modification permise d'un constat). */
  acceptFinding(
    tctx: TxRequestContext,
    id: UUID,
    accepted: { acceptedById: UUID; acceptedReason: string },
  ): Promise<void>;

  listOutages(): Promise<OutageRow[]>;
  getOutage(id: UUID): Promise<OutageRow | undefined>;
  saveOutage(tctx: TxRequestContext, row: OutageRow): Promise<void>;

  listRepVersions(): Promise<RepVersionRow[]>;
  insertRepVersion(tctx: TxRequestContext, row: RepVersionRow): Promise<void>;

  listReconciliations(): Promise<ReconciliationRow[]>;
  getReconciliation(id: UUID): Promise<ReconciliationRow | undefined>;
  saveReconciliation(tctx: TxRequestContext, row: ReconciliationRow): Promise<void>;

  /** Accusés non rapprochés. */
  listUnmatchedAcknowledgements(): Promise<AcknowledgementRow[]>;
}

const clone = <T>(v: T): T => structuredClone(v);

type Tables = {
  submissions: Map<UUID, SubmissionRow>;
  requests: Map<UUID, SubmissionRequestRow>;
  dossiers: Map<UUID, DossierRow>;
  packages: Map<UUID, PackageRow>;
  files: Map<UUID, PackageFileRow>;
  transmissions: Map<UUID, TransmissionRow>;
  acks: Map<UUID, AcknowledgementRow>;
  proofs: Map<UUID, DeliveryProofRow>;
  enrollments: Map<UUID, EnrollmentRow>;
  channels: Map<UUID, ChannelConfigRow>;
  certificates: Map<UUID, CertificateRow>;
  profiles: Map<UUID, CompanyProfileRow>;
  contacts: Map<UUID, ContactRow>;
  dossierIdRequests: Map<UUID, DossierIdRequestRow>;
  runs: Map<UUID, ValidationRunRow>;
  findings: Map<UUID, ValidationFindingRow>;
  outages: Map<UUID, OutageRow>;
  repVersions: Map<UUID, RepVersionRow>;
  reconciliations: Map<UUID, ReconciliationRow>;
};

/** Implémentation en mémoire (tests, banc d'essai, démonstration sans base). */
export class InMemoryM6Store implements M6Store {
  private readonly t: Tables = {
    submissions: new Map(),
    requests: new Map(),
    dossiers: new Map(),
    packages: new Map(),
    files: new Map(),
    transmissions: new Map(),
    acks: new Map(),
    proofs: new Map(),
    enrollments: new Map(),
    channels: new Map(),
    certificates: new Map(),
    profiles: new Map(),
    contacts: new Map(),
    dossierIdRequests: new Map(),
    runs: new Map(),
    findings: new Map(),
    outages: new Map(),
    repVersions: new Map(),
    reconciliations: new Map(),
  };

  constructor(private readonly onRollback?: (tx: TxClient, fn: () => void) => void) {}

  /** Écrit une ligne et prévoit sa restauration si la transaction est annulée. */
  private put<K extends keyof Tables>(
    tctx: TxRequestContext,
    table: K,
    id: UUID,
    row: Tables[K] extends Map<UUID, infer R> ? R : never,
  ): void {
    const map = this.t[table] as Map<UUID, unknown>;
    const before = map.get(id);
    map.set(id, clone(row));
    this.onRollback?.(tctx.tx, () => {
      if (before === undefined) map.delete(id);
      else map.set(id, before);
    });
  }

  private values<K extends keyof Tables>(
    table: K,
  ): (Tables[K] extends Map<UUID, infer R> ? R : never)[] {
    return [...(this.t[table] as Map<UUID, never>).values()].map((v) => clone(v));
  }

  private one<K extends keyof Tables>(
    table: K,
    id: UUID,
  ): (Tables[K] extends Map<UUID, infer R> ? R : never) | undefined {
    const v = (this.t[table] as Map<UUID, never>).get(id);
    return v === undefined ? undefined : clone(v);
  }

  async getSubmission(id: UUID) {
    return this.one('submissions', id);
  }
  async insertSubmission(tctx: TxRequestContext, row: SubmissionRow) {
    this.put(tctx, 'submissions', row.id, row);
  }
  async updateSubmission(tctx: TxRequestContext, row: SubmissionRow) {
    this.put(tctx, 'submissions', row.id, row);
  }

  async findRequest(sourceModule: ModuleCode, sourceRef: string) {
    return this.values('requests').find(
      (r) => r.sourceModule === sourceModule && r.sourceRef === sourceRef,
    );
  }
  async getRequestForSubmission(submissionId: UUID) {
    return this.values('requests').find((r) => r.submissionId === submissionId);
  }
  async insertRequest(tctx: TxRequestContext, row: SubmissionRequestRow) {
    if (await this.findRequest(row.sourceModule, row.sourceRef)) {
      m6Fail('IDEMPOTENCY_CONFLICT', { sourceModule: row.sourceModule });
    }
    this.put(tctx, 'requests', row.id, row);
  }

  async getDossier(id: UUID) {
    return this.one('dossiers', id);
  }
  async insertDossier(tctx: TxRequestContext, row: DossierRow) {
    if (this.values('dossiers').some((d) => d.dossierCode === row.dossierCode)) {
      m6Fail('DOSSIER_CODE_TAKEN');
    }
    this.put(tctx, 'dossiers', row.id, row);
  }

  async getPackage(id: UUID) {
    return this.one('packages', id);
  }
  async listPackages(submissionId: UUID) {
    return this.values('packages')
      .filter((p) => p.submissionId === submissionId)
      .sort((a, b) => a.packageVersion - b.packageVersion);
  }
  async insertPackage(tctx: TxRequestContext, row: PackageRow) {
    this.put(tctx, 'packages', row.id, row);
  }
  async updatePackage(tctx: TxRequestContext, row: PackageRow) {
    const before = this.t.packages.get(row.id);
    if (before?.lockedAt) {
      // Seul `signed` → `superseded` est permis (déclencheur m6_package_signed_guard).
      const same = JSON.stringify({ ...before, status: row.status }) === JSON.stringify(row);
      if (!(before.status === 'signed' && row.status === 'superseded' && same)) {
        m6Fail('PACKAGE_LOCKED', { packageId: row.id });
      }
    }
    this.put(tctx, 'packages', row.id, row);
  }
  async listPackageFiles(packageId: UUID) {
    return this.values('files')
      .filter((f) => f.packageId === packageId)
      .sort((a, b) => (a.relativePath < b.relativePath ? -1 : 1));
  }
  async insertPackageFiles(tctx: TxRequestContext, rows: PackageFileRow[]) {
    for (const row of rows) {
      if (this.t.packages.get(row.packageId)?.lockedAt) {
        m6Fail('PACKAGE_LOCKED', { packageId: row.packageId });
      }
      this.put(tctx, 'files', row.id, row);
    }
  }

  async getTransmission(id: UUID) {
    return this.one('transmissions', id);
  }
  async findTransmissionByIdempotencyKey(key: string) {
    return this.values('transmissions').find((t) => t.idempotencyKey === key);
  }
  async findTransmissionByMessageId(messageId: string) {
    return this.values('transmissions').find((t) => t.messageId === messageId);
  }
  async findTransmissionByCoreId(coreId: string) {
    return this.values('transmissions').find((t) => t.coreId === coreId);
  }
  async findTransmissionByE2bBatch(batchNumber: string) {
    return this.values('transmissions').find((t) => t.e2bBatchNumber === batchNumber);
  }
  async listTransmissions(filter: {
    submissionId?: UUID;
    dossierId?: UUID;
    status?: M6TransmissionStatus[];
  }) {
    return this.values('transmissions')
      .filter(
        (t) =>
          (!filter.submissionId || t.submissionId === filter.submissionId) &&
          (!filter.dossierId || t.dossierId === filter.dossierId) &&
          (!filter.status || filter.status.includes(t.status)),
      )
      .sort((a, b) => a.queuedAt.getTime() - b.queuedAt.getTime());
  }
  private checkTransmission(row: TransmissionRow): void {
    if (
      this.values('transmissions').some(
        (t) => t.id !== row.id && t.idempotencyKey === row.idempotencyKey,
      )
    ) {
      m6Fail('IDEMPOTENCY_CONFLICT', { transmissionId: row.id });
    }
    if (row.dossierId && isInFlight(row.status)) {
      const other = this.values('transmissions').find(
        (t) => t.id !== row.id && t.dossierId === row.dossierId && isInFlight(t.status),
      );
      if (other) m6Fail('DOSSIER_TRANSMISSION_IN_FLIGHT', { transmissionId: other.id });
    }
  }
  async insertTransmission(tctx: TxRequestContext, row: TransmissionRow) {
    this.checkTransmission(row);
    this.put(tctx, 'transmissions', row.id, row);
  }
  async updateTransmission(tctx: TxRequestContext, row: TransmissionRow) {
    this.checkTransmission(row);
    this.put(tctx, 'transmissions', row.id, row);
  }

  async insertAcknowledgement(tctx: TxRequestContext, row: AcknowledgementRow) {
    this.put(tctx, 'acks', row.id, row);
  }
  async matchAcknowledgement(
    tctx: TxRequestContext,
    id: UUID,
    match: Pick<AcknowledgementRow, 'transmissionId' | 'matchMethod' | 'matchedById'>,
  ) {
    const ack = this.one('acks', id);
    if (!ack) m6Fail('ACKNOWLEDGEMENT_NOT_FOUND');
    if (ack.transmissionId) m6Fail('ACKNOWLEDGEMENT_ALREADY_MATCHED', { ackId: id });
    this.put(tctx, 'acks', id, { ...ack, ...match });
  }
  async getAcknowledgement(id: UUID) {
    return this.one('acks', id);
  }
  async listAcknowledgements(transmissionId: UUID) {
    return this.values('acks')
      .filter((a) => a.transmissionId === transmissionId)
      .sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
  }

  async insertProof(tctx: TxRequestContext, row: DeliveryProofRow) {
    this.put(tctx, 'proofs', row.id, row);
  }
  async listProofs(transmissionId: UUID) {
    return this.values('proofs').filter((p) => p.transmissionId === transmissionId);
  }

  async listEnrollments() {
    return this.values('enrollments');
  }
  async getEnrollment(kind: M6EnrollmentKind, environment: M6Environment | undefined) {
    return this.values('enrollments').find(
      (e) => e.kind === kind && (e.environment ?? undefined) === environment,
    );
  }
  async saveEnrollment(tctx: TxRequestContext, row: EnrollmentRow) {
    this.put(tctx, 'enrollments', row.id, row);
  }

  async listChannels() {
    return this.values('channels');
  }
  async getChannel(id: UUID) {
    return this.one('channels', id);
  }
  async findChannel(
    channel: SubmissionChannel,
    authority: SubmissionAuthority,
    environment: M6Environment,
  ) {
    return this.values('channels').find(
      (c) => c.channel === channel && c.authority === authority && c.environment === environment,
    );
  }
  async saveChannel(tctx: TxRequestContext, row: ChannelConfigRow) {
    this.put(tctx, 'channels', row.id, row);
  }

  async getCertificate(id: UUID) {
    return this.one('certificates', id);
  }
  async listCertificates() {
    return this.values('certificates');
  }
  async insertCertificate(tctx: TxRequestContext, row: CertificateRow) {
    if (this.values('certificates').some((c) => c.fingerprintSha256 === row.fingerprintSha256)) {
      m6Fail('CERTIFICATE_DUPLICATE');
    }
    this.put(tctx, 'certificates', row.id, row);
  }
  async updateCertificate(tctx: TxRequestContext, row: CertificateRow) {
    this.put(tctx, 'certificates', row.id, row);
  }

  // ───── Suite M6 ─────
  async listSubmissions() {
    return this.values('submissions').sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }
  async listDossiers() {
    return this.values('dossiers').sort((a, b) => (a.dossierCode < b.dossierCode ? -1 : 1));
  }
  async findDossierByCode(code: string) {
    return this.values('dossiers').find((d) => d.dossierCode === code);
  }
  async updateDossier(tctx: TxRequestContext, row: DossierRow) {
    if (this.values('dossiers').some((d) => d.id !== row.id && d.dossierCode === row.dossierCode)) {
      m6Fail('DOSSIER_CODE_TAKEN');
    }
    this.put(tctx, 'dossiers', row.id, row);
  }

  async getCompanyProfile() {
    return this.values('profiles')[0];
  }
  async saveCompanyProfile(tctx: TxRequestContext, row: CompanyProfileRow) {
    this.put(tctx, 'profiles', row.id, row);
  }
  async listContacts(profileId: UUID, includeDeleted = false) {
    return this.values('contacts')
      .filter((c) => c.companyProfileId === profileId && (includeDeleted || !c.deletedAt))
      .sort((a, b) => (a.role < b.role ? -1 : a.role > b.role ? 1 : a.id < b.id ? -1 : 1));
  }
  async getContact(id: UUID) {
    return this.one('contacts', id);
  }
  async saveContact(tctx: TxRequestContext, row: ContactRow) {
    this.put(tctx, 'contacts', row.id, row);
  }

  async listDossierIdRequests() {
    return this.values('dossierIdRequests').sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
    );
  }
  async getDossierIdRequest(id: UUID) {
    return this.one('dossierIdRequests', id);
  }
  async saveDossierIdRequest(tctx: TxRequestContext, row: DossierIdRequestRow) {
    this.put(tctx, 'dossierIdRequests', row.id, row);
  }

  async insertValidationRun(
    tctx: TxRequestContext,
    run: ValidationRunRow,
    findings: ValidationFindingRow[],
  ) {
    this.put(tctx, 'runs', run.id, run);
    for (const f of findings) this.put(tctx, 'findings', f.id, f);
  }
  async listValidationRuns(packageId: UUID) {
    const findings = this.values('findings');
    return this.values('runs')
      .filter((r) => r.packageId === packageId)
      .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime() || (a.id < b.id ? -1 : 1))
      .map((run) => ({ run, findings: findings.filter((f) => f.runId === run.id) }));
  }
  async getFinding(id: UUID) {
    return this.one('findings', id);
  }
  async acceptFinding(
    tctx: TxRequestContext,
    id: UUID,
    accepted: { acceptedById: UUID; acceptedReason: string },
  ) {
    const f = this.one('findings', id);
    if (!f) m6Fail('FINDING_NOT_FOUND', { findingId: id });
    this.put(tctx, 'findings', id, { ...f, ...accepted });
  }

  async listRepVersions() {
    return this.values('repVersions').sort(
      (a, b) => a.observedAt.getTime() - b.observedAt.getTime(),
    );
  }
  async insertRepVersion(tctx: TxRequestContext, row: RepVersionRow) {
    this.put(tctx, 'repVersions', row.id, row);
  }
  async listOutages() {
    return this.values('outages').sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  }
  async getOutage(id: UUID) {
    return this.one('outages', id);
  }
  async saveOutage(tctx: TxRequestContext, row: OutageRow) {
    this.put(tctx, 'outages', row.id, row);
  }

  async listReconciliations() {
    return this.values('reconciliations').sort((a, b) => b.runAt.getTime() - a.runAt.getTime());
  }
  async getReconciliation(id: UUID) {
    return this.one('reconciliations', id);
  }
  async saveReconciliation(tctx: TxRequestContext, row: ReconciliationRow) {
    this.put(tctx, 'reconciliations', row.id, row);
  }

  async listUnmatchedAcknowledgements() {
    return this.values('acks').filter((a) => !a.transmissionId);
  }
}
