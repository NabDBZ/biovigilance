import { defaultLocale, locales } from '@biovigil/i18n';
import { defineRouting } from 'next-intl/routing';

/**
 * Routage des langues : toutes les routes sont préfixées (`/fr/…`, `/en/…`) ; `/` redirige vers `/fr`.
 * La détection par l'en-tête Accept-Language est désactivée : le français est la langue par défaut
 * (CLAUDE.md §2) ; la langue préférée de l'utilisateur viendra de son profil (`GET /me`, lot M0-11).
 */
export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: 'always',
  localeDetection: false,
});
