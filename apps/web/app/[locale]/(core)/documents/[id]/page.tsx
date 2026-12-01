import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { DocumentDetail } from '../_components/document-detail';
import { routing } from '../../../../../i18n/routing';

/** Écran E6 « Fiche document » (`/documents/[id]`). */
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <DocumentDetail documentId={id} />;
}
