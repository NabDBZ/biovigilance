import { REFERENTIAL_KINDS, type ReferentialKind } from '@biovigil/contracts';
import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ReferentialsScreen } from '../_components/referentials-screen';
import { routing } from '../../../../../i18n/routing';

/** Écran E13 : liste d'un type de référentiel (`/referentials/[kind]`). */
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; kind: string }>;
}) {
  const { locale, kind } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  if (!(REFERENTIAL_KINDS as readonly string[]).includes(kind)) notFound();
  setRequestLocale(locale);
  return <ReferentialsScreen kind={kind as ReferentialKind} />;
}
