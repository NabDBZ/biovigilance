import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ImportsHome } from './_components/imports-screens';
import { routing } from '../../../../i18n/routing';

/** Écran E11 « Import antérieur » (`/imports`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <ImportsHome />;
}
