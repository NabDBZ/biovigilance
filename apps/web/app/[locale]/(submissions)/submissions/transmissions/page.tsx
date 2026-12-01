import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '../../../../../i18n/routing';
import { TransmissionsScreen } from '../_components/transmissions-screen';

/** Écran « Journal des transmissions » (`/submissions/transmissions`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <TransmissionsScreen />;
}
