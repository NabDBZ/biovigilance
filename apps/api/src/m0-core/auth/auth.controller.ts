/**
 * Endpoints de connexion OIDC (M0 §7.2 ; lot M0-11) : `GET /auth/login` (redirection vers l'IdP,
 * code + PKCE), `GET /auth/callback` (ouverture de session, cookie HttpOnly SameSite=Strict),
 * `POST /auth/logout`. Un échec redirige vers la page de connexion avec un **code** de motif,
 * jamais un détail.
 *
 * @packageDocumentation
 */
import type { IncomingMessage } from 'node:http';
import { Controller, Get, HttpCode, Inject, Post, Query, Req, Res } from '@nestjs/common';
import type { OidcLoginService } from '@biovigil/identity/oidc';
import { Public, RequireAccess } from '@biovigil/identity/guard';
import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  OIDC_STATE_COOKIE,
  SESSION_COOKIE,
  clearSessionCookie,
  clearStateCookie,
  readCookie,
  requestMeta,
  sessionCookie,
  stateCookie,
} from './cookies.js';
import { AUTH_OPTIONS, OIDC_LOGIN_SERVICE, type AuthOptions } from './tokens.js';

function raw(req: FastifyRequest | IncomingMessage): IncomingMessage {
  return 'raw' in req ? req.raw : req;
}

function one(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 && v.length <= 2048 ? v : undefined;
}

/** Connexion, retour de l'IdP, déconnexion. */
@Controller('api/v1/m0/auth')
export class AuthController {
  constructor(
    @Inject(OIDC_LOGIN_SERVICE) private readonly login: OidcLoginService,
    @Inject(AUTH_OPTIONS) private readonly options: AuthOptions,
  ) {}

  private webUrl(path: string): string {
    return new URL(path, this.options.webBaseUrl).toString();
  }

  @Get('login')
  @Public()
  async start(@Query('returnTo') returnTo: unknown, @Res() reply: FastifyReply): Promise<void> {
    const { url, state } = await this.login.beginLogin({ returnTo });
    await reply
      .code(302)
      .header('cache-control', 'no-store')
      .header('set-cookie', stateCookie(state, this.options.secureCookies))
      .header('location', url)
      .send();
  }

  @Get('callback')
  @Public()
  async callback(
    @Query() query: Record<string, unknown>,
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const r = raw(req);
    const browserState = readCookie(r, OIDC_STATE_COOKIE);
    const state = one(query.state);
    const code = one(query.code);
    const error = one(query.error);
    const result = await this.login.completeLogin({
      ...(state ? { state } : {}),
      ...(code ? { code } : {}),
      ...(error ? { error } : {}),
      ...(browserState ? { browserState } : {}),
      meta: requestMeta(r),
    });
    const secure = this.options.secureCookies;
    const cookies = [clearStateCookie(secure)];
    let location: string;
    if (result.ok) {
      cookies.push(sessionCookie(result.token, secure));
      location = this.webUrl(result.returnTo);
    } else {
      location = this.webUrl(`/login?error=${result.reason}`);
    }
    await reply
      .code(302)
      .header('cache-control', 'no-store')
      .header('set-cookie', cookies)
      .header('location', location)
      .send();
  }

  @Post('logout')
  @HttpCode(200)
  @RequireAccess('session')
  async logout(@Req() req: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    const r = raw(req);
    const out = await this.login.logout(
      readCookie(r, SESSION_COOKIE),
      requestMeta(r),
      this.webUrl('/login'),
    );
    await reply
      .code(200)
      .header('cache-control', 'no-store')
      .header('set-cookie', clearSessionCookie(this.options.secureCookies))
      .send(out);
  }
}
