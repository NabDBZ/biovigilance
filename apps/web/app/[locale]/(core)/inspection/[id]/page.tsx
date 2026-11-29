import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { InspectionSessionScreen } from '../_components/inspection-screens';
import { routing } from '../../../../../i18n/routing';

/** Session d'inspection (`/inspection/[id]`, E14). */
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <InspectionSessionScreen id={id} />;
}
