import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Callout, ICON_PROPS, PageHeader, Section } from '@biovigil/ui';
import { ShieldCheck } from 'lucide-react';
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
    <div className="mx-auto flex max-w-4xl flex-col gap-6" data-testid="privacy-page">
      <PageHeader title={t('title')} description={t('intro')} />
      <Section
        id="privacy-officer"
        title={t('officerTitle')}
        description={t('officerHint')}
        icon={<ShieldCheck {...ICON_PROPS} />}
      >
        {notice?.configured ? (
          <dl
            className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]"
            data-testid="privacy-officer"
          >
            {notice.fullName ? (
              <>
                <dt className="font-semibold text-muted-foreground">{t('name')}</dt>
                <dd className="text-lg font-semibold">{notice.fullName}</dd>
              </>
            ) : null}
            <dt className="font-semibold text-muted-foreground">{t('contact')}</dt>
            <dd className="text-lg">{notice.contact}</dd>
          </dl>
        ) : (
          <Callout tone="warning" role="status" data-testid="privacy-not-configured">
            {t('notConfigured')}
          </Callout>
        )}
      </Section>
    </div>
  );
}
