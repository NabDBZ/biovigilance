import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { WorkQueue } from './_components/work-queue';
import { routing } from '../../../../i18n/routing';

/** Écran E3 « File de travail » (`/tasks`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <WorkQueue />;
}
