import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { RetentionScreen } from './_components/retention-screen';
import { routing } from '../../../../../i18n/routing';

/** Écran E17 « Conservation et destruction » (`/admin/retention`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <RetentionScreen />;
}
