import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ImportBatchScreen } from '../_components/imports-screens';
import { routing } from '../../../../../i18n/routing';

/** Écran E11 : lot d'import (`/imports/[id]`). */
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <ImportBatchScreen id={id} />;
}
