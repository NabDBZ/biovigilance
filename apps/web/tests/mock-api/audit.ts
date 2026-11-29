/**
 * Gestionnaires MSW de la piste d'audit et de l'espace inspecteur pour l'API simulée (lot M0-22,
 * écran E14) : recherche multicritère, vérification de la chaîne, export, échantillon de revue,
 * sessions d'inspection (en mémoire). Données synthétiques.
 */
import {
  BiovigilError,
  auditEventViewSchema,
  chainVerificationResultSchema,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import { guardedResponse, type InMemoryBusiness } from '@biovigil/testing';
import { http, HttpResponse, type HttpHandler } from 'msw';

const API = '/api/v1/m0';

interface Session {
  id: UUID;
  authority: string;
  inspectorUserIds: UUID[];
  openedBy: UUID;
  startsAt: string;
  endsAt: string;
  itemsProvided: { documentVersionId?: UUID; exportId?: UUID; at: string; by: UUID }[];
  closedAt?: string;
}

/** Construit les gestionnaires ; à placer avant ceux de plateforme. */
export function createAuditHandlers(
  biz: InMemoryBusiness,
  contextOf: (request: Request) => RequestContext,
): HttpHandler[] {
  const sessions = new Map<UUID, Session>();
  const can = (ctx: RequestContext, p: string) => ctx.actor.permissions.has(p);
  const need = (ctx: RequestContext, p: string) => {
    if (!can(ctx, p)) throw new BiovigilError('FORBIDDEN', 'errors.forbidden', { permission: p });
  };
  const listParam = (url: URL, k: string) => url.searchParams.get(k)?.split(',').filter(Boolean);
  return [
    http.get(`*${API}/audit-events`, ({ request }) =>
      guardedResponse(request, async () => {
        const url = new URL(request.url);
        const g = (k: string) => url.searchParams.get(k) ?? undefined;
        const entityId = g('entityId');
        const page = await biz.core.audit.query(
          contextOf(request),
          {
            ...(entityId && g('entityModule') && g('entityType')
              ? {
                  entity: {
                    module: g('entityModule') as never,
                    type: g('entityType') as string,
                    id: entityId as UUID,
                  },
                }
              : {}),
            ...(g('module') ? { module: g('module') as never } : {}),
            ...(g('actorId') ? { actorId: g('actorId') as UUID } : {}),
            ...(listParam(url, 'actions') ? { actions: listParam(url, 'actions') as never } : {}),
            ...(g('from') ? { from: g('from') as string } : {}),
            ...(g('to') ? { to: g('to') as string } : {}),
          },
          { limit: Number(g('limit') ?? 50), ...(g('cursor') ? { cursor: g('cursor') } : {}) },
        );
        return HttpResponse.json({
          ...page,
          items: page.items.map((e) => auditEventViewSchema.parse(e)),
        });
      }),
    ),
    http.post(`*${API}/audit-chain/verify`, ({ request }) =>
      guardedResponse(request, async () => {
        need(contextOf(request), 'core.audit.verify_chain');
        return HttpResponse.json(
          chainVerificationResultSchema.parse(await biz.core.audit.verifyChain({})),
        );
      }),
    ),
    http.post(`*${API}/audit-events/exports`, ({ request }) =>
      guardedResponse(request, async () => {
        const body = (await request.json()) as { filter: object; format: 'csv' | 'jsonl' };
        const r = await biz.core.audit.exportForInspection(
          contextOf(request),
          body.filter,
          body.format,
        );
        return HttpResponse.json(r, { status: 202 });
      }),
    ),
    http.get(`*${API}/audit-review/sample`, ({ request }) =>
      guardedResponse(request, async () => {
        const url = new URL(request.url);
        const ctx = contextOf(request);
        const from = url.searchParams.get('from') ?? '';
        const to = url.searchParams.get('to') ?? '';
        const page = await biz.core.audit.query(ctx, { from, to }, { limit: 200 });
        const size = Number(url.searchParams.get('size') ?? 25);
        const seed = Number(url.searchParams.get('seed') ?? 1);
        const sample = page.items.filter((_, i) => (i * 7 + seed) % 3 === 0).slice(0, size);
        const targeted = ['sign', 'view_pii', 'config_change', 'soft_delete'].map((action) => ({
          action,
          count: page.items.filter((e) => e.action === action).length,
        }));
        return HttpResponse.json({
          from,
          to,
          seed,
          population: page.items.length,
          sample: sample.map((e) => auditEventViewSchema.parse(e)),
          targeted,
        });
      }),
    ),
    http.get(`*${API}/inspection-sessions`, ({ request }) =>
      guardedResponse(request, async () => {
        need(contextOf(request), 'core.inspection.manage');
        const items = [...sessions.values()];
        return HttpResponse.json({ items, total: items.length });
      }),
    ),
    http.get(`*${API}/inspection-sessions/mine`, ({ request }) =>
      guardedResponse(request, async () => {
        const me = contextOf(request).actor.id;
        return HttpResponse.json(
          [...sessions.values()].filter((s) => s.inspectorUserIds.includes(me)),
        );
      }),
    ),
    http.get(`*${API}/inspection-sessions/:id`, ({ request, params }) =>
      guardedResponse(request, async () => {
        const ctx = contextOf(request);
        const s = sessions.get(params.id as UUID);
        if (!s) throw new BiovigilError('NOT_FOUND', 'errors.inspection.not_found');
        if (!s.inspectorUserIds.includes(ctx.actor.id)) need(ctx, 'core.inspection.manage');
        return HttpResponse.json(s);
      }),
    ),
    http.post(`*${API}/inspection-sessions`, ({ request }) =>
      guardedResponse(request, async () => {
        const ctx = contextOf(request);
        need(ctx, 'core.inspection.manage');
        const body = (await request.json()) as Omit<Session, 'id' | 'openedBy' | 'itemsProvided'>;
        const s: Session = {
          ...body,
          id: globalThis.crypto.randomUUID() as UUID,
          openedBy: ctx.actor.id,
          itemsProvided: [],
        };
        sessions.set(s.id, s);
        return HttpResponse.json(s, { status: 201 });
      }),
    ),
    http.post(`*${API}/inspection-sessions/:id/audit-exports`, ({ request, params }) =>
      guardedResponse(request, async () => {
        const ctx = contextOf(request);
        const s = sessions.get(params.id as UUID);
        if (!s) throw new BiovigilError('NOT_FOUND', 'errors.inspection.not_found');
        if (s.closedAt) throw new BiovigilError('INVALID_STATE', 'errors.inspection.closed');
        const body = (await request.json()) as { filter: object; format: 'csv' | 'jsonl' };
        const { exportId } = await biz.core.audit.exportForInspection(
          ctx,
          body.filter,
          body.format,
        );
        s.itemsProvided.push({ exportId, at: new Date().toISOString(), by: ctx.actor.id });
        return HttpResponse.json({ exportId, session: s }, { status: 201 });
      }),
    ),
    http.post(`*${API}/inspection-sessions/:id/close`, ({ request, params }) =>
      guardedResponse(request, async () => {
        need(contextOf(request), 'core.inspection.manage');
        const s = sessions.get(params.id as UUID);
        if (!s) throw new BiovigilError('NOT_FOUND', 'errors.inspection.not_found');
        s.closedAt = new Date().toISOString();
        return HttpResponse.json(s);
      }),
    ),
  ];
}
