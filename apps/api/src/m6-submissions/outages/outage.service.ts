/**
 * Pannes de canal et repli (lot M6-20 ; §3.3, §6 `M6_FALLBACK_SWITCH`, §7 `/outages`,
 * `/transmissions/{id}/fallback`).
 *
 * - déclaration (`POST /outages`) : panne ouverte, événement `submission.channel.outage_declared`,
 *   puis pour chaque soumission dont l'échéance amont tombe dans moins de 24 h : tâche de repli
 *   `m6.fallback.switch` créée **immédiatement** (une seule par soumission et par panne) et règle
 *   `M6_FALLBACK_SWITCH` planifiée ;
 * - clôture (`PATCH /outages/{id}/close`) ;
 * - repli (`POST /transmissions/{id}/fallback`) : nouvelle transmission sur un autre canal permis,
 *   liée à l'ancienne (`fallbackOfId`) et à la panne (`outageId`). L'ancienne est annulée avec la
 *   raison ; **jamais après le MDN** (pas de renvoi, REQ-M6-011). Aucune transmission n'est
 *   envoyée par ce service : la nouvelle suit la file normale (mode paquet par défaut).
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  M6_FALLBACK_SWITCH,
  isChannelAllowedForAuthority,
  m6CloseOutageBodySchema,
  m6DeclareOutageBodySchema,
  m6FallbackBodySchema,
  submissionChannelOutageClosed,
  submissionChannelOutageDeclared,
  submissionTransmissionFallbackStarted,
  type m6OutageViewSchema,
} from '@biovigil/contracts/m6';
import type { z } from 'zod';
import {
  audit,
  m6Fail,
  m6Ref,
  parseM6Input,
  publish,
  write,
  newId,
  type M6Platform,
} from '../common/platform.js';
import type { OutageRow, SubmissionRow, TransmissionRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';
import type { TransmissionService } from '../transmissions/transmission.service.js';

/** Vue d'une panne. */
export type M6OutageView = z.infer<typeof m6OutageViewSchema>;

/** Horizon (ms) de menace d'une échéance amont : 24 h. */
export const M6_FALLBACK_HORIZON_MS = 24 * 60 * 60 * 1000;

/** États après lesquels aucun renvoi n'est permis (MDN reçu ou au-delà). */
const NO_RESEND = [
  'mdn_received',
  'gateway_ack',
  'hc_receipt_received',
  'hc_validation_failed',
  'accepted',
  'rejected',
  'cancelled',
  'manual_recorded',
];

const TERMINAL_SUBMISSION = ['acknowledged', 'rejected', 'cancelled'];

/** Vue d'une panne (ligne → contrat). */
export function outageView(o: OutageRow, threatened: UUID[]): M6OutageView {
  return {
    id: o.id,
    channel: o.channel,
    ...(o.authority ? { authority: o.authority } : {}),
    startedAt: o.startedAt.toISOString(),
    ...(o.endedAt ? { endedAt: o.endedAt.toISOString() } : {}),
    source: o.source,
    declaredById: o.declaredById,
    description: o.description,
    ...(o.externalRef ? { externalRef: o.externalRef } : {}),
    threatenedSubmissionIds: threatened,
  };
}

/** Pannes et repli. */
export class OutageService {
  /** Tâches de repli déjà créées (panne:soumission) ; l'échéance ouverte sert de garde durable. */
  private readonly handled = new Set<string>();

  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
    private readonly transmissions: TransmissionService,
  ) {}

  /** Soumissions dont l'échéance amont est menacée par la panne (< 24 h, non respectée). */
  async threatened(ctx: RequestContext, o: OutageRow): Promise<SubmissionRow[]> {
    if (!this.p.deadlines) return [];
    const now = this.p.clock.now().getTime();
    const out: SubmissionRow[] = [];
    for (const s of await this.store.listSubmissions()) {
      if (s.channel !== o.channel || (o.authority && s.authority !== o.authority)) continue;
      if (TERMINAL_SUBMISSION.includes(s.status) || !s.deadlineId) continue;
      const d = await this.p.deadlines.get(ctx, s.deadlineId);
      if (!d || d.status !== 'open') continue;
      if (Date.parse(d.dueAt) - now < M6_FALLBACK_HORIZON_MS) out.push(s);
    }
    return out;
  }

  private async view(ctx: RequestContext, o: OutageRow): Promise<M6OutageView> {
    const t = o.endedAt ? [] : await this.threatened(ctx, o);
    return outageView(
      o,
      t.map((s) => s.id),
    );
  }

  /** Crée la tâche de repli (une par soumission et par panne). */
  private async createFallbackTasks(
    ctx: RequestContext,
    tctx: TxRequestContext,
    o: OutageRow,
  ): Promise<UUID[]> {
    const created: UUID[] = [];
    for (const s of await this.threatened(ctx, o)) {
      const entity = m6Ref('submission', s.id);
      const key = `${o.id}:${s.id}`;
      if (this.handled.has(key)) continue;
      const open = await this.p.deadlines?.listForEntity?.(entity);
      if (open?.some((d) => d.rule === M6_FALLBACK_SWITCH.code && d.status === 'open')) continue;
      this.handled.add(key);
      const deadline = this.p.deadlines?.schedule
        ? await this.p.deadlines.schedule(tctx, {
            rule: M6_FALLBACK_SWITCH.code,
            entity,
            day0: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(
              this.p.clock.now(),
            ),
            day0At: this.p.clock.now().toISOString(),
            owner: { role: 'pv_head' },
          })
        : undefined;
      await this.p.tasks.create(tctx, {
        type: 'm6.fallback.switch',
        entity,
        assigneeRole: s.sourceModule === 'm4' ? 'qp_rsd' : 'pv_head',
        ...(deadline ? { deadlineId: deadline.id, dueAt: deadline.dueAt } : {}),
        titleParams: { channel: o.channel },
      });
      created.push(s.id);
    }
    return created;
  }

  /** `POST /outages`. */
  async declare(ctx: RequestContext, raw: unknown): Promise<M6OutageView> {
    const body = parseM6Input(m6DeclareOutageBodySchema, raw);
    const row: OutageRow = {
      id: newId(this.p.clock),
      channel: body.channel,
      ...(body.authority ? { authority: body.authority } : {}),
      startedAt: body.startedAt ? new Date(body.startedAt) : this.p.clock.now(),
      source: body.source,
      declaredById: ctx.actor.id,
      description: body.description,
      ...(body.externalRef ? { externalRef: body.externalRef } : {}),
    };
    await write(this.p, ctx, 'm6.outage.manage', undefined, async (tctx) => {
      await this.store.saveOutage(tctx, row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m6Ref('channel_outage', row.id),
        after: { channel: row.channel, authority: row.authority ?? null, source: row.source },
      });
      await publish(this.p, tctx, submissionChannelOutageDeclared, {
        channel: row.channel,
        ...(row.authority ? { authority: row.authority } : {}),
        outageId: row.id,
      });
      await this.createFallbackTasks(ctx, tctx, row);
    });
    return this.view(ctx, row);
  }

  /** `PATCH /outages/{id}/close`. */
  async close(ctx: RequestContext, id: UUID, raw: unknown): Promise<M6OutageView> {
    const body = parseM6Input(m6CloseOutageBodySchema, raw);
    const before = await this.store.getOutage(id);
    if (!before) m6Fail('OUTAGE_NOT_FOUND', { outageId: id });
    if (before.endedAt) m6Fail('OUTAGE_INVALID_STATE', { outageId: id });
    const row: OutageRow = {
      ...before,
      endedAt: body.endedAt ? new Date(body.endedAt) : this.p.clock.now(),
    };
    await write(this.p, ctx, 'm6.outage.manage', undefined, async (tctx) => {
      await this.store.saveOutage(tctx, row);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m6Ref('channel_outage', id),
        before: { open: true },
        after: { open: false, endedAt: row.endedAt?.toISOString() ?? null },
        reason: body.reason,
      });
      await publish(this.p, tctx, submissionChannelOutageClosed, {
        channel: row.channel,
        ...(row.authority ? { authority: row.authority } : {}),
        outageId: id,
      });
    });
    return this.view(ctx, row);
  }

  /** `GET /outages`. */
  async list(
    ctx: RequestContext,
    filter: { open?: boolean; channels?: string[] } = {},
  ): Promise<M6OutageView[]> {
    await this.p.authz.assert(ctx, 'm6.transmission.read');
    const out: M6OutageView[] = [];
    for (const o of await this.store.listOutages()) {
      if (filter.open !== undefined && Boolean(!o.endedAt) !== filter.open) continue;
      if (filter.channels && !filter.channels.includes(o.channel)) continue;
      out.push(await this.view(ctx, o));
    }
    return out;
  }

  /** Panne ouverte qui touche le canal (et l'autorité) d'une transmission. */
  async openOutageFor(
    channel: TransmissionRow['channel'],
    authority: SubmissionRow['authority'],
  ): Promise<OutageRow | undefined> {
    return (await this.store.listOutages()).find(
      (o) => !o.endedAt && o.channel === channel && (!o.authority || o.authority === authority),
    );
  }

  /** `POST /transmissions/{id}/fallback`. */
  async startFallback(ctx: RequestContext, id: UUID, raw: unknown): Promise<TransmissionRow> {
    const body = parseM6Input(m6FallbackBodySchema, raw);
    await this.p.authz.assert(ctx, 'm6.transmission.fallback');
    const t = await this.store.getTransmission(id);
    if (!t) m6Fail('TRANSMISSION_NOT_FOUND', { transmissionId: id });
    const s = await this.store.getSubmission(t.submissionId);
    if (!s) m6Fail('SUBMISSION_NOT_FOUND', { submissionId: t.submissionId });
    if (NO_RESEND.includes(t.status)) {
      m6Fail('RESEND_NOT_ALLOWED', { transmissionId: id, status: t.status });
    }
    if (body.channel === t.channel || !isChannelAllowedForAuthority(s.authority, body.channel)) {
      m6Fail('FALLBACK_CHANNEL_INVALID', { channel: body.channel, authority: s.authority });
    }
    if (!t.packageId) m6Fail('PACKAGE_NOT_FOUND', { transmissionId: id });
    const outage = await this.openOutageFor(t.channel, s.authority);
    // L'ancienne transmission libère le verrou du dossier ; la nouvelle est mise en file.
    await this.transmissions.cancel(ctx, id, `Repli : ${body.reason}`);
    const { transmission } = await this.transmissions.queue(ctx, t.packageId as UUID, {
      channel: body.channel,
      environment: t.environment,
    });
    const linked: TransmissionRow = {
      ...transmission,
      fallbackOfId: id,
      ...(outage ? { outageId: outage.id } : {}),
    };
    await write(this.p, ctx, null, undefined, async (tctx) => {
      await this.store.updateTransmission(tctx, linked);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m6Ref('transmission', linked.id),
        after: { fallbackOf: id, channel: linked.channel, outageId: outage?.id ?? null },
        reason: body.reason,
      });
      await publish(this.p, tctx, submissionTransmissionFallbackStarted, {
        transmissionId: linked.id,
        submissionId: linked.submissionId,
        channel: linked.channel,
        mode: linked.mode,
        environment: linked.environment,
        attempt: linked.attempt,
      });
    });
    return linked;
  }

  /**
   * Passe périodique (travailleur) : crée les tâches de repli manquantes pour les pannes
   * ouvertes dont une échéance amont est entrée dans l'horizon de 24 h depuis la déclaration.
   */
  async checkThreatened(ctx: RequestContext): Promise<UUID[]> {
    const all: UUID[] = [];
    for (const o of await this.store.listOutages()) {
      if (o.endedAt) continue;
      await this.p.transactions.run(ctx, async (tctx) => {
        all.push(...(await this.createFallbackTasks(ctx, tctx, o)));
      });
    }
    return all;
  }
}
