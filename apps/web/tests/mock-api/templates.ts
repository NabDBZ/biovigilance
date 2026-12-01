/**
 * Gestionnaires MSW du catalogue des gabarits de M0 (lot M0-34, écran E10) pour l'API simulée :
 * catalogue réel (`@biovigil/documents/templates`), création d'un gabarit en brouillon par le
 * simulacre documentaire. Données synthétiques.
 */
import { BiovigilError, documentViewSchema, type RequestContext } from '@biovigil/contracts';
import { coreTemplateCatalogue, coreTemplateContent } from '@biovigil/documents/templates';
import { guardedResponse, type InMemoryBusiness } from '@biovigil/testing';
import { http, HttpResponse, type HttpHandler } from 'msw';

const API = '/api/v1/m0';

/** Construit les gestionnaires ; à placer avant ceux de plateforme. */
export function createTemplateHandlers(
  biz: InMemoryBusiness,
  contextOf: (request: Request) => RequestContext,
): HttpHandler[] {
  return [
    http.get(`*${API}/templates/catalogue`, ({ request }) =>
      guardedResponse(request, async () => {
        if (!contextOf(request).actor.permissions.has('core.template.manage')) {
          throw new BiovigilError('FORBIDDEN', 'errors.forbidden');
        }
        return HttpResponse.json(coreTemplateCatalogue());
      }),
    ),
    http.post(`*${API}/templates/catalogue/:code`, ({ request, params }) =>
      guardedResponse(request, async () => {
        const def = coreTemplateCatalogue().find((t) => t.code === params.code);
        if (!def) throw new BiovigilError('NOT_FOUND', 'documents.errors.template_unknown');
        const body = (await request.json()) as {
          language: 'fr' | 'en';
          classificationCode: string;
        };
        const doc = await biz.documents.create(contextOf(request), {
          type: 'template',
          title: `${def.code} — ${body.language === 'fr' ? def.titleFr : def.titleEn}`,
          module: 'm0',
          language: body.language,
          classificationCode: body.classificationCode,
          source: {
            kind: 'generated',
            tiptapJson: coreTemplateContent(def.code, body.language) as never,
          },
        });
        return HttpResponse.json(documentViewSchema.parse(doc), { status: 201 });
      }),
    ),
  ];
}
