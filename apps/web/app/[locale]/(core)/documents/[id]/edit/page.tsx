import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { EditScreen } from '../../_components/edit-screen';
import '@biovigil/documents/editor/editor.css';
import { routing } from '../../../../../../i18n/routing';

/** Écran E7 « Éditeur » (`/documents/[id]/edit`) : brouillon modifiable, version figée en lecture seule. */
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <EditScreen documentId={id} />;
}
