import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AuditScreen } from './_components/audit-screen';
import { routing } from '../../../../i18n/routing';

/** Écran E14 « Piste d'audit » (`/audit`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <AuditScreen />;
}
