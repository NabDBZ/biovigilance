import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '../../../../../i18n/routing';
import { DossierBoard } from '../_components/dossier-board';
import { isSection } from '../_lib/sections';

/**
 * Écrans de M7 par section (`/quality/<section>`) : validation, changements, déviations, CAPA,
 * PNF, formation, fournisseurs, audits (M7-27, M7-28) ; inspections, Loi 25, continuité (M7-29).
 */
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; section: string }>;
}) {
  const { locale, section } = await params;
  if (!hasLocale(routing.locales, locale) || !isSection(section)) notFound();
  setRequestLocale(locale);
  return <DossierBoard section={section} />;
}
