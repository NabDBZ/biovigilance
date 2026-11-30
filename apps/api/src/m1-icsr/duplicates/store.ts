/**
 * Dépôt des candidats doublons (`icsr_duplicate_candidate`) : port et version en mémoire.
 *
 * @packageDocumentation
 */
import type { IsoInstant, TxRequestContext, UUID } from '@biovigil/contracts';

/** Première approbation d'une fusion (la décision à deux personnes exige une seconde, distincte). */
export interface DuplicateFirstApproval {
  userId: UUID;
  roles: string[];
  decision: 'duplicate' | 'followup_of';
  masterCaseId: UUID;
  rationale: string;
  at: IsoInstant;
}

/** Candidat doublon. */
export interface DuplicateRecord {
  id: UUID;
  intakeId?: UUID;
  caseAId?: UUID;
  /** Cas existant comparé. */
  caseBId: UUID;
  score: number;
  ruleHits: string[];
  decision: 'pending' | 'duplicate' | 'not_duplicate' | 'followup_of';
  masterCaseId?: UUID;
  decidedById?: UUID;
  decidedAt?: IsoInstant;
  rationale?: string;
  firstApproval?: DuplicateFirstApproval;
  createdAt: IsoInstant;
}

/** Dépôt des candidats doublons. */
export interface DuplicateStore {
  get(id: UUID): Promise<DuplicateRecord | undefined>;
  list(filter?: { decision?: readonly string[]; limit?: number }): Promise<DuplicateRecord[]>;
  findPair(
    subject: { intakeId?: UUID; caseAId?: UUID },
    caseBId: UUID,
  ): Promise<DuplicateRecord | undefined>;
  save(tctx: TxRequestContext, rec: DuplicateRecord): Promise<void>;
}

/** Dépôt en mémoire (tests et banc d'essai). */
export class InMemoryDuplicateStore implements DuplicateStore {
  private readonly rows = new Map<UUID, DuplicateRecord>();
  async get(id: UUID) {
    const r = this.rows.get(id);
    return r && structuredClone(r);
  }
  async list(filter: { decision?: readonly string[]; limit?: number } = {}) {
    return [...this.rows.values()]
      .filter((r) => !filter.decision?.length || filter.decision.includes(r.decision))
      .sort((a, b) => b.score - a.score || a.createdAt.localeCompare(b.createdAt))
      .slice(0, filter.limit ?? 200)
      .map((r) => structuredClone(r));
  }
  async findPair(subject: { intakeId?: UUID; caseAId?: UUID }, caseBId: UUID) {
    const r = [...this.rows.values()].find(
      (x) =>
        x.caseBId === caseBId &&
        (subject.intakeId ? x.intakeId === subject.intakeId : x.caseAId === subject.caseAId),
    );
    return r && structuredClone(r);
  }
  async save(_tctx: TxRequestContext, rec: DuplicateRecord) {
    this.rows.set(rec.id, structuredClone(rec));
  }
}
