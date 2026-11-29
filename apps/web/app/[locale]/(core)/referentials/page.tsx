import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ReferentialsScreen } from './_components/referentials-screen';
import { routing } from '../../../../i18n/routing';

/** Écran E13 « Référentiels » (`/referentials`) : produits par défaut. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <ReferentialsScreen kind="product" />;
}
