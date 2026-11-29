/**
 * Mode inspecteur (M7-22 ; REQ-M7-013, REQ-M7-017, REQ-M7-022, REQ-M7-023).
 *
 * M0 tient la session d'inspection, la garde de périmètre, le masquage et le journal des
 * consultations (INT-08) ; M7 relie l'inspection à la session M0 et en garde la trace
 * (`m7_inspector_session` : périmètre, fenêtre, justification), avec :
 * - ouverture par `pv_head`, `qa` ou `qp_rsd` (◐ : inspections du BSC seulement), pour un
 *   compte `read_only_auditor`, fenêtre bornée (`inspection.session.started`) ; révocation
 *   (`inspection.session.revoked`) ;
 * - {@link InspectorService.assertAccess} : garde de périmètre et d'expiration appliquée aux
 *   écrans d'inspection de M7 (hors périmètre, après l'expiration, après révocation : refus) ;
 *   chaque consultation est inscrite à la piste d'audit ;
 * - copie conforme (`POST /sessions/:id/copies`) : métadonnées de la version (hachage,
 *   signatures), historique de la piste d'audit et filigrane « Copie pour inspection — nom —
 *   date » ; l'élément est consigné dans le journal de M0.
 *
 * @packageDocumentation
 */
import type { IsoInstant, RequestContext, UUID } from '@biovigil/contracts';
import {
  inspectionSessionRevoked,
  inspectionSessionStarted,
  m7InspectorCopyBodySchema,
  m7InspectorSessionBodySchema,
} from '@biovigil/contracts/m7';
import {
  audit,
  iso,
  m7Fail,
  m7Ref,
  newId,
  parseM7Input,
  publish,
  write,
  type M7Platform,
} from '../common/platform.js';
import { hasRole, isoOrNull, torontoIsoDate } from '../common/records.js';
import type { InspectionsService } from '../inspections/inspections.service.js';
import type { M7Store } from '../store/store.js';

interface SessionRow extends Record<string, unknown> {
  id: string;
  inspectionId: string | null;
  userId: string;
  scopeModules: string[];
  startsAt: Date;
  endsAt: Date;
  openedById: string;
  justification: string;
  m0SessionId: string | null;
  revokedAt: Date | null;
}

const view = (r: SessionRow) => ({
  id: r.id,
  inspectionId: r.inspectionId,
  m0SessionId: r.m0SessionId as string,
  userId: r.userId,
  scopeModules: [...r.scopeModules],
  startsAt: iso(r.startsAt),
  endsAt: iso(r.endsAt),
  openedById: r.openedById,
  revokedAt: isoOrNull(r.revokedAt),
});

/** Libellé de l'autorité de M0 pour une inspection de M7. */
const AUTHORITY: Record<string, string> = {
  HC_GVP: 'Santé Canada — inspection BPV',
  HC_GMP: 'Santé Canada — inspection BPF',
  HC_OCS: 'Santé Canada — Bureau des substances contrôlées',
  other: 'Autre autorité',
};

/** Service du mode inspecteur. */
export class InspectorService {
  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
    private readonly inspections: InspectionsService,
  ) {}

  /** `POST /inspections/:id/sessions` (délégué à M0). */
  async open(ctx: RequestContext, inspectionId: string, raw: unknown) {
    const body = parseM7Input(m7InspectorSessionBodySchema, raw);
    const insp = await this.inspections.require(inspectionId);
    if (insp.status === 'closed') m7Fail('invalid_transition', { from: 'closed', to: 'session' });
    if (
      !hasRole(ctx, 'pv_head', 'qa') &&
      !(hasRole(ctx, 'qp_rsd') && insp.authority === 'HC_OCS')
    ) {
      m7Fail('forbidden', { authority: insp.authority });
    }
    if ((await this.p.directory.usersWithRole('read_only_auditor')).indexOf(body.userId) < 0) {
      m7Fail('invalid_input', { field: 'userId', expected: 'read_only_auditor' });
    }
    await this.p.authz.assert(ctx, 'm7.inspector_session.open');
    const m0 = await this.p.inspectionSessions.open(ctx, {
      authority: AUTHORITY[insp.authority] ?? insp.authority,
      inspectorUserIds: [body.userId],
      startsAt: body.startsAt,
      endsAt: body.endsAt,
    });
    return write(this.p, ctx, null, async (tctx) => {
      const row = await this.store.insert<SessionRow>(tctx, 'm7InspectorSession', {
        id: newId(this.p.clock),
        inspectionId,
        userId: body.userId,
        scopeModules: body.scopeModules,
        startsAt: new Date(body.startsAt),
        endsAt: new Date(body.endsAt),
        openedById: ctx.actor.id,
        justification: body.justification,
        m0SessionId: m0.id,
        revokedAt: null,
      });
      await audit(this.p, tctx, {
        action: 'grant',
        entity: m7Ref('inspector_session', row.id),
        after: {
          inspectionId,
          userId: body.userId,
          scopeModules: body.scopeModules,
          endsAt: body.endsAt,
          m0SessionId: m0.id,
        },
      });
      await publish(this.p, tctx, inspectionSessionStarted, {
        sessionId: row.id as UUID,
        inspectionId: inspectionId as UUID,
        occurredAt: iso(this.p.clock.now()) as IsoInstant,
        actorId: ctx.actor.id,
      });
      return view(row);
    });
  }

  /** `DELETE /sessions/:id` : révocation (la ligne est conservée). */
  async revoke(ctx: RequestContext, id: string) {
    const cur = await this.store.get<SessionRow>('m7InspectorSession', id);
    if (!cur) m7Fail('not_found', { entity: 'inspector_session' });
    if (cur.revokedAt) return view(cur);
    await this.p.authz.assert(ctx, 'm7.inspector_session.open');
    if (cur.m0SessionId) await this.p.inspectionSessions.close(ctx, cur.m0SessionId as UUID);
    return write(this.p, ctx, null, async (tctx) => {
      const now = this.p.clock.now();
      const next = await this.store.update<SessionRow>(tctx, 'm7InspectorSession', id, {
        revokedAt: now,
      });
      await audit(this.p, tctx, {
        action: 'revoke',
        entity: m7Ref('inspector_session', id),
        before: { revokedAt: null },
        after: { revokedAt: iso(now) },
      });
      await publish(this.p, tctx, inspectionSessionRevoked, {
        sessionId: id as UUID,
        ...(cur.inspectionId ? { inspectionId: cur.inspectionId as UUID } : {}),
        occurredAt: iso(now) as IsoInstant,
        actorId: ctx.actor.id,
      });
      return view(next);
    });
  }

  /** Session en vigueur de l'inspecteur pour un module, sinon `FORBIDDEN` (tests négatifs). */
  private async active(userId: string, module: string): Promise<SessionRow> {
    const now = this.p.clock.now().getTime();
    const rows = await this.store.list<SessionRow>('m7InspectorSession', { userId });
    const ok = rows.find(
      (s) =>
        !s.revokedAt &&
        s.startsAt.getTime() <= now &&
        now <= s.endsAt.getTime() &&
        s.scopeModules.includes(module),
    );
    if (!ok) {
      const expired = rows.some((s) => s.scopeModules.includes(module) && now > s.endsAt.getTime());
      m7Fail('forbidden', { cause: expired ? 'session_expired' : 'out_of_scope', module });
    }
    return ok;
  }

  /**
   * Garde du mode inspecteur : lecture seule, périmètre et fenêtre de la session ; chaque
   * consultation est auditée (journal des consultations de M7 ; M0 tient le sien).
   */
  async assertAccess(
    ctx: RequestContext,
    module: string,
    entity: { type: string; id: string },
    write_ = false,
  ) {
    if (!hasRole(ctx, 'read_only_auditor')) return;
    if (write_) m7Fail('forbidden', { cause: 'read_only' });
    const s = await this.active(ctx.actor.id, module);
    await write(this.p, ctx, null, (tctx) =>
      audit(this.p, tctx, {
        action: 'export',
        entity: m7Ref('inspector_session', s.id),
        metadata: { consultation: true, module, entityType: entity.type, entityId: entity.id },
      }),
    );
    return { sessionId: s.id };
  }

  /** `POST /sessions/:id/copies` : copie conforme avec métadonnées, historique et filigrane. */
  async copy(ctx: RequestContext, sessionId: string, raw: unknown) {
    const body = parseM7Input(m7InspectorCopyBodySchema, raw);
    const s = await this.store.get<SessionRow>('m7InspectorSession', sessionId);
    if (!s) m7Fail('not_found', { entity: 'inspector_session' });
    if (s.revokedAt || this.p.clock.now() > s.endsAt)
      m7Fail('forbidden', { cause: 'session_expired' });
    await this.p.authz.assert(ctx, 'm7.inspector_session.open');
    const v = await this.p.documents.getVersion(ctx, body.documentVersionId);
    if (!v) m7Fail('not_found', { entity: 'document_version' });
    const history = (
      await this.p.audit
        .history(ctx, { module: 'm0', type: 'document_version', id: v.id })
        .catch(() => [])
    ).map((e) => ({
      at: e.at,
      action: e.action,
      actorId: e.actor.id,
    }));
    const watermark = `Copie pour inspection — ${s.userId} — ${torontoIsoDate(this.p.clock.now())}`;
    if (s.m0SessionId) await this.p.inspectionSessions.addItem(ctx, s.m0SessionId as UUID, v.id);
    await write(this.p, ctx, null, (tctx) =>
      audit(this.p, tctx, {
        action: 'export',
        entity: m7Ref('inspector_session', sessionId),
        metadata: { documentVersionId: v.id, watermark: true, trueCopy: true },
      }),
    );
    return {
      sessionId,
      documentVersionId: v.id,
      watermark,
      metadata: {
        version: v.version,
        status: v.status,
        hashSha256: v.hashSha256 ?? null,
        signatures: v.signatures.map((x) => ({
          id: x.id,
          meaning: x.meaning,
          signedAt: x.signedAt,
        })),
      },
      history,
    };
  }

  async listSessions(ctx: RequestContext, inspectionId: string) {
    await this.p.authz.assert(ctx, 'm7.inspection.manage');
    return {
      items: (await this.store.list<SessionRow>('m7InspectorSession', { inspectionId })).map(view),
      nextCursor: null,
    };
  }
}
