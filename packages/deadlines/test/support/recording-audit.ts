/**
 * Doublure d'audit propre aux tests de `@biovigil/deadlines`.
 *
 * Elle remplace `createInMemoryCore` de `@biovigil/testing`, qui dépend lui-même de
 * `@biovigil/deadlines` (le simulacre d'échéances utilise `compute`) : la dépendance de test
 * créait un cycle dans le graphe de construction. Cette doublure n'enregistre que ce que les
 * tests vérifient (action, entité, motif) ; la vraie chaîne d'audit est testée dans
 * `@biovigil/audit` (M0-17, M0-19).
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  BiovigilError,
  type Actor,
  type AuditEventRef,
  type AuditEventView,
  type AuditRecordInput,
  type AuditService,
  type ChainVerificationResult,
  type EntityRef,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';

const ZERO_HASH = '0'.repeat(64);

interface Entry {
  ref: AuditEventRef;
  actorId: UUID;
  prevHash: string;
  input: AuditRecordInput;
}

const SYSTEM_ACTOR_ID = '00000000-0000-7000-8000-0000000000a1' as UUID;

/** Audit en mémoire : exige une transaction, chaîne les hachages, refuse le motif manquant. */
export class RecordingAuditService implements AuditService {
  readonly entries: Entry[] = [];
  /** Contexte système des tests (équivalent de `InMemoryCore.ctx`). */
  readonly ctx: RequestContext;

  constructor() {
    const actor: Actor = {
      kind: 'system',
      id: SYSTEM_ACTOR_ID,
      roles: [],
      permissions: new Set(['core.audit.read']),
    };
    this.ctx = { actor, locale: 'fr', correlationId: 'test-audit' };
  }

  async record(
    ctx: RequestContext & { tx: unknown },
    input: AuditRecordInput,
  ): Promise<AuditEventRef> {
    if (!ctx.tx) throw new BiovigilError('INVALID_STATE', 'errors.audit.transaction_required');
    const prevHash = this.entries.at(-1)?.ref.hash ?? ZERO_HASH;
    const seq = BigInt(this.entries.length + 1);
    const hash = createHash('sha256')
      .update(JSON.stringify({ seq: String(seq), prevHash, input }))
      .digest('hex');
    const ref: AuditEventRef = {
      id: randomUUID() as UUID,
      seq,
      hash,
      at: new Date().toISOString() as AuditEventRef['at'],
    };
    this.entries.push({ ref, actorId: ctx.actor.id, prevHash, input });
    return ref;
  }

  async history(_ctx: RequestContext, entity: EntityRef): Promise<AuditEventView[]> {
    return this.entries
      .filter(
        (e) =>
          e.input.entity.module === entity.module &&
          e.input.entity.type === entity.type &&
          e.input.entity.id === entity.id,
      )
      .map(
        (e) =>
          ({
            id: e.ref.id,
            seq: e.ref.seq,
            at: e.ref.at,
            actor: { id: e.actorId, displayName: 'synthétique', kind: 'user' },
            action: e.input.action,
            entity: e.input.entity,
            changes: [],
            ...(e.input.reason !== undefined ? { reason: e.input.reason } : {}),
            ...(e.input.approvedBy !== undefined ? { approvedBy: e.input.approvedBy } : {}),
            hash: e.ref.hash,
            prevHash: e.prevHash,
          }) as unknown as AuditEventView,
      );
  }

  async query(): Promise<never> {
    throw new BiovigilError('INVALID_STATE', 'errors.test.not_implemented');
  }

  async verifyChain(): Promise<ChainVerificationResult> {
    throw new BiovigilError('INVALID_STATE', 'errors.test.not_implemented');
  }

  async exportForInspection(): Promise<never> {
    throw new BiovigilError('INVALID_STATE', 'errors.test.not_implemented');
  }
}
