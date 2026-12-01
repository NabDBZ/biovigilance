import { messages } from '@biovigil/i18n';
import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';

/** Fuseau d'affichage : heure de l'Est (CLAUDE.md §2 « Horodatage »). */
export const DISPLAY_TIME_ZONE = 'America/Toronto';

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  return {
    locale,
    messages: messages[locale],
    timeZone: DISPLAY_TIME_ZONE,
  };
});
