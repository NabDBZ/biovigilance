import type { Locale, Messages } from '@biovigil/i18n';

// Typage strict des clés : `t('core.nav.inexistant')` échoue à la compilation.
declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale;
    Messages: Messages;
  }
}
