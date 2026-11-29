/**
 * Messages E2B et accusés de M1 (`icsr_e2b_message`, `icsr_e2b_ack`) : enregistrements, port du
 * dépôt et implémentation en mémoire (mêmes invariants que la base : numéros de lot et de message
 * uniques, aucune suppression, signature `submitted` obligatoire dès `approved_for_submission`).
 *
 * @packageDocumentation
 */
import type { IsoInstant, TxClient, TxRequestContext, UUID } from '@biovigil/contracts';
import type {
  AckBatchCode,
  AckMessageCode,
  Destination,
  E2bFormat,
  MessageStatus,
  VersionKind,
} from '@biovigil/contracts/m1';
import { fail } from '../common/platform.js';

/** Résultat d'une règle (sans PII). */
export interface RuleResult {
  ruleId: string;
  severity: 'error' | 'warning' | 'info';
  path: string;
  message: string;
}

/** `icsr_e2b_message`. */
export interface MessageRecord {
  id: UUID;
  caseId: UUID;
  caseVersionId: UUID;
  versionNo: number;
  destination: Destination;
  partnerId?: UUID;
  format: E2bFormat;
  profile: string;
  batchNumber: string;
  messageNumber: string;
  safetyReportId: string;
  senderId: string;
  receiverId: string;
  reportKind: VersionKind;
  /** Fichier XML (stockage WORM). */
  xmlAttachmentId?: UUID;
  /** Version de document remise à M6 (`documentVersionIds`). */
  documentVersionId?: UUID;
  xmlSha256?: string;
  xsdValid?: boolean;
  ruleResults: RuleResult[];
  status: MessageStatus;
  submissionSignatureId?: UUID;
  submissionId?: UUID;
  deadlineId?: UUID;
  sentAt?: IsoInstant;
  supersededById?: UUID;
  generatedById: UUID;
  generatedAt: IsoInstant;
}

/** `icsr_e2b_ack`. */
export interface AckRecord {
  id: UUID;
  messageId?: UUID;
  ackAttachmentId: UUID;
  receivedAt: IsoInstant;
  ackBatchRef: string;
  ackMessageRef?: string;
  batchCode: AckBatchCode;
  messageCode?: AckMessageCode;
  receiverLocalNo?: string;
  /** Textes d'erreur génériques (sans PII). */
  errors: string[];
  reconciled: boolean;
  /** Réception officielle portée par M6 (INT-03). */
  hcOfficialReceiptAt?: IsoInstant;
}

/** Port du dépôt des messages. */
export interface IcsrMessageRepository {
  getMessage(id: UUID): Promise<MessageRecord | undefined>;
  findBySubmission(submissionId: UUID): Promise<MessageRecord | undefined>;
  listForCase(caseId: UUID): Promise<MessageRecord[]>;
  /** Messages, les plus récents d'abord (suivi des ACK, §9.8). */
  listMessages(filter?: { status?: readonly string[]; limit?: number }): Promise<MessageRecord[]>;
  insertMessage(tctx: TxRequestContext, rec: MessageRecord): Promise<void>;
  updateMessage(tctx: TxRequestContext, rec: MessageRecord): Promise<void>;
  listAcks(messageId: UUID): Promise<AckRecord[]>;
  /** ACK déjà reçu pour ce fichier (idempotence des abonnements, livraison au moins une fois). */
  findAckByFile(ackAttachmentId: UUID): Promise<AckRecord | undefined>;
  insertAck(tctx: TxRequestContext, rec: AckRecord): Promise<void>;
}

const clone = <T>(v: T): T => structuredClone(v);

/** Statuts qui exigent la signature `submitted` (contrôle de la base, INT-04). */
const SIGNED_STATUSES: readonly MessageStatus[] = [
  'approved_for_submission',
  'queued',
  'sent',
  'ack_accepted',
  'ack_error',
  'ack_rejected',
];

/** Contrôles communs aux implémentations. */
export function assertMessageInvariants(rec: MessageRecord): void {
  if (SIGNED_STATUSES.includes(rec.status) && !rec.submissionSignatureId) {
    fail('VALIDATION', 'message_requires_submitted_signature', { messageId: rec.id });
  }
}

/** Dépôt en mémoire (tests). */
export class InMemoryIcsrMessageRepository implements IcsrMessageRepository {
  private messages = new Map<UUID, MessageRecord>();
  private acks = new Map<UUID, AckRecord>();
  private readonly staged = new WeakSet<object>();

  constructor(private readonly onRollback?: (tx: TxClient, fn: () => void) => void) {}

  private stage(tctx: TxRequestContext): void {
    const tx = tctx.tx as unknown as object;
    if (!this.onRollback || this.staged.has(tx)) return;
    this.staged.add(tx);
    const m = clone(this.messages);
    const a = clone(this.acks);
    this.onRollback(tctx.tx, () => {
      this.messages = m;
      this.acks = a;
    });
  }

  async getMessage(id: UUID) {
    const r = this.messages.get(id);
    return r && clone(r);
  }
  async findBySubmission(submissionId: UUID) {
    const r = [...this.messages.values()].find((m) => m.submissionId === submissionId);
    return r && clone(r);
  }
  async listForCase(caseId: UUID) {
    return [...this.messages.values()]
      .filter((m) => m.caseId === caseId)
      .sort((a, b) => a.generatedAt.localeCompare(b.generatedAt))
      .map(clone);
  }
  async listMessages(filter: { status?: readonly string[]; limit?: number } = {}) {
    return [...this.messages.values()]
      .filter((m) => !filter.status?.length || filter.status.includes(m.status))
      .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))
      .slice(0, filter.limit ?? 200)
      .map(clone);
  }
  async insertMessage(tctx: TxRequestContext, rec: MessageRecord) {
    this.stage(tctx);
    for (const m of this.messages.values()) {
      if (m.batchNumber === rec.batchNumber || m.messageNumber === rec.messageNumber) {
        fail('CONFLICT', 'message_number_taken');
      }
    }
    assertMessageInvariants(rec);
    this.messages.set(rec.id, clone(rec));
  }
  async updateMessage(tctx: TxRequestContext, rec: MessageRecord) {
    this.stage(tctx);
    if (!this.messages.has(rec.id)) fail('NOT_FOUND', 'message_not_found', { messageId: rec.id });
    assertMessageInvariants(rec);
    this.messages.set(rec.id, clone(rec));
  }
  async listAcks(messageId: UUID) {
    return [...this.acks.values()].filter((a) => a.messageId === messageId).map(clone);
  }
  async findAckByFile(ackAttachmentId: UUID) {
    const r = [...this.acks.values()].find((a) => a.ackAttachmentId === ackAttachmentId);
    return r && clone(r);
  }
  async insertAck(tctx: TxRequestContext, rec: AckRecord) {
    this.stage(tctx);
    this.acks.set(rec.id, clone(rec));
  }
}
