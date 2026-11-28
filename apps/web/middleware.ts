import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

export default createMiddleware(routing);

export const config = {
  // Toutes les routes sauf l'API, les ressources internes de Next.js et les fichiers statiques.
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
