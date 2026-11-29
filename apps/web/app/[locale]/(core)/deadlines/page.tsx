import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { DeadlinesScreen } from './_components/deadlines-screen';
import { routing } from '../../../../i18n/routing';

/** Écran E4 « Échéances » (`/deadlines`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <DeadlinesScreen />;
}
