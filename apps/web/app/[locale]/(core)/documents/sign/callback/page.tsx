import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { SignCallback } from '../../_components/sign-callback';
import { routing } from '../../../../../../i18n/routing';

/** Retour de la réauthentification OIDC d'une signature (`/documents/sign/callback`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return (
    <Suspense>
      <SignCallback />
    </Suspense>
  );
}
