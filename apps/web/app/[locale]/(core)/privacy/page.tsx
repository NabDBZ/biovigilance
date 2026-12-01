import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '../../../../i18n/routing';

/**
 * Page « Confidentialité » (E20 ; lot M0-53 ; REQ-M0-053) : titre et coordonnées du responsable de
 * la protection des renseignements personnels, lus de `GET /api/v1/m0/privacy-notice` (paramètre
 * administré `privacy.officer`). Sans paramètre ou sans réponse, la page l'indique : aucune
 * coordonnée n'est inventée.
 */
interface PrivacyNotice {
  configured: boolean;
  fullName: string | null;
  contact: string | null;
}

async function loadNotice(): Promise<PrivacyNotice | null> {
  try {
    const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? '';
    const res = await fetch(`${base}/api/v1/m0/privacy-notice`, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as PrivacyNotice;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'core.privacy' });
  return { title: t('metaTitle') };
}

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('core.privacy');
  const notice = await loadNotice();

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 py-12" data-testid="privacy-page">
      <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
      <p>{t('intro')}</p>
      <h2 className="text-lg font-semibold">{t('officerTitle')}</h2>
      {notice?.configured ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1" data-testid="privacy-officer">
          {notice.fullName ? (
            <>
              <dt className="font-medium">{t('name')}</dt>
              <dd>{notice.fullName}</dd>
            </>
          ) : null}
          <dt className="font-medium">{t('contact')}</dt>
          <dd>{notice.contact}</dd>
        </dl>
      ) : (
        <p role="status" data-testid="privacy-not-configured">
          {t('notConfigured')}
        </p>
      )}
    </div>
  );
}
