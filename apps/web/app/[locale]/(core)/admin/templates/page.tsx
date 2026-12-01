import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { TemplatesScreen } from './_components/templates-screen';
import { routing } from '../../../../../i18n/routing';

/** Écran E10 « Gabarits » (`/admin/templates`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <TemplatesScreen />;
}
