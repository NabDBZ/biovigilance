import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { InspectionHome } from './_components/inspection-screens';
import { routing } from '../../../../i18n/routing';

/** Espace inspecteur (`/inspection`, E14). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <InspectionHome />;
}
