import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { Link } from '../../../../i18n/navigation';
import { routing } from '../../../../i18n/routing';

const SECTIONS = [
  ['products', '/stats/products'],
  ['protocols', '/stats/protocols'],
  ['compliance', '/stats/compliance'],
  ['snapshots', '/stats/snapshots'],
  ['definitions', '/stats/definitions'],
] as const;

/** Gabarit du module Statistiques : navigation entre les écrans E1 à E5. */
export default async function StatsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'm8.nav' });
  return (
    <div className="space-y-6">
      <nav aria-label={t('label')}>
        <ul className="flex flex-wrap gap-2 text-sm">
          {SECTIONS.map(([key, href]) => (
            <li key={key}>
              <Link
                href={href}
                className="inline-block rounded-md border border-border-strong bg-surface px-3 py-1.5 text-primary hover:bg-primary-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
              >
                {t(key)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </div>
  );
}
