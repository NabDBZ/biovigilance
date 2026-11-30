import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { routing } from '../../../../../../i18n/routing';
import { M6SignCallback } from '../../_components/sign-callback';

/** Retour de réauthentification d'une signature de M6 (`/submissions/sign/callback`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <Suspense>
      <M6SignCallback />
    </Suspense>
  );
}
