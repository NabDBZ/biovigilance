/**
 * Schémas des endpoints de réauthentification (M0-25), publiés dans `@biovigil/contracts`
 * (`m0Api.M0_ESIGN_REAUTH_ROUTES`).
 *
 * @packageDocumentation
 */
import { m0Api } from '@biovigil/contracts';

/** Corps de `POST /esign/reauth/complete` (paramètres renvoyés par l'IdP). */
export const reauthCompleteBodySchema = m0Api.reauthCompleteBodySchema;

/** Endpoints ajoutés au catalogue (OpenAPI). */
export const ESIGN_ROUTES = m0Api.M0_ESIGN_REAUTH_ROUTES;
