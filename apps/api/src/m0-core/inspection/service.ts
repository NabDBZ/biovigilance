/**
 * Sessions d'inspection et revue de la piste d'audit (lot M0-22 ; REQ-M0-023, REQ-M0-024,
 * REQ-M0-047).
 *
 * - **Ouverture** (`core.inspection.manage`) : chaque inspecteur est un compte actif qui tient le
 *   rôle `read_only_auditor` et dont la date de fin d'accès couvre toute la session (M0 §4.1).
 * - **Éléments remis** : version de document ou export ; un export d'audit demandé par
 *   l'inspecteur pendant la session y est ajouté automatiquement.
 * - **Clôture** : plus aucun élément ; la session reste consultable.
 * - **Échantillon de revue** : tirage pseudo-aléatoire **reproductible** (graine consignée)
 *   parmi les événements visibles d'une période, plus des filtres ciblés (signatures,
 *   démasquages, changements de configuration, suppressions logiques, attributions).
 *
 * Chaque écriture est auditée et publie `core.inspection.*` dans sa transaction.
 *
 * @packageDocumentation
 */
import type {
  m0Api} from '@biovigil/contracts';
import {
  BiovigilError,
  coreInspectionClosed,
  coreInspectionOpened,
  type AuditAction,
  type AuditEventView,
  type AuditExportFormat,
  type AuditQuery,
  type AuditService,
  type AuthzService,
  type EventBus,
  type Page,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import type { Prisma, PrismaClient } from '@prisma/client';
import type { z } from 'zod';

/** Type d'entité auditée d'une session d'inspection. */
export const INSPECTION_ENTITY_TYPE = 'inspection_session';
/** Rôle exigé des inspecteurs. */
export const INSPECTOR_ROLE = 'read_only_auditor';
const MANAGE = 'core.inspection.manage';

/** Vue d'une session. */
export type InspectionSessionView = z.infer<typeof m0Api.inspectionSessionViewSchema>;
type ItemProvided = InspectionSessionView['itemsProvided'][number];

/** Actions des filtres ciblés de la revue d'audit (risque élevé). */
export const TARGETED_REVIEW_ACTIONS: readonly AuditAction[] = [
  'sign',
  'signature_invalidated',
  'view_pii',
  'config_change',
  'soft_delete',
  'grant',
  'revoke',
  'dispose',
];

/** Dépendances. */
export interface InspectionServiceDeps {
  db: PrismaClient;
  audit: AuditService;
  events: EventBus;
  authz: Pick<AuthzService, 'can' | 'assert'>;
  now?: () => Date;
}

type Row = Prisma.InspectionSessionGetPayload<object>;

function iso(d: Date): string {
  return d.toISOString();
}

function toView(r: Row): InspectionSessionView {
  return {
    id: r.id as UUID,
    authority: r.authority,
    inspectorUserIds: r.inspectorUserIds as UUID[],
    openedBy: r.openedBy as UUID,
    startsAt: iso(r.startsAt),
    endsAt: iso(r.endsAt),
    itemsProvided: (r.itemsProvided as unknown as ItemProvided[]) ?? [],
    ...(r.closedAt ? { closedAt: iso(r.closedAt) } : {}),
  };
}

/** Générateur pseudo-aléatoire reproductible (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tirage sans remise de `size` éléments (ordre chronologique conservé). */
export function sampleOf<T>(items: readonly T[], size: number, seed: number): T[] {
  const idx = items.map((_, i) => i);
  const rnd = seededRandom(seed);
  for (let i = idx.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [idx[i], idx[j]] = [idx[j] as number, idx[i] as number];
  }
  return idx
    .slice(0, Math.min(size, idx.length))
    .sort((a, b) => a - b)
    .map((i) => items[i] as T);
}

/** Échantillon de revue de la piste d'audit. */
export interface AuditReviewSample {
  from: string;
  to: string;
  seed: number;
  population: number;
  sample: AuditEventView[];
  targeted: { action: AuditAction; count: number }[];
}

/** Service des sessions d'inspection. */
export class InspectionService {
  constructor(private readonly deps: InspectionServiceDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private tx<T>(
    ctx: RequestContext,
    fn: (tx: Prisma.TransactionClient, tctx: RequestContext & { tx: TxClient }) => Promise<T>,
  ) {
    return this.deps.db.$transaction((tx) => fn(tx, { ...ctx, tx: tx as unknown as TxClient }));
  }

  private async require(id: string): Promise<Row> {
    const row = await this.deps.db.inspectionSession.findUnique({ where: { id } });
    if (!row) throw new BiovigilError('NOT_FOUND', 'errors.inspection.not_found');
    return row;
  }

  /** Vrai si l'acteur est inspecteur de la session. */
  isInspector(ctx: RequestContext, row: { inspectorUserIds: string[] }): boolean {
    return row.inspectorUserIds.includes(ctx.actor.id);
  }

  async list(
    ctx: RequestContext,
    page: { cursor?: string; limit?: number } = {},
  ): Promise<Page<InspectionSessionView>> {
    await this.deps.authz.assert(ctx, MANAGE);
    const limit = Math.min(page.limit ?? 50, 200);
    const rows = await this.deps.db.inspectionSession.findMany({
      orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
    });
    return {
      items: rows.slice(0, limit).map(toView),
      ...(rows.length > limit ? { nextCursor: rows[limit - 1]?.id as string } : {}),
    };
  }

  /** Sessions dont l'acteur est inspecteur. */
  async mine(ctx: RequestContext): Promise<InspectionSessionView[]> {
    const rows = await this.deps.db.inspectionSession.findMany({
      where: { inspectorUserIds: { has: ctx.actor.id } },
      orderBy: [{ startsAt: 'desc' }],
      take: 50,
    });
    return rows.map(toView);
  }

  /** Session (gestionnaire ou inspecteur de la session). */
  async get(ctx: RequestContext, id: UUID): Promise<InspectionSessionView> {
    const row = await this.require(id);
    if (!this.isInspector(ctx, row)) await this.deps.authz.assert(ctx, MANAGE);
    return toView(row);
  }

  async open(
    ctx: RequestContext,
    input: z.infer<typeof m0Api.inspectionSessionBodySchema>,
  ): Promise<InspectionSessionView> {
    await this.deps.authz.assert(ctx, MANAGE);
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    const ids = [...new Set(input.inspectorUserIds)];
    if (ids.includes(ctx.actor.id)) {
      throw new BiovigilError('VALIDATION', 'errors.inspection.self_inspector');
    }
    const users = await this.deps.db.user.findMany({
      where: { id: { in: ids } },
      include: { roleAssignments: true },
    });
    for (const id of ids) {
      const u = users.find((x) => x.id === id);
      const now = this.now();
      const hasRole = u?.roleAssignments.some(
        (r) =>
          r.roleCode === INSPECTOR_ROLE &&
          !r.revokedAt &&
          r.validFrom <= now &&
          (!r.validTo || r.validTo >= endsAt),
      );
      if (!u || u.status !== 'active' || !hasRole) {
        throw new BiovigilError('VALIDATION', 'errors.inspection.inspector_role', { userId: id });
      }
      if (!u.accessExpiresAt || u.accessExpiresAt < endsAt) {
        throw new BiovigilError('VALIDATION', 'errors.inspection.inspector_access_expiry', {
          userId: id,
        });
      }
    }
    return this.tx(ctx, async (tx, tctx) => {
      const row = await tx.inspectionSession.create({
        data: {
          authority: input.authority,
          inspectorUserIds: ids,
          openedBy: ctx.actor.id,
          startsAt,
          endsAt,
        },
      });
      const view = toView(row);
      await this.deps.audit.record(tctx, {
        action: 'create',
        entity: { module: 'm0', type: INSPECTION_ENTITY_TYPE, id: view.id },
        after: {
          authority: view.authority,
          inspectorUserIds: view.inspectorUserIds,
          startsAt: view.startsAt,
          endsAt: view.endsAt,
        },
      });
      await this.deps.events.publish(tctx, coreInspectionOpened, {
        sessionId: view.id,
        authority: view.authority,
      });
      return view;
    });
  }

  private assertOpen(row: Row): void {
    const now = this.now();
    if (row.closedAt) throw new BiovigilError('INVALID_STATE', 'errors.inspection.closed');
    if (now < row.startsAt || now > row.endsAt) {
      throw new BiovigilError('INVALID_STATE', 'errors.inspection.outside_window');
    }
  }

  private async append(ctx: RequestContext, row: Row, item: Omit<ItemProvided, 'at' | 'by'>) {
    this.assertOpen(row);
    const before = (row.itemsProvided as unknown as ItemProvided[]) ?? [];
    const next: ItemProvided[] = [...before, { ...item, at: iso(this.now()), by: ctx.actor.id }];
    return this.tx(ctx, async (tx, tctx) => {
      const updated = await tx.inspectionSession.update({
        where: { id: row.id },
        data: { itemsProvided: next as unknown as Prisma.InputJsonValue },
      });
      await this.deps.audit.record(tctx, {
        action: 'update',
        entity: { module: 'm0', type: INSPECTION_ENTITY_TYPE, id: row.id as UUID },
        before: { itemsProvided: before.length },
        after: { itemsProvided: next.length },
        reason: 'Élément remis à l’inspecteur',
        metadata: {
          ...(item.documentVersionId ? { documentVersionId: item.documentVersionId } : {}),
          ...(item.exportId ? { exportId: item.exportId } : {}),
        },
      });
      return toView(updated);
    });
  }

  async addItem(
    ctx: RequestContext,
    id: UUID,
    input: z.infer<typeof m0Api.inspectionItemBodySchema>,
  ): Promise<InspectionSessionView> {
    await this.deps.authz.assert(ctx, MANAGE);
    const row = await this.require(id);
    if (input.documentVersionId) {
      const v = await this.deps.db.documentVersion.findUnique({
        where: { id: input.documentVersionId },
        select: { id: true },
      });
      if (!v) throw new BiovigilError('NOT_FOUND', 'errors.documents.versionNotFound');
    }
    return this.append(ctx, row, {
      ...(input.documentVersionId ? { documentVersionId: input.documentVersionId } : {}),
      ...(input.exportId ? { exportId: input.exportId } : {}),
    });
  }

  /**
   * Export d'audit demandé par un inspecteur de la session (lecture seule, sans PII), ajouté aux
   * éléments remis.
   */
  async exportForSession(
    ctx: RequestContext,
    id: UUID,
    filter: AuditQuery,
    format: AuditExportFormat,
  ): Promise<{ exportId: UUID; session: InspectionSessionView }> {
    const row = await this.require(id);
    if (!this.isInspector(ctx, row)) await this.deps.authz.assert(ctx, MANAGE);
    this.assertOpen(row);
    const { exportId } = await this.deps.audit.exportForInspection(ctx, filter, format);
    const session = await this.append(ctx, await this.require(id), { exportId });
    return { exportId, session };
  }

  async close(ctx: RequestContext, id: UUID): Promise<InspectionSessionView> {
    await this.deps.authz.assert(ctx, MANAGE);
    const row = await this.require(id);
    if (row.closedAt) throw new BiovigilError('INVALID_STATE', 'errors.inspection.closed');
    return this.tx(ctx, async (tx, tctx) => {
      const updated = await tx.inspectionSession.update({
        where: { id: row.id },
        data: { closedAt: this.now() },
      });
      await this.deps.audit.record(tctx, {
        action: 'status_change',
        entity: { module: 'm0', type: INSPECTION_ENTITY_TYPE, id: row.id as UUID },
        before: { closed: false },
        after: { closed: true },
      });
      await this.deps.events.publish(tctx, coreInspectionClosed, {
        sessionId: row.id as UUID,
        authority: row.authority,
      });
      return toView(updated);
    });
  }

  /**
   * Échantillon de revue (REQ-M0-024) : événements visibles de l'acteur dans la période (au plus
   * 5 000 lus), tirés avec une graine consignée, et comptes des filtres ciblés.
   */
  async reviewSample(
    ctx: RequestContext,
    input: {
      from: string;
      to: string;
      size?: number;
      seed?: number;
      module?: AuditQuery['module'];
    },
  ): Promise<AuditReviewSample> {
    await this.deps.authz.assert(ctx, 'core.audit.read');
    const filter: AuditQuery = {
      from: input.from,
      to: input.to,
      ...(input.module ? { module: input.module } : {}),
    };
    const population: AuditEventView[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.deps.audit.query(ctx, filter, {
        limit: 200,
        ...(cursor ? { cursor } : {}),
      });
      population.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor && population.length < 5000);
    const seed = input.seed ?? Math.floor(this.now().getTime() % 2_147_483_647);
    const counts = new Map<AuditAction, number>();
    for (const e of population) {
      if (TARGETED_REVIEW_ACTIONS.includes(e.action))
        counts.set(e.action, (counts.get(e.action) ?? 0) + 1);
    }
    return {
      from: input.from,
      to: input.to,
      seed,
      population: population.length,
      sample: sampleOf(population, Math.min(Math.max(input.size ?? 25, 1), 200), seed),
      targeted: TARGETED_REVIEW_ACTIONS.map((action) => ({
        action,
        count: counts.get(action) ?? 0,
      })),
    };
  }
}
