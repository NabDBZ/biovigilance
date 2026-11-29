import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { NotificationsScreen } from './_components/notifications-screen';
import { routing } from '../../../../i18n/routing';

/** Écran E19 « Notifications » et préférences (`/notifications`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <NotificationsScreen />;
}
