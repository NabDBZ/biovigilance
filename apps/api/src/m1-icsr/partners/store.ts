/**
 * Dépôts des échanges et réconciliations avec les partenaires (`icsr_partner_exchange`,
 * `icsr_partner_reconciliation`) : ports et versions en mémoire.
 *
 * @packageDocumentation
 */
import type { IsoInstant, TxRequestContext, UUID } from '@biovigil/contracts';

/** Échange de cas avec un partenaire. */
export interface PartnerExchangeRecord {
  id: UUID;
  partnerId: UUID;
  caseId: UUID;
  caseVersionId?: UUID;
  versionNo?: number;
  direction: 'inbound' | 'outbound';
  partnerCaseNo?: string;
  partnerAwareAt?: IsoInstant;
  dueAt?: IsoInstant;
  exchangedAt?: IsoInstant;
  method: 'e2b' | 'cioms' | 'secure_email' | 'portal' | 'sftp';
  messageId?: UUID;
  acknowledgedAt?: IsoInstant;
  lateDays?: number;
  /** Autorisation de transfert utilisée (échange sortant avec PII hors Québec). */
  transferAuthorizationId?: UUID;
}

/** Écart de réconciliation (identifiants de cas seulement). */
export interface ReconciliationDiscrepancy {
  partnerCaseNo?: string;
  caseNumber?: string;
  issue: 'missing_at_biomed' | 'missing_at_partner' | 'late' | 'data_mismatch';
}

/** Réconciliation périodique. */
export interface ReconciliationRecord {
  id: UUID;
  partnerId: UUID;
  periodStart: string;
  periodEnd: string;
  biomedCount: number;
  partnerCount: number;
  discrepancies: ReconciliationDiscrepancy[];
  status: 'open' | 'resolved';
  documentVersionId?: UUID;
  signatureId?: UUID;
  signedAt?: IsoInstant;
}

/** Dépôt des échanges et réconciliations. */
export interface PartnerStore {
  saveExchange(tctx: TxRequestContext, rec: PartnerExchangeRecord): Promise<void>;
  listExchanges(filter: { partnerId?: UUID; caseId?: UUID }): Promise<PartnerExchangeRecord[]>;
  saveReconciliation(tctx: TxRequestContext, rec: ReconciliationRecord): Promise<void>;
  getReconciliation(id: UUID): Promise<ReconciliationRecord | undefined>;
  listReconciliations(partnerId: UUID): Promise<ReconciliationRecord[]>;
}

/** Dépôt en mémoire (tests et banc d'essai). */
export class InMemoryPartnerStore implements PartnerStore {
  private readonly exchanges = new Map<UUID, PartnerExchangeRecord>();
  private readonly recs = new Map<UUID, ReconciliationRecord>();
  async saveExchange(_t: TxRequestContext, rec: PartnerExchangeRecord) {
    this.exchanges.set(rec.id, structuredClone(rec));
  }
  async listExchanges(filter: { partnerId?: UUID; caseId?: UUID }) {
    return [...this.exchanges.values()]
      .filter((e) => !filter.partnerId || e.partnerId === filter.partnerId)
      .filter((e) => !filter.caseId || e.caseId === filter.caseId)
      .map((e) => structuredClone(e));
  }
  async saveReconciliation(_t: TxRequestContext, rec: ReconciliationRecord) {
    this.recs.set(rec.id, structuredClone(rec));
  }
  async getReconciliation(id: UUID) {
    const r = this.recs.get(id);
    return r && structuredClone(r);
  }
  async listReconciliations(partnerId: UUID) {
    return [...this.recs.values()]
      .filter((r) => r.partnerId === partnerId)
      .map((r) => structuredClone(r));
  }
}
