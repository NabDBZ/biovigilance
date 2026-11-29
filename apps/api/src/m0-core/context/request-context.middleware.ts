/**
 * Intergiciel `RequestContext` : identifiant de corrélation (en-tête `x-correlation-id` s'il est
 * bien formé, sinon UUID généré), langue (`x-biovigil-locale` ou `Accept-Language`, français par
 * défaut), horodatage UTC de réception et acteur authentifié. Le contexte est attaché à la requête
 * brute (`@biovigil/identity/guard`) et l'identifiant de corrélation est renvoyé dans la réponse.
 *
 * @packageDocumentation
 */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Inject, Injectable, type NestMiddleware } from '@nestjs/common';
import type { Locale } from '@biovigil/contracts';
import { attachRequestContext, type HttpRequestContext } from '@biovigil/identity/guard';
import { AUTHENTICATOR } from '../core.module/tokens.js';
import type { Authenticator } from './authenticator.js';

/** En-tête de corrélation. */
export const CORRELATION_HEADER = 'x-correlation-id';

const CORRELATION_PATTERN = /^[A-Za-z0-9._:-]{1,200}$/;

function header(req: IncomingMessage, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

/** Langue de la requête : `en` si demandée explicitement ou en tête d'`Accept-Language`. */
export function resolveLocale(req: IncomingMessage): Locale {
  const explicit = header(req, 'x-biovigil-locale');
  if (explicit === 'fr' || explicit === 'en') return explicit;
  const first = header(req, 'accept-language')?.split(',')[0]?.trim().toLowerCase() ?? '';
  return first.startsWith('en') ? 'en' : 'fr';
}

/** Identifiant de corrélation de la requête. */
export function resolveCorrelationId(req: IncomingMessage): string {
  const given = header(req, CORRELATION_HEADER);
  return given && CORRELATION_PATTERN.test(given) ? given : randomUUID();
}

/** Construit et attache le contexte de chaque requête. */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware<IncomingMessage, ServerResponse> {
  constructor(@Inject(AUTHENTICATOR) private readonly authenticator: Authenticator) {}

  async use(req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) {
    const correlationId = resolveCorrelationId(req);
    let actor;
    try {
      const result = await this.authenticator.authenticate(req);
      actor = result.actor;
      if (result.setCookies?.length) res.setHeader('set-cookie', result.setCookies);
    } catch {
      actor = undefined;
    }
    const ctx: HttpRequestContext = {
      correlationId,
      locale: resolveLocale(req),
      receivedAt: new Date().toISOString(),
      ...(actor ? { actor } : {}),
    };
    attachRequestContext(req, ctx);
    res.setHeader(CORRELATION_HEADER, correlationId);
    next();
  }
}
