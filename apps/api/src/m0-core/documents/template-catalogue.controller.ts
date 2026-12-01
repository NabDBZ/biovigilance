/**
 * Catalogue des gabarits fournis par M0 (lot M0-34 ; §10.1, REQ-M0-033) :
 * `GET /templates/catalogue` (codes, titres FR/EN, plan de signatures) et
 * `POST /templates/catalogue/{code}` (`{language, classificationCode}`) qui crée le gabarit comme
 * document `template` en brouillon, à faire signer avant usage. Endpoints ajoutés (demande de
 * contrat `2026-11-29-m0-templates-catalogue`).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import {
  BiovigilError,
  documentViewSchema,
  signatureMeaningSchema,
  type ApiRouteDef,
  type CreateDocumentInput,
} from '@biovigil/contracts';
import type { DocumentRepository } from '@biovigil/documents/repository';
import { coreTemplateCatalogue, coreTemplateContent } from '@biovigil/documents/templates';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import { DOCUMENT_REPOSITORY } from './tokens.js';

/** Entrée du catalogue. */
export const coreTemplateDefSchema = z
  .object({
    code: z.string(),
    titleFr: z.string(),
    titleEn: z.string(),
    signaturePlan: z.array(
      z
        .object({
          order: z.number().int(),
          meaning: signatureMeaningSchema,
          role: z.string().optional(),
        })
        .strict(),
    ),
  })
  .strict();

/** Corps de `POST /templates/catalogue/{code}`. */
export const instantiateTemplateBodySchema = z
  .object({ language: z.enum(['fr', 'en']), classificationCode: z.string().min(1) })
  .strict();

const BASE = '/api/v1/m0';

/** Endpoints ajoutés par M0-34. */
export const TEMPLATE_CATALOGUE_ROUTES: readonly ApiRouteDef[] = [
  {
    module: 'm0',
    method: 'get',
    path: `${BASE}/templates/catalogue`,
    operationId: 'listCoreTemplates',
    summary: 'Catalogue des gabarits de M0 (FR/EN, plan de signatures)',
    access: 'core.template.manage',
    responses: [{ status: 200, description: 'Succès', schema: z.array(coreTemplateDefSchema) }],
    tags: ['templates'],
  },
  {
    module: 'm0',
    method: 'post',
    path: `${BASE}/templates/catalogue/{code}`,
    operationId: 'instantiateCoreTemplate',
    summary: 'Créer un gabarit de M0 (brouillon à signer)',
    access: 'core.template.manage',
    request: {
      params: z.object({ code: z.string() }),
      body: instantiateTemplateBodySchema,
    },
    responses: [{ status: 201, description: 'Créé', schema: documentViewSchema }],
    tags: ['templates'],
  },
];

/** Catalogue des gabarits de M0. */
@Controller('api/v1/m0/templates/catalogue')
export class TemplateCatalogueController {
  constructor(@Inject(DOCUMENT_REPOSITORY) private readonly repository: DocumentRepository) {}

  @Get()
  @RequirePermission('core.template.manage')
  list() {
    return z.array(coreTemplateDefSchema).parse(coreTemplateCatalogue());
  }

  @Post(':code')
  @HttpCode(201)
  @RequirePermission('core.template.manage')
  async instantiate(@Param('code') code: string, @Body() body: unknown, @Req() req: unknown) {
    const def = coreTemplateCatalogue().find((t) => t.code === code);
    if (!def) throw new BiovigilError('NOT_FOUND', 'documents.errors.template_unknown', { code });
    const input = instantiateTemplateBodySchema.parse(body);
    const doc = await this.repository.create(toServiceContext(req), {
      type: 'template',
      title: `${def.code} — ${input.language === 'fr' ? def.titleFr : def.titleEn}`,
      module: 'm0',
      language: input.language,
      classificationCode: input.classificationCode,
      source: { kind: 'generated', tiptapJson: coreTemplateContent(def.code, input.language) },
      ...(def.signaturePlan.length
        ? {
            signaturePlanOverride: def.signaturePlan.map((s) => ({
              order: s.order,
              meaning: s.meaning,
              ...(s.role ? { assigneeRole: s.role } : {}),
            })),
          }
        : {}),
    } as CreateDocumentInput);
    return documentViewSchema.parse(doc);
  }
}
