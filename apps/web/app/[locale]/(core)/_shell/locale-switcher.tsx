'use client';

import type { Locale } from '@biovigil/i18n';
import { cn } from '@biovigil/ui';
import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname } from '../../../../i18n/navigation';
import { routing } from '../../../../i18n/routing';

/**
 * Sélecteur de langue en pastille segmentée : abréviation visible (FR / EN), nom complet de la
 * langue, écrit dans sa propre langue, comme nom accessible (attribut `lang`, WCAG 3.1.2) ; la
 * langue courante porte `aria-current`.
 */
export function LocaleSwitcher() {
  const t = useTranslations('core.localeSwitcher');
  const current = useLocale();
  const pathname = usePathname();
  return (
    <nav aria-label={t('label')}>
      <ul className="flex items-center rounded-full border border-border bg-canvas p-0.5">
        {routing.locales.map((locale: Locale) => {
          const active = locale === current;
          return (
            <li key={locale}>
              <Link
                href={pathname}
                locale={locale}
                hrefLang={locale}
                lang={locale}
                aria-current={active ? 'true' : undefined}
                data-locale={locale}
                className={cn(
                  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-2.5 text-sm font-semibold no-underline transition-colors',
                  active
                    ? 'bg-primary text-primary-foreground shadow-card'
                    : 'text-primary-strong hover:bg-primary-soft',
                )}
              >
                <span aria-hidden="true">{t(`short.${locale}`)}</span>
                <span className="sr-only">{t(locale)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
