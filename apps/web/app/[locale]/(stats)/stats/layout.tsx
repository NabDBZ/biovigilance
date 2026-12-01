import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { routing } from '../../../../i18n/routing';
import { StatsNav } from './_components/stats-nav';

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
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <StatsNav
        label={t('label')}
        items={SECTIONS.map(([key, href]) => ({ href, label: t(key) }))}
      />
      {children}
    </div>
  );
}
