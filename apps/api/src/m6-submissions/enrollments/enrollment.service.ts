/**
 * Registre des démarches externes et barrière du mode direct (lot M6-04 ; §11.1, REQ-M6-002,
 * REQ-M6-007, REQ-M6-022). Le mode `direct` d'un canal n'est permis que si la barrière est
 * levée (démarches en production, certificat actif, OQ/PQ M7, double approbation RA + QA,
 * flag global) ; sinon le canal reste en mode `package` (paquet à télécharger). Aucune
 * transmission réelle n'est possible tant que P-01 (CESG) ou P-03 (TPMO) et la qualification
 * M7 ne sont pas levées.
 *
 * @packageDocumentation
 */
import {
  type RequestContext,
  type SubmissionAuthority,
  type SubmissionChannel,
  type UUID,
} from '@biovigil/contracts';
import {
  M6_CHANNELS_BY_AUTHORITY,
  M6_DIRECT_MODE_FLAG,
  M6_ENROLLMENT_KINDS,
  M6_ENVIRONMENTS,
  m6UpdateEnrollmentBodySchema,
  submissionChannelModeChanged,
  submissionEnrollmentStatusChanged,
  type M6DirectModeGate,
  type M6EnrollmentKind,
  type M6Environment,
} from '@biovigil/contracts/m6';
import {
  M6_CESG_API_HC_ROUTING_FLAG,
  directModeBlockedKey,
  evaluateDirectModeGate,
  missingEnrollments,
  preApprovalMissing,
} from '@biovigil/gateway';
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
import type { ChannelConfigRow, EnrollmentRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';

/** Vue d'une démarche externe (`m6EnrollmentViewSchema`). */
export function enrollmentView(e: EnrollmentRow) {
  return {
    id: e.id,
    kind: e.kind,
    ...(e.environment ? { environment: e.environment } : {}),
    status: e.status,
    ...(e.ownerPersonId ? { ownerPersonId: e.ownerPersonId } : {}),
    ...(e.startedAt ? { startedAt: e.startedAt.toISOString() } : {}),
    ...(e.testPassedAt ? { testPassedAt: e.testPassedAt.toISOString() } : {}),
    ...(e.productionAt ? { productionAt: e.productionAt.toISOString() } : {}),
    ...(e.expiresAt ? { expiresAt: e.expiresAt.toISOString() } : {}),
    evidenceDocumentIds: e.evidenceDocumentIds,
    ...(e.notes ? { notes: e.notes } : {}),
  };
}

/** Démarches externes et barrière du mode direct. */
export class EnrollmentService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
  ) {}

  /** Liste des démarches (§9 « Démarches externes »). */
  async list(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm6.profile.read');
    return (await this.store.listEnrollments()).map(enrollmentView);
  }

  /** `PUT /enrollments/{kind}` : état, preuves (obligatoires pour `test_passed`/`production`). */
  async update(ctx: RequestContext, kind: M6EnrollmentKind, raw: unknown) {
    const body = parseM6Input(m6UpdateEnrollmentBodySchema, raw);
    return write(this.p, ctx, 'm6.enrollment.manage', undefined, async (tctx) => {
      const before = await this.store.getEnrollment(kind, body.environment);
      const now = this.p.clock.now();
      const row: EnrollmentRow = {
        id: before?.id ?? newId(this.p.clock),
        kind,
        ...(body.environment ? { environment: body.environment } : {}),
        status: body.status,
        ...(body.ownerPersonId ? { ownerPersonId: body.ownerPersonId as UUID } : {}),
        startedAt:
          before?.startedAt ?? (body.status === 'not_started' ? undefined : now) ?? undefined,
        ...(body.status === 'test_passed'
          ? { testPassedAt: now }
          : before?.testPassedAt
            ? { testPassedAt: before.testPassedAt }
            : {}),
        ...(body.status === 'production'
          ? { productionAt: now }
          : before?.productionAt
            ? { productionAt: before.productionAt }
            : {}),
        ...(body.expiresAt ? { expiresAt: new Date(body.expiresAt) } : {}),
        evidenceDocumentIds: (body.evidenceDocumentIds ??
          before?.evidenceDocumentIds ??
          []) as UUID[],
        ...(body.notes ? { notes: body.notes } : {}),
      };
      if (!row.startedAt) delete row.startedAt;
      await this.store.saveEnrollment(tctx, row);
      await audit(this.p, tctx, {
        action: before ? 'update' : 'create',
        entity: m6Ref('external_enrollment', row.id),
        before: before ? { status: before.status } : null,
        after: { kind, status: row.status, environment: row.environment ?? null },
        reason: body.reason,
      });
      await publish(this.p, tctx, submissionEnrollmentStatusChanged, {
        kind,
        ...(row.environment ? { environment: row.environment } : {}),
        status: row.status,
      });
      return enrollmentView(row);
    });
  }

  /** Barrière du mode direct pour un canal × autorité × environnement (§11.1). */
  async evaluateGate(
    channel: SubmissionChannel,
    authority: SubmissionAuthority,
    environment: M6Environment,
  ): Promise<M6DirectModeGate> {
    const cfg = await this.store.findChannel(channel, authority, environment);
    const certificate = cfg?.certificateId
      ? await this.store.getCertificate(cfg.certificateId)
      : undefined;
    const flags = {
      [M6_DIRECT_MODE_FLAG]: await this.p.settings.flag(M6_DIRECT_MODE_FLAG),
      [M6_CESG_API_HC_ROUTING_FLAG]: await this.p.settings.flag(M6_CESG_API_HC_ROUTING_FLAG),
    };
    const connectorQualified = cfg?.validationRecordId
      ? await this.p.qualifications.isQualified(cfg.validationRecordId)
      : false;
    return evaluateDirectModeGate({
      channel,
      environment,
      now: this.p.clock.now(),
      enrollments: await this.store.listEnrollments(),
      channelConfig: cfg ?? null,
      certificate: certificate ?? null,
      connectorQualified,
      flags,
    });
  }

  private async requireChannel(id: UUID): Promise<ChannelConfigRow> {
    const cfg = await this.store.getChannel(id);
    if (!cfg) m6Fail('CHANNEL_DISABLED', { channelConfigId: id });
    return cfg;
  }

  /**
   * Demande RA du mode direct (`PUT /channels/{id}` avec `mode = direct`) : refusée tant qu'une
   * condition autre que la co-approbation QA manque (`DIRECT_MODE_BLOCKED`, clé i18n du premier
   * motif, ex. `m6.errors.enrollment_not_production`). Le canal reste en mode `package`.
   */
  async requestDirectMode(ctx: RequestContext, channelConfigId: UUID, reason: string) {
    const out = await write(this.p, ctx, 'm6.channel.configure', undefined, async (tctx) => {
      const cfg = await this.requireChannel(channelConfigId);
      const gate = await this.evaluateGate(cfg.channel, cfg.authority, cfg.environment);
      const missing = preApprovalMissing(gate);
      if (missing.length > 0) {
        // Le refus est tracé (transaction validée), puis signalé à l'appelant.
        await audit(this.p, tctx, {
          action: 'config_change',
          entity: m6Ref('channel_config', cfg.id),
          after: { requestedMode: 'direct', refused: true },
          reason,
          metadata: {
            missing: [...missing],
            missingEnrollments: missingEnrollments({
              channel: cfg.channel,
              environment: cfg.environment,
              enrollments: await this.store.listEnrollments(),
              now: this.p.clock.now(),
            }),
          },
        });
        return { refused: missing, row: undefined };
      }
      const row: ChannelConfigRow = {
        ...cfg,
        approvedById: ctx.actor.id,
        approvedAt: this.p.clock.now(),
      };
      await this.store.saveChannel(tctx, row);
      await audit(this.p, tctx, {
        action: 'config_change',
        entity: m6Ref('channel_config', cfg.id),
        before: { mode: cfg.mode },
        after: { mode: cfg.mode, raApproved: true },
        reason,
      });
      return { refused: undefined, row };
    });
    if (out.refused) {
      m6Fail(
        'DIRECT_MODE_BLOCKED',
        { missing: [...out.refused] },
        directModeBlockedKey(out.refused),
      );
    }
    return out.row as ChannelConfigRow;
  }

  /**
   * Co-approbation QA (`POST /channels/{id}/approve-direct`, signature `approved`) : le canal
   * passe en mode `direct` seulement si la barrière complète est levée.
   */
  async approveDirectMode(
    ctx: RequestContext,
    channelConfigId: UUID,
    esign: { challengeId: UUID; idToken: string },
    reason: string,
  ) {
    return write(this.p, ctx, 'm6.channel.approve_direct', undefined, async (tctx) => {
      const cfg = await this.requireChannel(channelConfigId);
      if (!cfg.approvedById || cfg.approvedById === ctx.actor.id) {
        m6Fail(
          'DIRECT_MODE_BLOCKED',
          { missing: ['dual_approval'] },
          directModeBlockedKey(['dual_approval']),
        );
      }
      const candidate: ChannelConfigRow = {
        ...cfg,
        qaApprovedById: ctx.actor.id,
        qaApprovedAt: this.p.clock.now(),
      };
      const gate = await this.evaluateGateFor(candidate);
      if (!gate.allowed) {
        m6Fail(
          'DIRECT_MODE_BLOCKED',
          { missing: [...gate.missing] },
          directModeBlockedKey(gate.missing),
        );
      }
      await this.p.esign.sign(tctx, { ...esign, reason });
      const row: ChannelConfigRow = { ...candidate, mode: 'direct', enabled: true };
      await this.store.saveChannel(tctx, row);
      await audit(this.p, tctx, {
        action: 'config_change',
        entity: m6Ref('channel_config', cfg.id),
        before: { mode: cfg.mode },
        after: { mode: 'direct' },
        reason,
        approvedBy: ctx.actor.id,
      });
      await publish(this.p, tctx, submissionChannelModeChanged, {
        channel: row.channel,
        authority: row.authority,
        mode: 'direct',
      });
      return row;
    });
  }

  private async evaluateGateFor(cfg: ChannelConfigRow): Promise<M6DirectModeGate> {
    const certificate = cfg.certificateId
      ? await this.store.getCertificate(cfg.certificateId)
      : undefined;
    return evaluateDirectModeGate({
      channel: cfg.channel,
      environment: cfg.environment,
      now: this.p.clock.now(),
      enrollments: await this.store.listEnrollments(),
      channelConfig: cfg,
      certificate: certificate ?? null,
      connectorQualified: cfg.validationRecordId
        ? await this.p.qualifications.isQualified(cfg.validationRecordId)
        : false,
      flags: {
        [M6_DIRECT_MODE_FLAG]: await this.p.settings.flag(M6_DIRECT_MODE_FLAG),
        [M6_CESG_API_HC_ROUTING_FLAG]: await this.p.settings.flag(M6_CESG_API_HC_ROUTING_FLAG),
      },
    });
  }

  /**
   * Données de départ (M6-01) : chaque démarche externe à `not_started` et chaque canal permis
   * (autorité × canal × environnement) en mode `package`, désactivé, **sans URL** : aucune URL
   * réelle de la FDA, de Santé Canada ou de Canada Vigilance n'est configurée par défaut.
   * Idempotent.
   */
  async seedDefaults(ctx: RequestContext): Promise<{ enrollments: number; channels: number }> {
    return this.p.transactions.run(ctx, async (tctx) => {
      let enrollments = 0;
      let channels = 0;
      for (const kind of M6_ENROLLMENT_KINDS) {
        if (await this.store.getEnrollment(kind, undefined)) continue;
        const id = newId(this.p.clock);
        await this.store.saveEnrollment(tctx, {
          id,
          kind,
          status: 'not_started',
          evidenceDocumentIds: [],
        });
        await audit(this.p, tctx, {
          action: 'create',
          entity: m6Ref('external_enrollment', id),
          after: { kind, status: 'not_started' },
          metadata: { seed: true },
        });
        enrollments += 1;
      }
      for (const [authority, list] of Object.entries(M6_CHANNELS_BY_AUTHORITY) as [
        SubmissionAuthority,
        readonly SubmissionChannel[],
      ][]) {
        for (const channel of list) {
          for (const environment of M6_ENVIRONMENTS) {
            if (await this.store.findChannel(channel, authority, environment)) continue;
            const id = newId(this.p.clock);
            await this.store.saveChannel(tctx, {
              id,
              channel,
              authority,
              environment,
              mode: 'package',
              enabled: false,
              healthStatus: 'unknown',
            });
            await audit(this.p, tctx, {
              action: 'create',
              entity: m6Ref('channel_config', id),
              after: { channel, authority, environment, mode: 'package', enabled: false },
              metadata: { seed: true },
            });
            channels += 1;
          }
        }
      }
      return { enrollments, channels };
    });
  }
}
