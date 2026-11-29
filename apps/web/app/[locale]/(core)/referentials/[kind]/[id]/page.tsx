import { REFERENTIAL_KINDS, type ReferentialKind } from '@biovigil/contracts';
import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ReferentialDetail } from '../../_components/referential-detail';
import { routing } from '../../../../../../i18n/routing';

/** Écran E13 : fiche d'un élément de référentiel (`/referentials/[kind]/[id]`). */
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; kind: string; id: string }>;
}) {
  const { locale, kind, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  if (!(REFERENTIAL_KINDS as readonly string[]).includes(kind)) notFound();
  setRequestLocale(locale);
  return <ReferentialDetail kind={kind as ReferentialKind} id={id} />;
}
