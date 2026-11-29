import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '../../../../../../i18n/routing';
import { IncidentForm } from '../../_components/full-screens';

/** Écran E10 (saisie) : incident de substance désignée (`/m4/rsd/new`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <IncidentForm defaultLicence={process.env.NEXT_PUBLIC_M4_DEFAULT_FACILITY_LICENCE_ID ?? ''} />
  );
}
