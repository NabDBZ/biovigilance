/**
 * Cookies de l'authentification : session (HttpOnly, SameSite=Strict, M0 §7.2) et état OIDC lié
 * au navigateur (HttpOnly, SameSite=Lax : il doit accompagner le retour de l'IdP, navigation
 * inter-sites).
 *
 * @packageDocumentation
 */
import type { IncomingMessage } from 'node:http';

/** Cookie de session. */
export const SESSION_COOKIE = 'bv_session';
/** Cookie de l'état OIDC (connexion en cours). */
export const OIDC_STATE_COOKIE = 'bv_oidc_state';
/** Chemin des endpoints d'authentification. */
export const AUTH_PATH = '/api/v1/m0/auth';

/** Lit un cookie de la requête. */
export function readCookie(req: IncomingMessage, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      const v = part.slice(i + 1).trim();
      return /^[A-Za-z0-9_-]{1,200}$/.test(v) ? v : undefined;
    }
  }
  return undefined;
}

/** Options d'un cookie. */
export interface CookieOptions {
  secure: boolean;
  sameSite: 'Strict' | 'Lax';
  path?: string;
  maxAgeSeconds?: number;
}

/** En-tête `Set-Cookie`. */
export function serializeCookie(name: string, value: string, o: CookieOptions): string {
  return [
    `${name}=${value}`,
    `Path=${o.path ?? '/'}`,
    'HttpOnly',
    `SameSite=${o.sameSite}`,
    ...(o.secure ? ['Secure'] : []),
    ...(o.maxAgeSeconds !== undefined ? [`Max-Age=${o.maxAgeSeconds}`] : []),
  ].join('; ');
}

/** Cookie de session. */
export function sessionCookie(token: string, secure: boolean): string {
  return serializeCookie(SESSION_COOKIE, token, { secure, sameSite: 'Strict' });
}

/** Effacement du cookie de session. */
export function clearSessionCookie(secure: boolean): string {
  return serializeCookie(SESSION_COOKIE, '', { secure, sameSite: 'Strict', maxAgeSeconds: 0 });
}

/** Cookie de l'état OIDC (10 minutes). */
export function stateCookie(state: string, secure: boolean): string {
  return serializeCookie(OIDC_STATE_COOKIE, state, {
    secure,
    sameSite: 'Lax',
    path: AUTH_PATH,
    maxAgeSeconds: 600,
  });
}

/** Effacement du cookie d'état. */
export function clearStateCookie(secure: boolean): string {
  return serializeCookie(OIDC_STATE_COOKIE, '', {
    secure,
    sameSite: 'Lax',
    path: AUTH_PATH,
    maxAgeSeconds: 0,
  });
}

/** Adresse et agent de la requête (journal des connexions). */
export function requestMeta(req: IncomingMessage): { ip?: string; userAgent?: string } {
  const ua = req.headers['user-agent'];
  const ip = req.socket?.remoteAddress;
  return { ...(ip ? { ip } : {}), ...(typeof ua === 'string' ? { userAgent: ua } : {}) };
}
