/**
 * Schémas des endpoints de réauthentification ajoutés par M0-25 (demande de contrat
 * `docs/contract-requests/2026-11-28-m0-esign-reauth-routes.md` : à reporter dans
 * `packages/contracts/src/api/m0`).
 *
 * @packageDocumentation
 */
import { z } from 'zod';

/** Corps de `POST /esign/reauth/complete` (paramètres renvoyés par l'IdP). */
export const reauthCompleteBodySchema = z
  .object({
    state: z.string().min(16).max(256),
    code: z.string().min(1).max(4096),
  })
  .strict();
