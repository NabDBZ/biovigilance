/**
 * Dépôt des demandes de suivi (`icsr_follow_up_request`) : port et version en mémoire.
 *
 * @packageDocumentation
 */
import type { IsoInstant, TxRequestContext, UUID } from '@biovigil/contracts';

/** Demande de suivi. */
export interface FollowUpRecord {
  id: UUID;
  caseId: UUID;
  reporterRef?: UUID;
  attemptNo: number;
  channel: 'email' | 'phone' | 'mail' | 'partner';
  questionCodes: string[];
  templateKey: string;
  language: 'fr' | 'en';
  documentVersionId?: UUID;
  plannedAt: IsoInstant;
  sentAt?: IsoInstant;
  dueAt?: IsoInstant;
  answeredAt?: IsoInstant;
  status: 'planned' | 'sent' | 'answered' | 'no_answer' | 'closed';
  stopReason?: string;
}

/** Dépôt des demandes de suivi. */
export interface FollowUpStore {
  get(id: UUID): Promise<FollowUpRecord | undefined>;
  listForCase(caseId: UUID): Promise<FollowUpRecord[]>;
  save(tctx: TxRequestContext, rec: FollowUpRecord): Promise<void>;
}

/** Dépôt en mémoire (tests et banc d'essai). */
export class InMemoryFollowUpStore implements FollowUpStore {
  private readonly rows = new Map<UUID, FollowUpRecord>();
  async get(id: UUID) {
    const r = this.rows.get(id);
    return r && structuredClone(r);
  }
  async listForCase(caseId: UUID) {
    return [...this.rows.values()]
      .filter((r) => r.caseId === caseId)
      .sort((a, b) => a.attemptNo - b.attemptNo)
      .map((r) => structuredClone(r));
  }
  async save(_tctx: TxRequestContext, rec: FollowUpRecord) {
    this.rows.set(rec.id, structuredClone(rec));
  }
}
