import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { CreateDocument } from '../_components/create-document';
import { routing } from '../../../../../i18n/routing';

/** Création d'un document (`/documents/new`) : gabarit signé ou document vide. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <CreateDocument />;
}
