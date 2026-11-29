/**
 * Gestionnaires MSW des référentiels pour l'API simulée (lot M0-43, écran E13) : liste et fiche
 * de chaque type, création, modification motivée (validation et audit par le simulacre
 * `InMemoryReferentialService`, d'où l'historique servi par `createPlatformHandlers`), ajout
 * d'une désignation. Données synthétiques (`syntheticReferentialSeed`).
 */
import {
  REFERENTIAL_KINDS,
  referentialViewSchemas,
  type ReferentialKind,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  guardedResponse,
  syntheticReferentialSeed,
  type InMemoryBusiness,
} from '@biovigil/testing';
import { http, HttpResponse, type HttpHandler } from 'msw';

const API = '/api/v1/m0';
type Item = { id: UUID } & Record<string, unknown>;

/** Construit les gestionnaires ; à placer avant ceux de plateforme. */
export function createReferentialHandlers(
  biz: InMemoryBusiness,
  contextOf: (request: Request) => RequestContext,
): HttpHandler[] {
  const seed = syntheticReferentialSeed();
  const stores: Record<ReferentialKind, Map<UUID, Item>> = {
    product: new Map(seed.products.map((p) => [p.id, { ...p } as Item])),
    presentation: new Map(seed.presentations.map((p) => [p.id, { ...p } as Item])),
    substance: new Map(seed.substances.map((p) => [p.id, { ...p } as Item])),
    organization: new Map(seed.organizations.map((p) => [p.id, { ...p } as Item])),
    partner: new Map(seed.partners.map((p) => [p.id, { ...p } as Item])),
    person: new Map(seed.persons.map((p) => [p.id, { ...p } as Item])),
    authorization: new Map(seed.authorizations.map((p) => [p.id, { ...p } as Item])),
  };
  const view = (kind: ReferentialKind, item: Item) =>
    kind === 'product'
      ? {
          ...item,
          presentations: [...stores.presentation.values()].filter((p) => p.productId === item.id),
        }
      : item;
  const kindOf = (raw: unknown): ReferentialKind | undefined =>
    (REFERENTIAL_KINDS as readonly string[]).includes(String(raw))
      ? (raw as ReferentialKind)
      : undefined;
  const writable = (kind: ReferentialKind, item: Record<string, unknown>) => {
    const { presentations: _p, regulatoryRoles: _r, ...rest } = item;
    return kind === 'product' || kind === 'person' ? rest : item;
  };
  return [
    http.get(`*${API}/referentials/:kind`, ({ request, params }) => {
      const kind = kindOf(params.kind);
      if (!kind) return undefined;
      return guardedResponse(request, async () => {
        const items = [...stores[kind].values()].map((i) =>
          referentialViewSchemas[kind].parse(view(kind, i)),
        );
        return HttpResponse.json({ items, total: items.length });
      });
    }),
    http.get(`*${API}/referentials/:kind/:id`, ({ request, params }) => {
      const kind = kindOf(params.kind);
      if (!kind) return undefined;
      return guardedResponse(request, async () => {
        const item = stores[kind].get(params.id as UUID);
        if (!item) {
          return HttpResponse.json(
            { error: { code: 'NOT_FOUND', i18nKey: 'errors.not_found', correlationId: 'msw' } },
            { status: 404 },
          );
        }
        return HttpResponse.json(referentialViewSchemas[kind].parse(view(kind, item)));
      });
    }),
    http.post(`*${API}/referentials/:kind`, ({ request, params }) => {
      const kind = kindOf(params.kind);
      if (!kind) return undefined;
      return guardedResponse(request, async () => {
        const body = (await request.json()) as { data: Record<string, unknown> };
        const { id } = await biz.core.referentials.upsert(contextOf(request), kind, body.data);
        const item = { ...body.data, id } as Item;
        if (kind === 'person') item.regulatoryRoles = [];
        stores[kind].set(id, item);
        return HttpResponse.json(referentialViewSchemas[kind].parse(view(kind, item)), {
          status: 201,
        });
      });
    }),
    http.patch(`*${API}/referentials/:kind/:id`, ({ request, params }) => {
      const kind = kindOf(params.kind);
      if (!kind) return undefined;
      return guardedResponse(request, async () => {
        const body = (await request.json()) as { data: Record<string, unknown>; reason?: string };
        const current = stores[kind].get(params.id as UUID);
        if (!current) {
          return HttpResponse.json(
            { error: { code: 'NOT_FOUND', i18nKey: 'errors.not_found', correlationId: 'msw' } },
            { status: 404 },
          );
        }
        const next = { ...current, ...body.data, id: current.id } as Item;
        await biz.core.referentials.upsert(
          contextOf(request),
          kind,
          writable(kind, next),
          body.reason,
        );
        stores[kind].set(current.id, next);
        return HttpResponse.json(referentialViewSchemas[kind].parse(view(kind, next)));
      });
    }),
    http.post(`*${API}/referentials/person/:id/designations`, ({ request, params }) =>
      guardedResponse(request, async () => {
        const body = (await request.json()) as {
          role: string;
          validFrom: string;
          validTo?: string;
        };
        const person = stores.person.get(params.id as UUID);
        if (!person) {
          return HttpResponse.json(
            { error: { code: 'NOT_FOUND', i18nKey: 'errors.not_found', correlationId: 'msw' } },
            { status: 404 },
          );
        }
        const roles = (person.regulatoryRoles as unknown[] | undefined) ?? [];
        person.regulatoryRoles = [
          ...roles,
          {
            id: globalThis.crypto.randomUUID(),
            role: body.role,
            validFrom: body.validFrom,
            ...(body.validTo ? { validTo: body.validTo } : {}),
          },
        ];
        return HttpResponse.json(referentialViewSchemas.person.parse(person), { status: 201 });
      }),
    ),
  ];
}
