import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { CompareScreen } from '../../_components/compare-screen';
import { routing } from '../../../../../../i18n/routing';

/** Écran E8 « Comparaison de versions » (`/documents/[id]/compare?from=…&to=…`). */
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <Suspense>
      <CompareScreen documentId={id} />
    </Suspense>
  );
}
