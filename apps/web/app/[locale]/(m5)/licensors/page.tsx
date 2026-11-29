import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '../../../../i18n/routing';
import { LicensorsBoard } from './_components/licensors-screens';

/** Écran E5 « Pipeline des concédants » (`/licensors`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <LicensorsBoard />;
}
