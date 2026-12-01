/**
 * Transmissions (§3.3) : mise en file d'un paquet signé, traitement par la file d'envoi (lot
 * M6-12) et annulation. Implémente {@link M6TransmissionProcessor} pour le travailleur.
 *
 * - **Une seule transmission en vol par dossier** (REQ-M6-010) : la suivante reste `queued`
 *   jusqu'à l'*ACK Receipt* de la précédente (`deferred`).
 * - **Idempotence** : clé `submissionId:packageVersion:channel` ; une seconde mise en file rend
 *   la transmission existante ; les reprises gardent la même clé et le même paquet.
 * - **Reprises limitées au transport** (au plus 3, délai exponentiel) : seulement pour une erreur
 *   survenue avant toute réception par le partenaire ; **jamais après le MDN** (REQ-M6-011).
 * - **Barrière** (§11.1) : un envoi `direct` n'a lieu que si la barrière est levée, ou vers le
 *   bac à sable local ; sinon la transmission bascule en mode paquet (`manual_pending`).
 * - **Intégrité** (REQ-M6-037) : manifeste et charge utile recontrôlés avant la mise en file et
 *   avant chaque envoi.
 *
 * @packageDocumentation
 */
import type {
  RequestContext,
  SubmissionChannel,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  M6_MAX_TRANSPORT_RETRIES,
  isChannelAllowedForAuthority,
  m6TransmitPackageBodySchema,
  submissionTransmissionCancelled,
  submissionTransmissionFailed,
  submissionTransmissionQueued,
  submissionTransmissionSent,
  type M6DirectModeGate,
  type M6Environment,
} from '@biovigil/contracts/m6';
import {
  As2TransportError,
  e2bEnvelopeOf,
  retryDelayMs,
  type As2SendResult,
  type As2Transport,
  type M6DispatchCandidate,
  type M6DispatchOutcome,
  type M6TransmissionProcessor,
} from '@biovigil/gateway';
import {
  sandboxEndpoint,
  type M6ModuleOptions,
  type M6SandboxEndpoint,
} from '../common/options.js';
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
import type { EnrollmentService } from '../enrollments/enrollment.service.js';
import { verifyPackageIntegrity } from '../packages/manifest.js';
import type { TransmissionRow } from '../store/model.js';
import { isInFlight, type M6Store } from '../store/store.js';

/** Taille maximale d'une transaction CESG (REQ-M6-012 : au-delà, support physique). */
export const M6_CESG_MAX_BYTES = 10 * 1024 ** 3;

const CESG_CHANNELS: readonly SubmissionChannel[] = ['CESG_AS2', 'CESG_USP', 'CESG_API'];

/** Crochet appelé après un envoi réussi (application d'un MDN synchrone, lot M6-14). */
export type SyncMdnHandler = (
  ctx: RequestContext,
  transmission: TransmissionRow,
  result: As2SendResult,
) => Promise<void>;

/** Transmissions et file d'envoi. */
/** Préparation d'un envoi manuel hors CESG (pièce, tâche, échéance de preuve). */
export interface ManualPrepareHandler {
  prepare(tctx: TxRequestContext, t: TransmissionRow): Promise<TransmissionRow | undefined>;
  /** Après la transaction (ex. envoi courriel automatique si permis). */
  after?(ctx: RequestContext, transmissionId: UUID): Promise<unknown>;
}

export class TransmissionService implements M6TransmissionProcessor {
  private syncMdnHandler?: SyncMdnHandler;
  private manualHandler?: ManualPrepareHandler;

  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
    private readonly enrollments: EnrollmentService,
    private readonly transport: As2Transport | undefined,
    private readonly options: M6ModuleOptions,
    /** Contexte du système (travailleur), pour les traitements sans utilisateur. */
    private readonly systemContext: () => RequestContext,
  ) {}

  /** Branche le traitement des MDN synchrones (service des accusés). */
  onSyncMdn(handler: SyncMdnHandler): void {
    this.syncMdnHandler = handler;
  }

  /** Préparation propre aux canaux hors CESG à l'entrée en `manual_pending` (M6-17 à M6-19). */
  onManual(handler: ManualPrepareHandler): void {
    this.manualHandler = handler;
  }

  /**
   * `POST /packages/{id}/transmit` : met en file un paquet `signed`. Le mode est `direct`
   * seulement si la barrière est levée (ou en bac à sable, `sandbox: true`, environnement
   * `test`) ; sinon `package`.
   */
  async queue(
    ctx: RequestContext,
    packageId: UUID,
    raw: unknown,
    opts: { sandbox?: boolean } = {},
  ): Promise<{
    transmission: TransmissionRow;
    directModeGate: M6DirectModeGate;
    replayed: boolean;
  }> {
    const body = parseM6Input(m6TransmitPackageBodySchema, raw);
    await this.p.authz.assert(ctx, 'm6.transmission.send');
    const pkg = await this.store.getPackage(packageId);
    if (!pkg) m6Fail('PACKAGE_NOT_FOUND', { packageId });
    const submission = await this.store.getSubmission(pkg.submissionId);
    if (!submission) m6Fail('SUBMISSION_NOT_FOUND', { submissionId: pkg.submissionId });
    if (pkg.status !== 'signed') {
      m6Fail('PACKAGE_INVALID_STATE', { packageId, status: pkg.status });
    }
    if (!isChannelAllowedForAuthority(submission.authority, body.channel)) {
      m6Fail('CHANNEL_NOT_ALLOWED', { channel: body.channel, authority: submission.authority });
    }
    if (CESG_CHANNELS.includes(body.channel) && pkg.totalBytes > M6_CESG_MAX_BYTES) {
      m6Fail('CHANNEL_NOT_ALLOWED', { channel: body.channel, proposedChannel: 'physical_media' });
    }
    const sandbox = opts.sandbox ? this.requireSandbox(body.channel, body.environment) : undefined;
    const gate = await this.enrollments.evaluateGate(
      body.channel,
      submission.authority,
      body.environment,
    );
    const key = `${submission.id}:${pkg.packageVersion}:${body.channel}`;
    const existing = await this.store.findTransmissionByIdempotencyKey(key);
    if (existing) return { transmission: existing, directModeGate: gate, replayed: true };

    const files = await this.store.listPackageFiles(pkg.id);
    const integrity = await verifyPackageIntegrity(this.p, ctx, pkg, files);
    if (!integrity.ok) {
      // REQ-M6-037 : la mise en file est bloquée et l'événement est audité.
      await this.p.transactions.run(ctx, (tctx) =>
        audit(this.p, tctx, {
          action: 'status_change',
          entity: m6Ref('submission_package', pkg.id),
          after: { queueRefused: true },
          metadata: { errorCode: integrity.code },
        }),
      );
      m6Fail(
        'PACKAGE_HASH_MISMATCH',
        { packageId, check: integrity.code },
        'm6.errors.hash_mismatch',
      );
    }

    const mode = sandbox || gate.allowed ? 'direct' : 'package';
    // E2B : lot N.1.2 lu dans l'en-tête du message (rapprochement de l'ACK, M6-16).
    const e2b =
      body.channel === 'CVP_AS2' ? e2bEnvelopeOf(integrity.payload.toString('utf8')) : undefined;
    const transmission = await write(this.p, ctx, null, undefined, async (tctx) => {
      const row: TransmissionRow = {
        id: newId(this.p.clock),
        submissionId: submission.id,
        packageId: pkg.id,
        ...(pkg.dossierId ? { dossierId: pkg.dossierId } : {}),
        channel: body.channel,
        environment: body.environment,
        mode,
        attempt: 1,
        idempotencyKey: key,
        status: 'queued',
        queuedAt: this.p.clock.now(),
        initiatedById: ctx.actor.id,
        ...(e2b ? { e2bBatchNumber: e2b.batchNumber } : {}),
      };
      await this.store.insertTransmission(tctx, row);
      await this.store.updateSubmission(tctx, {
        ...submission,
        channel: body.channel,
        status: 'queued',
      });
      await audit(this.p, tctx, {
        action: 'submit',
        entity: m6Ref('transmission', row.id),
        after: {
          status: 'queued',
          channel: row.channel,
          mode,
          environment: row.environment,
          sandbox: Boolean(sandbox),
        },
        metadata: { packageId: pkg.id, submissionId: submission.id },
      });
      await publish(this.p, tctx, submissionTransmissionQueued, this.payload(row));
      return row;
    });
    return { transmission, directModeGate: gate, replayed: false };
  }

  private requireSandbox(
    channel: SubmissionChannel,
    environment: M6Environment,
  ): M6SandboxEndpoint {
    const endpoint = sandboxEndpoint(this.options, channel);
    if (!endpoint || environment !== 'test') {
      m6Fail('DIRECT_MODE_BLOCKED', { missing: ['enrollment_in_production'], sandbox: false });
    }
    return endpoint;
  }

  private payload(t: TransmissionRow, errorCode?: string) {
    return {
      transmissionId: t.id,
      submissionId: t.submissionId,
      channel: t.channel,
      mode: t.mode,
      environment: t.environment,
      attempt: t.attempt,
      ...(t.sentAt ? { sentAt: t.sentAt.toISOString() } : {}),
      ...(errorCode ? { errorCode } : {}),
    };
  }

  /** Transmission en vol qui bloque le dossier, s'il y en a une autre. */
  private async blocker(t: TransmissionRow): Promise<TransmissionRow | undefined> {
    if (!t.dossierId) return undefined;
    const others = await this.store.listTransmissions({ dossierId: t.dossierId });
    return others.find((o) => o.id !== t.id && isInFlight(o.status));
  }

  /** Transmissions à traiter (balayage du travailleur). */
  async listDispatchable(): Promise<M6DispatchCandidate[]> {
    const rows = await this.store.listTransmissions({ status: ['queued', 'failed_transport'] });
    const seen = new Set<string>();
    const out: M6DispatchCandidate[] = [];
    for (const t of rows) {
      if (t.status === 'failed_transport' && !t.nextRetryAt) continue;
      if (t.status === 'queued' && t.dossierId) {
        if (seen.has(t.dossierId)) continue;
        seen.add(t.dossierId);
      }
      out.push({
        transmissionId: t.id,
        attempt: t.attempt,
        ...(t.dossierId ? { dossierId: t.dossierId } : {}),
        ...(t.nextRetryAt ? { nextRetryAt: t.nextRetryAt.toISOString() } : {}),
      });
    }
    return out;
  }

  /** Traite une transmission (travailleur). */
  async dispatch(transmissionId: string): Promise<M6DispatchOutcome> {
    const ctx = this.systemContext();
    const t = await this.store.getTransmission(transmissionId as UUID);
    if (!t) m6Fail('TRANSMISSION_NOT_FOUND', { transmissionId });
    const now = this.p.clock.now();
    if (t.status === 'failed_transport') {
      if (!t.nextRetryAt) return { kind: 'skipped', transmissionId, status: t.status };
      if (t.nextRetryAt.getTime() > now.getTime()) {
        return { kind: 'skipped', transmissionId, status: t.status };
      }
    } else if (t.status !== 'queued') {
      return { kind: 'skipped', transmissionId, status: t.status };
    }
    const blocker = t.status === 'queued' ? await this.blocker(t) : undefined;
    if (blocker) return { kind: 'deferred', transmissionId, blockedBy: blocker.id };

    const submission = await this.store.getSubmission(t.submissionId);
    if (!submission) m6Fail('SUBMISSION_NOT_FOUND', { submissionId: t.submissionId });
    const sandbox = t.environment === 'test' ? sandboxEndpoint(this.options, t.channel) : undefined;
    const gate = await this.enrollments.evaluateGate(
      t.channel,
      submission.authority,
      t.environment,
    );
    if (t.mode === 'package' || (!sandbox && !gate.allowed) || !this.transport) {
      return this.toManual(ctx, t, t.mode === 'direct' ? 'DIRECT_MODE_BLOCKED' : undefined);
    }

    const pkg = t.packageId ? await this.store.getPackage(t.packageId) : undefined;
    const files = pkg ? await this.store.listPackageFiles(pkg.id) : [];
    const integrity = pkg ? await verifyPackageIntegrity(this.p, ctx, pkg, files) : undefined;
    if (!pkg || !integrity?.ok) {
      return this.fail(
        ctx,
        t,
        integrity && !integrity.ok ? integrity.code : 'PACKAGE_MISSING',
        false,
      );
    }
    const endpoint = sandbox as M6SandboxEndpoint;
    const sending: TransmissionRow = { ...t, status: 'sending' };
    delete sending.nextRetryAt;
    await this.p.transactions.run(ctx, async (tctx) => {
      await this.store.updateTransmission(tctx, sending);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m6Ref('transmission', t.id),
        before: { status: t.status },
        after: { status: 'sending', attempt: t.attempt, engine: this.transport?.engine ?? null },
      });
    });

    let result: As2SendResult;
    try {
      const single = files.length === 1 && !pkg.tarGzRef ? files[0] : undefined;
      result = await this.transport.send({
        endpointUrl: endpoint.url,
        as2From: endpoint.as2From,
        as2To: endpoint.as2To,
        subject: `BioVigil ${t.channel} ${t.id}`,
        payload: integrity.payload,
        contentType: single ? single.mime : 'application/gzip',
        fileName: single ? single.fileName : `${pkg.topLevelFolder ?? pkg.id}.tar.gz`,
        ...(endpoint.routingHeaders ? { routingHeaders: endpoint.routingHeaders } : {}),
        ...(this.options.sandbox?.asyncMdnUrl
          ? { asyncMdnUrl: this.options.sandbox.asyncMdnUrl }
          : {}),
        ...(t.messageId ? { messageId: t.messageId } : {}),
      });
    } catch (e) {
      const err = e instanceof As2TransportError ? e : new As2TransportError('AS2_UNKNOWN', false);
      return this.fail(ctx, sending, err.code, err.retryable);
    }

    const sentAt = this.p.clock.now();
    const sent: TransmissionRow = {
      ...sending,
      status: 'sent_awaiting_mdn',
      sentAt,
      messageId: result.messageId,
      mic: result.mic,
    };
    await this.p.transactions.run(ctx, async (tctx) => {
      await this.store.updateTransmission(tctx, sent);
      await this.store.updateSubmission(tctx, { ...submission, status: 'sent', sentAt });
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m6Ref('transmission', t.id),
        before: { status: 'sending' },
        after: {
          status: 'sent_awaiting_mdn',
          messageId: result.messageId,
          httpStatus: result.httpStatus,
        },
      });
      await publish(this.p, tctx, submissionTransmissionSent, this.payload(sent));
    });
    if (result.syncMdn && this.syncMdnHandler) await this.syncMdnHandler(ctx, sent, result);
    return { kind: 'sent', transmissionId };
  }

  /** Mode paquet : `manual_pending` + tâche d'envoi manuel (téléversement USP, portail). */
  private async toManual(
    ctx: RequestContext,
    t: TransmissionRow,
    errorCode?: string,
  ): Promise<M6DispatchOutcome> {
    await this.p.transactions.run(ctx, async (tctx) => {
      let row: TransmissionRow = {
        ...t,
        mode: 'package',
        status: 'manual_pending',
        ...(errorCode ? { lastErrorCode: errorCode } : {}),
      };
      const prepared = this.manualHandler ? await this.manualHandler.prepare(tctx, row) : undefined;
      if (prepared) row = prepared;
      await this.store.updateTransmission(tctx, row);
      if (!prepared) {
        await this.p.tasks.create(tctx, {
          type: 'm6.manual.upload_package',
          entity: m6Ref('transmission', t.id),
          assigneeRole: 'regulatory_affairs',
        });
      }
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m6Ref('transmission', t.id),
        before: { status: t.status, mode: t.mode },
        after: { status: 'manual_pending', mode: 'package' },
        ...(errorCode ? { metadata: { errorCode } } : {}),
      });
    });
    if (this.manualHandler?.after) await this.manualHandler.after(ctx, t.id);
    return { kind: 'manual', transmissionId: t.id };
  }

  /** Erreur de transport : reprise (≤ 3) si elle survient avant réception, sinon échec définitif. */
  private async fail(
    ctx: RequestContext,
    t: TransmissionRow,
    errorCode: string,
    retryable: boolean,
  ): Promise<M6DispatchOutcome> {
    const delay = retryable ? retryDelayMs(t.attempt + 1) : undefined;
    const now = this.p.clock.now();
    const row: TransmissionRow = {
      ...t,
      status: 'failed_transport',
      lastErrorCode: errorCode,
      ...(delay !== undefined
        ? { attempt: t.attempt + 1, nextRetryAt: new Date(now.getTime() + delay) }
        : {}),
    };
    if (delay === undefined) delete row.nextRetryAt;
    await this.p.transactions.run(ctx, async (tctx) => {
      await this.store.updateTransmission(tctx, row);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m6Ref('transmission', t.id),
        before: { status: t.status },
        after: { status: 'failed_transport', attempt: row.attempt, retry: delay !== undefined },
        metadata: { errorCode },
      });
      if (delay === undefined) {
        await publish(this.p, tctx, submissionTransmissionFailed, this.payload(row, errorCode));
      }
    });
    if (delay === undefined) return { kind: 'failed', transmissionId: t.id, errorCode };
    return {
      kind: 'retry',
      transmissionId: t.id,
      attempt: row.attempt,
      nextRetryAt: (row.nextRetryAt as Date).toISOString(),
      errorCode,
    };
  }

  /**
   * Accusés en retard (`M6_MDN_OVERDUE`, `M6_CESG_HC_ACK_OVERDUE`) : crée une tâche (une seule
   * fois par transmission) et **ne renvoie jamais** (REQ-M6-011). Seuils en heures d'horloge
   * (« heures ouvrables » : QO-84, valeur prudente).
   */
  async checkOverdue(
    thresholds: { mdnHours: number; hcAckHours: number } = { mdnHours: 1, hcAckHours: 4 },
  ): Promise<{ transmissionId: string; taskType: string }[]> {
    const ctx = this.systemContext();
    const now = this.p.clock.now().getTime();
    const created: { transmissionId: string; taskType: string }[] = [];
    const rows = await this.store.listTransmissions({
      status: ['sent_awaiting_mdn', 'mdn_received', 'gateway_ack'],
    });
    for (const t of rows) {
      if (t.lastErrorCode === 'MDN_OVERDUE' || t.lastErrorCode === 'HC_ACK_OVERDUE') continue;
      let since: number | undefined;
      let code: 'MDN_OVERDUE' | 'HC_ACK_OVERDUE';
      let taskType: string;
      if (t.status === 'sent_awaiting_mdn') {
        since = t.sentAt?.getTime();
        code = 'MDN_OVERDUE';
        taskType = 'm6.fda.contact_esg_helpdesk';
        if (since === undefined || now - since < thresholds.mdnHours * 3_600_000) continue;
      } else {
        if (t.channel === 'CVP_AS2') continue; // ACK E2B : règle M6_E2B_ACK_OVERDUE (M6-22).
        const mdn = (await this.store.listAcknowledgements(t.id)).find((a) => a.type === 'as2_mdn');
        since = (mdn?.receivedAt ?? t.sentAt)?.getTime();
        code = 'HC_ACK_OVERDUE';
        taskType = 'm6.cesg.contact_hc';
        if (since === undefined || now - since < thresholds.hcAckHours * 3_600_000) continue;
      }
      await this.p.transactions.run(ctx, async (tctx) => {
        await this.store.updateTransmission(tctx, { ...t, lastErrorCode: code });
        await this.p.tasks.create(tctx, {
          type: taskType,
          entity: m6Ref('transmission', t.id),
          assigneeRole: 'regulatory_affairs',
          priority: 'high',
        });
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: m6Ref('transmission', t.id),
          before: { status: t.status },
          after: { status: t.status, alert: code, resent: false },
        });
      });
      created.push({ transmissionId: t.id, taskType });
    }
    return created;
  }

  /** `POST /transmissions/{id}/cancel` (raison obligatoire). */
  async cancel(ctx: RequestContext, id: UUID, reason: string): Promise<TransmissionRow> {
    return write(this.p, ctx, 'm6.transmission.cancel', undefined, async (tctx) => {
      const t = await this.store.getTransmission(id);
      if (!t) m6Fail('TRANSMISSION_NOT_FOUND', { transmissionId: id });
      if (['hc_validation_failed', 'accepted', 'rejected', 'cancelled'].includes(t.status)) {
        m6Fail('TRANSMISSION_INVALID_STATE', { transmissionId: id, status: t.status });
      }
      const row: TransmissionRow = { ...t, status: 'cancelled' };
      delete row.nextRetryAt;
      await this.store.updateTransmission(tctx, row);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m6Ref('transmission', id),
        before: { status: t.status },
        after: { status: 'cancelled' },
        reason,
      });
      await publish(this.p, tctx, submissionTransmissionCancelled, this.payload(row));
      return row;
    });
  }

  /** Nombre maximal de tentatives (1 + reprises). */
  static readonly MAX_ATTEMPTS = 1 + M6_MAX_TRANSPORT_RETRIES;
}
