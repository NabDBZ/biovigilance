import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '../../../../../../../i18n/routing';
import { L2Screen } from '../../../_components/screens';

/** Tri de niveau 2 (`/m3/screening/l2/[articleId]`). */
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; articleId: string }>;
}) {
  const { locale, articleId } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <L2Screen articleId={articleId} />;
}
