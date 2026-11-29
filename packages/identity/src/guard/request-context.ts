/**
 * Contexte HTTP d'une requête (corrélation, langue, horodatage UTC, acteur authentifié), attaché à
 * la requête brute par l'intergiciel `RequestContext` de l'API et lu par la garde et les
 * contrôleurs. Fonctionne avec Express comme avec Fastify (`request.raw`).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type Actor,
  type IsoInstant,
  type Locale,
  type RequestContext,
} from '@biovigil/contracts';

/** Contexte HTTP d'une requête ; `actor` est absent pour une requête anonyme. */
export interface HttpRequestContext {
  correlationId: string;
  locale: Locale;
  /** Instant de réception (UTC). */
  receivedAt: IsoInstant;
  actor?: Actor;
}

/** Propriété (symbole global) qui porte le contexte sur la requête brute. */
export const REQUEST_CONTEXT_PROPERTY: unique symbol = Symbol.for('biovigil.requestContext');

type Carrier = { [REQUEST_CONTEXT_PROPERTY]?: HttpRequestContext; raw?: unknown };

/** Attache le contexte à une requête (brute ou enveloppée). */
export function attachRequestContext(request: object, ctx: HttpRequestContext): void {
  (request as Carrier)[REQUEST_CONTEXT_PROPERTY] = ctx;
}

/** Lit le contexte d'une requête (la requête elle-même ou `request.raw` sous Fastify). */
export function readRequestContext(request: unknown): HttpRequestContext | undefined {
  if (typeof request !== 'object' || request === null) return undefined;
  const carrier = request as Carrier;
  const own = carrier[REQUEST_CONTEXT_PROPERTY];
  if (own) return own;
  const raw = carrier.raw;
  if (typeof raw === 'object' && raw !== null) return (raw as Carrier)[REQUEST_CONTEXT_PROPERTY];
  return undefined;
}

/** Erreur « authentification requise » (401). */
export function authenticationRequired(): BiovigilError {
  // Le contrat 0.1.0 n'a pas de code `UNAUTHENTICATED` (demande de contrat
  // 2026-11-28-m0-codes-erreur) : `REAUTH_REQUIRED` (401) avec une clé i18n distincte.
  return new BiovigilError('REAUTH_REQUIRED', 'errors.auth.authentication_required');
}

/** `RequestContext` de service d'une requête authentifiée ; lève 401 si elle est anonyme. */
export function toServiceContext(request: unknown): RequestContext {
  const http = readRequestContext(request);
  if (!http?.actor) throw authenticationRequired();
  return { actor: http.actor, locale: http.locale, correlationId: http.correlationId };
}
