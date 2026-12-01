/** Jeton du service de connexion OIDC. */
export const OIDC_LOGIN_SERVICE = 'biovigil:api:OidcLoginService';
/** Jeton des options de l'authentification. */
export const AUTH_OPTIONS = 'biovigil:api:AuthOptions';

/** Options de l'authentification dans l'API. */
export interface AuthOptions {
  webBaseUrl: string;
  secureCookies: boolean;
}
/** Jeton du client Prisma (`@biovigil/db`). */
export const DATABASE_CLIENT = 'biovigil:api:PrismaClient';
