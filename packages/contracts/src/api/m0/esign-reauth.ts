/**
 * Endpoints de réauthentification de signature et de déclaration ajoutés par M0-25 au catalogue
 * de M0 §7.2 (demande de contrat `2026-11-28-m0-esign-reauth`, §1) : retour de l'IdP échangé
 * côté serveur (le vérificateur PKCE et le nonce ne quittent jamais le serveur), texte de la
 * déclaration en vigueur et réauthentification préalable à `POST /me/esign-declaration`.
 *
 * Hors de `M0_ROUTES` (inchangé) : l'API les ajoute à son OpenAPI (`M0_ESIGN_REAUTH_ROUTES`).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoInstantSchema, uuidSchema } from '../../common.js';
import type { ApiRouteDef } from '../route.js';

const BASE = '/api/v1/m0';

/** Corps de `POST /esign/reauth/complete` (paramètres renvoyés par l'IdP). */
export const reauthCompleteBodySchema = z
  .object({
    state: z.string().min(16).max(256),
    code: z.string().min(1).max(4096),
  })
  .strict();
/** Corps de `POST /esign/reauth/complete`. */
export type ReauthCompleteBody = z.infer<typeof reauthCompleteBodySchema>;

/**
 * Réponse de `POST /esign/reauth/complete` : jeton frais à présenter à `POST /esign/signatures`
 * (signature), ou fin de validité de la preuve de réauthentification (déclaration).
 */
export const reauthCompleteResponseSchema = z.discriminatedUnion('purpose', [
  z
    .object({
      purpose: z.literal('signature'),
      challengeId: uuidSchema,
      idToken: z.string().min(1),
    })
    .strict(),
  z
    .object({
      purpose: z.literal('declaration'),
      reauthenticatedUntil: isoInstantSchema,
    })
    .strict(),
]);
/** Réponse de `POST /esign/reauth/complete`. */
export type ReauthCompleteResponse = z.infer<typeof reauthCompleteResponseSchema>;

/** Réponse de `GET /esign/declaration` : texte en vigueur (FR/EN). */
export const esignDeclarationTextSchema = z
  .object({
    declarationVersion: z.string().min(1),
    text: z.object({ fr: z.string().min(1), en: z.string().min(1) }).strict(),
  })
  .strict();

/** Réponse de `POST /esign/declaration/reauth` (201). */
export const declarationReauthResponseSchema = z
  .object({ reauthUrl: z.string().url(), expiresAt: isoInstantSchema })
  .strict();

/** Endpoints de réauthentification ajoutés par M0-25 (OpenAPI). */
export const M0_ESIGN_REAUTH_ROUTES: readonly ApiRouteDef[] = [
  {
    module: 'm0',
    method: 'post',
    path: `${BASE}/esign/reauth/complete`,
    operationId: 'completeEsignReauth',
    summary: "Retour de l'IdP après réauthentification (signature ou déclaration)",
    access: 'session',
    request: { body: reauthCompleteBodySchema },
    responses: [{ status: 200, description: 'Succès', schema: reauthCompleteResponseSchema }],
    tags: ['esign'],
  },
  {
    module: 'm0',
    method: 'get',
    path: `${BASE}/esign/declaration`,
    operationId: 'getEsignDeclaration',
    summary: 'Texte en vigueur de la déclaration de signature électronique',
    access: 'session',
    responses: [{ status: 200, description: 'Succès', schema: esignDeclarationTextSchema }],
    tags: ['esign'],
  },
  {
    module: 'm0',
    method: 'post',
    path: `${BASE}/esign/declaration/reauth`,
    operationId: 'beginEsignDeclarationReauth',
    summary: 'Réauthentification préalable à l’acceptation de la déclaration',
    access: 'session',
    responses: [{ status: 201, description: 'Créée', schema: declarationReauthResponseSchema }],
    tags: ['esign'],
  },
];
