/**
 * Gestionnaires MSW de la conservation (lot M0-29, écran E17) pour l'API simulée : règles de
 * conservation, documents admissibles, gels juridiques et demandes de destruction (en mémoire).
 * Données synthétiques.
 */
import { BiovigilError, type RequestContext, type UUID } from '@biovigil/contracts';
import { guardedResponse } from '@biovigil/testing';
import { http, HttpResponse, type HttpHandler } from 'msw';

const API = '/api/v1/m0';

/** Construit les gestionnaires ; à placer avant ceux de plateforme. */
export function createRetentionHandlers(
  contextOf: (request: Request) => RequestContext,
): HttpHandler[] {
  const need = (ctx: RequestContext, p: string) => {
    if (!ctx.actor.permissions.has(p)) throw new BiovigilError('FORBIDDEN', 'errors.forbidden');
  };
  const classes = [
    {
      code: 'PV_RECORDS_25Y',
      version: 1,
      titleFr: 'Dossiers de pharmacovigilance (25 ans)',
      titleEn: 'Pharmacovigilance records (25 years)',
      legalBasis: 'RAD C.01.020(2)',
      trigger: 'created',
      durationYears: 25,
      endAction: 'review',
      approvedBy: null,
      approvedAt: '2026-11-01T15:00:00.000Z',
    },
    {
      code: 'PRIVACY_INCIDENT_REGISTER',
      version: 1,
      titleFr: 'Registre des incidents de confidentialité',
      titleEn: 'Privacy incident register',
      legalBasis: 'RIC art. 8',
      trigger: 'created',
      durationYears: 5,
      endAction: 'review',
      approvedBy: null,
      approvedAt: '2026-11-01T15:00:00.000Z',
    },
  ];
  const eligible = [
    {
      id: '0190a000-0000-7000-8000-00000000f001' as UUID,
      number: 'BIO-DOC-2001-000001',
      title: 'Rapport synthétique échu',
      retentionClass: 'PV_RECORDS_25Y',
      retentionUntil: '2026-01-01T05:00:00.000Z',
    },
    {
      id: '0190a000-0000-7000-8000-00000000f002' as UUID,
      number: 'BIO-DOC-2001-000002',
      title: 'Formulaire synthétique échu',
      retentionClass: 'PV_RECORDS_25Y',
      retentionUntil: '2026-02-01T05:00:00.000Z',
    },
  ];
  const holds: Record<string, unknown>[] = [];
  const disposals: Record<string, unknown>[] = [];
  let seq = 0;
  return [
    http.get(`*${API}/retention-classes`, ({ request }) =>
      guardedResponse(request, async () => HttpResponse.json(classes)),
    ),
    http.get(`*${API}/retention/eligible`, ({ request }) =>
      guardedResponse(request, async () => {
        need(contextOf(request), 'core.disposal.request');
        return HttpResponse.json(eligible);
      }),
    ),
    http.get(`*${API}/legal-holds`, ({ request }) =>
      guardedResponse(request, async () => {
        need(contextOf(request), 'core.legal_hold.manage');
        return HttpResponse.json(holds);
      }),
    ),
    http.post(`*${API}/legal-holds`, ({ request }) =>
      guardedResponse(request, async () => {
        const ctx = contextOf(request);
        need(ctx, 'core.legal_hold.manage');
        const body = (await request.json()) as { scope: { documentIds: UUID[] }; reason: string };
        const h = {
          id: globalThis.crypto.randomUUID(),
          reason: body.reason,
          scope: body.scope,
          placedBy: ctx.actor.id,
          placedAt: new Date().toISOString(),
        };
        holds.push(h);
        for (const d of body.scope.documentIds) {
          const i = eligible.findIndex((e) => e.id === d);
          if (i >= 0) eligible.splice(i, 1);
        }
        return HttpResponse.json(h, { status: 201 });
      }),
    ),
    http.post(`*${API}/legal-holds/:id/release`, ({ request, params }) =>
      guardedResponse(request, async () => {
        const ctx = contextOf(request);
        need(ctx, 'core.legal_hold.manage');
        const h = holds.find((x) => x.id === params.id);
        if (!h) throw new BiovigilError('NOT_FOUND', 'errors.retention.hold_not_found');
        Object.assign(h, { releasedAt: new Date().toISOString(), releasedBy: ctx.actor.id });
        return HttpResponse.json(h);
      }),
    ),
    http.get(`*${API}/disposals`, ({ request }) =>
      guardedResponse(request, async () => {
        need(contextOf(request), 'core.disposal.request');
        return HttpResponse.json({ items: disposals, total: disposals.length });
      }),
    ),
    http.post(`*${API}/disposals`, ({ request }) =>
      guardedResponse(request, async () => {
        const ctx = contextOf(request);
        need(ctx, 'core.disposal.request');
        const body = (await request.json()) as { documentIds: UUID[]; justification: string };
        seq += 1;
        const d = {
          id: globalThis.crypto.randomUUID(),
          number: `BIO-DSP-2026-${String(seq).padStart(6, '0')}`,
          status: 'proposed',
          documentIds: body.documentIds,
          justification: body.justification,
          requestedBy: ctx.actor.id,
          createdAt: new Date().toISOString(),
        };
        disposals.unshift(d);
        return HttpResponse.json(d, { status: 201 });
      }),
    ),
  ];
}
