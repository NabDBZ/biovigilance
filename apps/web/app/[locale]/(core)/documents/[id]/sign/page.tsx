import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { SignScreen } from '../../_components/sign-screen';
import { routing } from '../../../../../../i18n/routing';

/** Écran E9 « Signature » (`/documents/[id]/sign?version=…`). */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const version = (await searchParams).version;
  return (
    <SignScreen documentId={id} {...(typeof version === 'string' ? { versionId: version } : {})} />
  );
}
