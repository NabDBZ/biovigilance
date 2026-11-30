/**
 * Rapprochement quotidien (lot M6-21 ; §3.1 étape 11, §6 `M6_RECONCILIATION_DAILY`, §7
 * `/reconciliations`) : chaque jour à 06 h HE, la veille (J-1) est contrôlée. Toute transmission
 * envoyée dont les accusés attendus manquent, tout accusé non rapproché et tout envoi manuel sans
 * preuve produisent une anomalie, une tâche et un rapport (`M6Reconciliation`). La revue est
 * signée (`esign`, signification `reviewed`) par `qa` ou `regulatory_affairs` ; elle respecte
 * l'échéance `M6_RECONCILIATION_DAILY`.
 *
 * Écart de contrat : pour `unmatched_acknowledgement`, `transmissionId` porte l'identifiant de
 * l'accusé (aucune transmission n'est connue) — demande de contrat à l'orchestrateur.
 *
 * @packageDocumentation
 */
import type {
  EsignProof,
  RequestContext,
  SignatureChallenge,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  M6_RECONCILIATION_DAILY,
  m6ReviewReconciliationBodySchema,
  submissionReconciliationReviewed,
  type M6ReconciliationAnomalyCode,
} from '@biovigil/contracts/m6';
import {
  audit,
  m6Fail,
  m6Ref,
  newId,
  parseM6Input,
  publish,
  write,
  type M6Platform,
} from '../common/platform.js';
import type { ReconciliationRow, TransmissionRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';

const TZ = 'America/Toronto';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Minuit (heure de l'Est) du jour de `d`, en instant UTC. */
export function torontoMidnight(d: Date): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0) % 24;
  const since = ((get('hour') * 60 + get('minute')) * 60 + get('second')) * 1000;
  return new Date(d.getTime() - since - (d.getTime() % 1000));
}

/** Anomalie constatée sur une transmission (fonction pure, testable). */
export function anomalyOf(
  t: TransmissionRow,
  ctx: { hasProof: boolean; hasE2bAck: boolean },
): M6ReconciliationAnomalyCode | undefined {
  switch (t.status) {
    case 'sent_awaiting_mdn':
      return 'missing_mdn';
    case 'mdn_received':
      return t.channel === 'CVP_AS2' && !ctx.hasE2bAck ? 'missing_e2b_ack' : 'missing_gateway_ack';
    case 'gateway_ack':
      return 'missing_hc_ack_receipt';
    case 'manual_pending':
      return 'missing_delivery_proof';
    case 'manual_recorded':
      if (!ctx.hasProof) return 'missing_delivery_proof';
      return t.channel === 'CESG_USP' || t.channel === 'CESG_API'
        ? 'missing_hc_ack_receipt'
        : undefined;
    default:
      return undefined;
  }
}

/** Rapprochement quotidien. */
export class ReconciliationService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
  ) {}

  /**
   * Passe quotidienne : contrôle J-1 (veille, heure de l'Est). Idempotente par période : une
   * seconde passe renvoie le rapport existant. Les transmissions encore ouvertes des jours
   * précédents restent signalées chaque jour tant qu'elles manquent d'accusé.
   */
  async run(ctx: RequestContext): Promise<ReconciliationRow> {
    const now = this.p.clock.now();
    const periodTo = torontoMidnight(now);
    const periodFrom = new Date(periodTo.getTime() - DAY_MS);
    const existing = (await this.store.listReconciliations()).find(
      (r) => r.periodTo.getTime() === periodTo.getTime(),
    );
    if (existing) return existing;
    const anomalies: ReconciliationRow['anomalies'] = [];
    let checked = 0;
    for (const t of await this.store.listTransmissions({})) {
      const marker = t.sentAt ?? t.queuedAt;
      if (marker.getTime() >= periodTo.getTime() || t.status === 'cancelled') continue;
      checked += 1;
      const acks = await this.store.listAcknowledgements(t.id);
      const proofs = await this.store.listProofs(t.id);
      const code = anomalyOf(t, {
        hasProof: proofs.length > 0,
        hasE2bAck: acks.some((a) => a.type === 'e2b_ack'),
      });
      if (code) anomalies.push({ transmissionId: t.id, code });
    }
    for (const a of await this.store.listUnmatchedAcknowledgements()) {
      anomalies.push({ transmissionId: a.id, code: 'unmatched_acknowledgement' });
    }
    const row: ReconciliationRow = {
      id: newId(this.p.clock),
      runAt: now,
      periodFrom,
      periodTo,
      checkedCount: checked,
      anomalies,
    };
    await this.p.transactions.run(ctx, async (tctx) => {
      await this.store.saveReconciliation(tctx, row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m6Ref('reconciliation', row.id),
        after: {
          periodFrom: periodFrom.toISOString(),
          periodTo: periodTo.toISOString(),
          checked,
          anomalies: anomalies.length,
        },
      });
      const entity = m6Ref('reconciliation', row.id);
      const deadline = this.p.deadlines?.schedule
        ? await this.p.deadlines.schedule(tctx, {
            rule: M6_RECONCILIATION_DAILY.code,
            entity,
            day0: now.toLocaleDateString('en-CA', { timeZone: TZ }),
            day0At: now.toISOString(),
            owner: { role: 'qa' },
          })
        : undefined;
      await this.p.tasks.create(tctx, {
        type: 'm6.reconciliation.review',
        entity,
        assigneeRole: 'qa',
        ...(deadline ? { deadlineId: deadline.id, dueAt: deadline.dueAt } : {}),
      });
      for (const a of anomalies) {
        await this.p.tasks.create(tctx, {
          type: 'm6.reconciliation.anomaly',
          entity: m6Ref(
            a.code === 'unmatched_acknowledgement' ? 'acknowledgement' : 'transmission',
            a.transmissionId,
          ),
          assigneeRole: 'regulatory_affairs',
          titleParams: { code: a.code },
        });
      }
    });
    return row;
  }

  /** `GET /reconciliations`. */
  async list(
    ctx: RequestContext,
    filter: { reviewed?: boolean; from?: string; to?: string } = {},
  ): Promise<ReconciliationRow[]> {
    await this.p.authz.assert(ctx, 'm6.reconciliation.review');
    return (await this.store.listReconciliations()).filter(
      (r) =>
        (filter.reviewed === undefined || Boolean(r.reviewedAt) === filter.reviewed) &&
        (!filter.from || r.runAt >= new Date(filter.from)) &&
        (!filter.to || r.runAt <= new Date(filter.to)),
    );
  }

  private snapshot(r: ReconciliationRow) {
    return {
      reconciliationId: r.id,
      runAt: r.runAt.toISOString(),
      periodFrom: r.periodFrom.toISOString(),
      periodTo: r.periodTo.toISOString(),
      checkedCount: r.checkedCount,
      anomalies: r.anomalies.map((a) => ({ ...a })),
    };
  }

  private async requireOpen(id: UUID): Promise<ReconciliationRow> {
    const r = await this.store.getReconciliation(id);
    if (!r) m6Fail('RECONCILIATION_NOT_FOUND', { reconciliationId: id });
    if (r.reviewedAt) m6Fail('RECONCILIATION_ALREADY_REVIEWED', { reconciliationId: id });
    return r;
  }

  /** Défi de signature « reviewed » (instantané calculé côté serveur). */
  async reviewChallenge(ctx: RequestContext, id: UUID): Promise<SignatureChallenge> {
    await this.p.authz.assert(ctx, 'm6.reconciliation.review');
    const r = await this.requireOpen(id);
    return this.p.esign.createChallenge(ctx, {
      target: {
        kind: 'entity_snapshot',
        entity: m6Ref('reconciliation', id),
        snapshot: this.snapshot(r) as never,
      },
      meaning: 'reviewed',
    });
  }

  /** `POST /reconciliations/{id}/review` : revue signée, échéance respectée. */
  async review(ctx: RequestContext, id: UUID, raw: unknown): Promise<ReconciliationRow> {
    const body = parseM6Input(m6ReviewReconciliationBodySchema, raw);
    await this.p.authz.assert(ctx, 'm6.reconciliation.review');
    const before = await this.requireOpen(id);
    return write(this.p, ctx, null, undefined, async (tctx: TxRequestContext) => {
      const signature = await this.p.esign.sign(tctx, body.esign as EsignProof);
      const row: ReconciliationRow = {
        ...before,
        reviewedById: ctx.actor.id,
        reviewedAt: this.p.clock.now(),
        reviewSignatureId: signature.id,
      };
      await this.store.saveReconciliation(tctx, row);
      const entity = m6Ref('reconciliation', id);
      const open = (await this.p.deadlines?.listForEntity?.(entity))?.find(
        (d) => d.rule === M6_RECONCILIATION_DAILY.code && d.status === 'open',
      );
      if (open && this.p.deadlines?.markMet) {
        await this.p.deadlines.markMet(tctx, open.id, {
          kind: 'entity_state',
          ref: `reconciliation:${id}:reviewed`,
        });
      }
      await audit(this.p, tctx, {
        action: 'sign',
        entity,
        before: { reviewed: false },
        after: { reviewed: true, signatureId: signature.id, anomalies: before.anomalies.length },
      });
      await publish(this.p, tctx, submissionReconciliationReviewed, {
        reconciliationId: id,
        anomalyCount: before.anomalies.length,
        signatureId: signature.id,
      });
      return row;
    });
  }
}
