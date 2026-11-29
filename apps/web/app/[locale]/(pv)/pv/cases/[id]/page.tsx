import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '../../../../../../i18n/routing';
import { CaseWorkspaceScreen } from '../../_components/workspace';

/** Poste de travail du cas (`/pv/cases/[id]`, onglet par `?tab=`). */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { locale, id } = await params;
  const { tab } = await searchParams;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <CaseWorkspaceScreen caseId={id} {...(tab ? { initialTab: tab } : {})} />;
}
