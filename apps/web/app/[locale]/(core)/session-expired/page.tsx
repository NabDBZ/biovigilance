import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { buttonClasses, Callout, ICON_PROPS, Section } from '@biovigil/ui';
import { Download, LifeBuoy, LogIn, TimerOff } from 'lucide-react';
import { routing } from '../../../../i18n/routing';

/**
 * Page « Session expirée » (lot M0-12 ; REQ-M0-014) : affichée quand l'API ferme une session
 * inactive (15 min par défaut, `session.idle_timeout_minutes`) ou refuse une connexion verrouillée
 * (`?reason=locked`). La reprise exige une nouvelle authentification complète (Entra ID + MFA).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'core.session.expired' });
  return { title: t('metaTitle') };
}

export default async function SessionExpiredPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ reason?: string | string[] }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const { reason } = await searchParams;
  const t = await getTranslations('core.session.expired');
  // Chemin local seulement (aucune redirection ouverte) ; l'API valide aussi `returnTo`.
  const signInHref = `/api/v1/m0/auth/login?returnTo=${encodeURIComponent(`/${locale}`)}`;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 py-8" data-testid="session-expired">
      <div className="flex flex-col items-center gap-4 rounded-xl border border-border bg-surface p-8 text-center shadow-card">
        <span
          aria-hidden="true"
          className="inline-flex size-14 items-center justify-center rounded-full bg-accent-soft text-accent-strong"
        >
          <TimerOff {...ICON_PROPS} className="size-7" />
        </span>
        <h1 className="font-display text-3xl font-semibold text-primary-strong">{t('title')}</h1>
        <p className="max-w-lg text-lg text-muted-foreground">{t('body')}</p>
        {reason === 'locked' ? (
          <Callout tone="warning" role="status" className="text-left">
            {t('locked')}
          </Callout>
        ) : null}
        <p>{t('resume')}</p>
        <a href={signInHref} className={buttonClasses('primary', 'lg')}>
          <LogIn {...ICON_PROPS} />
          {t('signIn')}
        </a>
      </div>
      <Section
        id="continuity"
        title={t('continuityTitle')}
        icon={<LifeBuoy {...ICON_PROPS} />}
        data-testid="continuity"
      >
        <p>{t('continuityBody')}</p>
        <a
          className={buttonClasses('secondary', 'md', 'self-start')}
          href="/api/v1/m7/continuity/offline-kit"
        >
          <Download {...ICON_PROPS} />
          {t('continuityKit')}
        </a>
      </Section>
    </div>
  );
}
