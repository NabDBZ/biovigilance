/**
 * Gestionnaires REST de la piste d'audit (`/api/v1/m0/...`, M0 §7.2), indépendants du cadriciel :
 * validation des entrées par les schémas Zod de `@biovigil/contracts` (`m0Api`), contrôle d'accès
 * par le service (refus par défaut), réponses conformes aux schémas de sortie.
 *
 * | Méthode | Chemin | Accès |
 * |---|---|---|
 * | GET | `/audit-events` | `core.audit.read` |
 * | GET | `/audit-events/entity/{module}/{type}/{id}` | `core.audit.read` + politique |
 * | POST | `/audit-events/exports` | `core.audit.export` (202) |
 * | POST | `/audit-chain/verify` | `core.audit.verify_chain` |
 * | GET | `/auth-events` | `core.audit.read` |
 *
 * @packageDocumentation
 */
import type { z } from 'zod';
import {
  BiovigilError,
  m0Api,
  type AuditEventView,
  type AuditQuery,
  type ChainVerificationResult,
  type EntityRef,
  type Page,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import type { AuthEventView } from '../query/reader.js';
import type { PostgresAuditService } from '../service.js';

function parse<S extends z.ZodTypeAny>(schema: S, value: unknown): z.infer<S> {
  const r = schema.safeParse(value ?? {});
  if (!r.success) {
    // Seuls les chemins fautifs sont renvoyés, jamais les valeurs.
    throw new BiovigilError('VALIDATION', 'errors.request.invalid', {
      paths: r.error.issues.map((i) => i.path.join('.') || '(racine)'),
    });
  }
  return r.data as z.infer<S>;
}

/** Service requis par les gestionnaires. */
export type AuditApiService = Pick<
  PostgresAuditService,
  'query' | 'history' | 'exportForInspection' | 'verifyAndReport' | 'authEvents'
>;

/** Gestionnaires REST de l'audit. */
export class AuditHttpHandlers {
  constructor(private readonly service: AuditApiService) {}

  /** `GET /audit-events`. */
  async listAuditEvents(ctx: RequestContext, query: unknown): Promise<Page<AuditEventView>> {
    const q = parse(m0Api.auditEventsQuerySchema, query);
    const { entityModule, entityType, entityId } = q;
    const entity =
      entityModule && entityType && entityId
        ? { module: entityModule, type: entityType, id: entityId as UUID }
        : undefined;
    if (!entity && (entityModule || entityType || entityId)) {
      throw new BiovigilError('VALIDATION', 'errors.request.invalid', {
        paths: ['entityModule', 'entityType', 'entityId'],
      });
    }
    const filter: AuditQuery = {
      ...(entity ? { entity } : {}),
      ...(q.module ? { module: q.module } : {}),
      ...(q.actorId ? { actorId: q.actorId } : {}),
      ...(q.actions ? { actions: q.actions } : {}),
      ...(q.from ? { from: q.from } : {}),
      ...(q.to ? { to: q.to } : {}),
    };
    return this.service.query(ctx, filter, {
      ...(q.cursor ? { cursor: q.cursor } : {}),
      ...(q.limit ? { limit: q.limit } : {}),
    });
  }

  /** `GET /audit-events/entity/{module}/{type}/{id}`. */
  async getEntityAuditHistory(ctx: RequestContext, params: unknown): Promise<AuditEventView[]> {
    const p = parse(m0Api.auditEntityParamsSchema, params);
    const entity: EntityRef = { module: p.module, type: p.type, id: p.id as UUID };
    return this.service.history(ctx, entity);
  }

  /** `POST /audit-events/exports` (202). */
  async exportAuditEvents(ctx: RequestContext, body: unknown): Promise<{ exportId: UUID }> {
    const b = parse(m0Api.auditExportBodySchema, body);
    return this.service.exportForInspection(ctx, b.filter as AuditQuery, b.format);
  }

  /** `POST /audit-chain/verify`. */
  async verifyAuditChain(ctx: RequestContext, body: unknown): Promise<ChainVerificationResult> {
    const b = parse(m0Api.auditChainVerifyBodySchema, body);
    return this.service.verifyAndReport(ctx, {
      ...(b.fromSeq ? { fromSeq: BigInt(b.fromSeq) } : {}),
      ...(b.toSeq ? { toSeq: BigInt(b.toSeq) } : {}),
    });
  }

  /** `GET /auth-events`. */
  async listAuthEvents(ctx: RequestContext, query: unknown): Promise<Page<AuthEventView>> {
    const q = parse(m0Api.authEventsQuerySchema, query);
    return this.service.authEvents(
      ctx,
      {
        ...(q.userId ? { userId: q.userId as UUID } : {}),
        ...(q.types ? { types: q.types } : {}),
        ...(q.from ? { from: q.from } : {}),
        ...(q.to ? { to: q.to } : {}),
      },
      { ...(q.cursor ? { cursor: q.cursor } : {}), ...(q.limit ? { limit: q.limit } : {}) },
    );
  }
}
