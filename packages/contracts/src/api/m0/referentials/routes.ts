/**
 * Endpoints des référentiels ajoutés par M0-42 au catalogue de M0 §7.2 (les endpoints
 * `GET/POST/PATCH /referentials/{kind}`, `/holidays` et `/transfer-authorizations` restent dans
 * `M0_ROUTES`). À concaténer à `M0_ROUTES` pour l'OpenAPI (demande de contrat
 * `2026-11-28-m0-taches-referentiels-api`).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { pageSchema } from '../../../common.js';
import { referentialViewSchemas } from '../../../referentials.js';
import type { ApiRouteDef } from '../../route.js';
import {
  configChangeViewSchema,
  dataTransferAuthorizationViewSchema,
  holidayViewSchema,
  idParamsSchema,
  reasonBodySchema,
  referentialItemParamsSchema,
} from '../schemas.js';
import {
  designationBodySchema,
  designationEndBodySchema,
  designationParamsSchema,
  dinStatusChangeBodySchema,
  holidayChangesQuerySchema,
  partnerAgreementBodySchema,
  partnerAgreementViewSchema,
  referentialDeleteBodySchema,
  transferAuthorizationEndBodySchema,
} from './schemas.js';

const BASE = '/api/v1/m0';

function route(
  method: ApiRouteDef['method'],
  path: string,
  spec: Omit<ApiRouteDef, 'module' | 'method' | 'path' | 'responses'> & {
    ok?: z.ZodTypeAny;
    status?: number;
  },
): ApiRouteDef {
  const { ok, status, ...rest } = spec;
  return {
    module: 'm0',
    method,
    path: `${BASE}${path}`,
    ...rest,
    responses: [
      {
        status: status ?? (ok ? 200 : 204),
        description: 'Succès',
        ...(ok ? { schema: ok } : {}),
      },
    ],
  };
}

const personParams = idParamsSchema;

/** Endpoints des référentiels ajoutés par M0-42. */
export const M0_REFERENTIAL_ROUTES: readonly ApiRouteDef[] = [
  route('delete', '/referentials/{kind}/{id}', {
    operationId: 'deleteReferential',
    summary: 'Supprimer logiquement un élément de référentiel (motif obligatoire)',
    access: 'core.referential.write',
    request: { params: referentialItemParamsSchema, body: referentialDeleteBodySchema },
    events: ['core.referential.updated'],
    tags: ['referentials'],
  }),
  route('post', '/referentials/presentation/{id}/din-status', {
    operationId: 'changeDinStatus',
    summary: 'Changer le statut du DIN d’une teneur (transitions contrôlées ; M5 ou M4)',
    access: 'core.referential.write',
    request: { params: idParamsSchema, body: dinStatusChangeBodySchema },
    ok: referentialViewSchemas.presentation,
    events: ['core.presentation.din_status_changed', 'core.referential.updated'],
    tags: ['referentials'],
  }),
  route('post', '/referentials/person/{id}/designations', {
    operationId: 'addDesignation',
    summary: 'Désigner une personne (RP, RQ, RQS, responsables PV, AQ, Loi 25, PSQ), datée',
    access: 'core.referential.write',
    request: { params: personParams, body: designationBodySchema },
    ok: referentialViewSchemas.person,
    status: 201,
    events: ['core.person.regulatory_role_changed'],
    tags: ['referentials'],
  }),
  route('post', '/referentials/person/{id}/designations/{designationId}/end', {
    operationId: 'endDesignation',
    summary: 'Terminer une désignation à une date (motif obligatoire)',
    access: 'core.referential.write',
    request: { params: designationParamsSchema, body: designationEndBodySchema },
    ok: referentialViewSchemas.person,
    events: ['core.person.regulatory_role_changed'],
    tags: ['referentials'],
  }),
  route('get', '/referentials/partner/{id}/agreements', {
    operationId: 'listPartnerAgreements',
    summary: 'Ententes d’un partenaire (qualité, SDEA, licence, hébergement…)',
    access: 'core.referential.read',
    request: { params: idParamsSchema },
    ok: z.array(partnerAgreementViewSchema),
    tags: ['referentials'],
  }),
  route('post', '/referentials/partner/{id}/agreements', {
    operationId: 'addPartnerAgreement',
    summary: 'Enregistrer une entente d’un partenaire',
    access: 'core.referential.write',
    request: { params: idParamsSchema, body: partnerAgreementBodySchema },
    ok: partnerAgreementViewSchema,
    status: 201,
    events: ['core.referential.updated'],
    tags: ['referentials'],
  }),
  route('get', '/holidays/changes', {
    operationId: 'listHolidayChanges',
    summary: 'Demandes de jours fériés (proposées, appliquées, rejetées)',
    access: 'core.holiday.manage',
    request: { query: holidayChangesQuerySchema },
    ok: pageSchema(configChangeViewSchema),
    tags: ['deadlines'],
  }),
  route('post', '/holidays/changes/{id}/approve', {
    operationId: 'approveHoliday',
    summary: 'Approuver un jour férié proposé (seconde personne) et l’appliquer',
    access: 'core.holiday.manage',
    request: { params: idParamsSchema, body: reasonBodySchema },
    ok: holidayViewSchema,
    events: ['core.config.changed'],
    tags: ['deadlines'],
  }),
  route('post', '/holidays/changes/{id}/reject', {
    operationId: 'rejectHoliday',
    summary: 'Rejeter un jour férié proposé',
    access: 'core.holiday.manage',
    request: { params: idParamsSchema, body: reasonBodySchema },
    ok: configChangeViewSchema,
    tags: ['deadlines'],
  }),
  route('post', '/transfer-authorizations/{id}/end', {
    operationId: 'endTransferAuthorization',
    summary: 'Terminer une autorisation de communication hors Québec (Loi 25, art. 17)',
    access: 'core.transfer_authorization.manage',
    request: { params: idParamsSchema, body: transferAuthorizationEndBodySchema },
    ok: dataTransferAuthorizationViewSchema,
    tags: ['privacy'],
  }),
];
