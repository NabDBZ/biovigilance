'use client';

import type { Locale } from '@biovigil/i18n';
import { cn } from '@biovigil/ui';
import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname } from '../../../../i18n/navigation';
import { routing } from '../../../../i18n/routing';

/**
 * Sélecteur de langue : un lien par langue vers la même page, chaque nom de langue écrit dans
 * sa propre langue (attribut `lang`, WCAG 3.1.2) ; la langue courante porte `aria-current`.
 */
export function LocaleSwitcher() {
  const t = useTranslations('core.localeSwitcher');
  const current = useLocale();
  const pathname = usePathname();
  return (
    <nav aria-label={t('label')}>
      <ul className="flex items-center gap-1">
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
                  'inline-flex min-h-8 items-center rounded-md px-2.5 text-sm no-underline',
                  active
                    ? 'bg-primary-soft font-semibold text-primary-strong'
                    : 'text-foreground hover:bg-muted',
                )}
              >
                {t(locale)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
