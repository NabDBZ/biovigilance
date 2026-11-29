/**
 * Authentification par le cookie de session OIDC (lot M0-11) : session valide → acteur résolu
 * depuis la base ; rotation du jeton ; session expirée ou compte désactivé → cookie effacé.
 *
 * @packageDocumentation
 */
import type { IncomingMessage } from 'node:http';
import type { OidcLoginService } from '@biovigil/identity/oidc';
import type { AuthenticationResult, Authenticator } from '../context/authenticator.js';
import {
  SESSION_COOKIE,
  clearSessionCookie,
  readCookie,
  requestMeta,
  sessionCookie,
} from './cookies.js';

/** Authentificateur de session. */
export class SessionAuthenticator implements Authenticator {
  constructor(
    private readonly login: OidcLoginService,
    private readonly secure: boolean,
  ) {}

  async authenticate(req: IncomingMessage): Promise<AuthenticationResult> {
    const token = readCookie(req, SESSION_COOKIE);
    if (!token) return {};
    const r = await this.login.authenticate(token, requestMeta(req));
    if (r.ended) return { setCookies: [clearSessionCookie(this.secure)] };
    if (!r.actor) return {};
    return {
      actor: r.actor,
      ...(r.rotatedToken ? { setCookies: [sessionCookie(r.rotatedToken, this.secure)] } : {}),
    };
  }
}
