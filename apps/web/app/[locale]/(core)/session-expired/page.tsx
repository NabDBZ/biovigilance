import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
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
    <div className="mx-auto flex max-w-xl flex-col gap-4 py-12" data-testid="session-expired">
      <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
      <p className="text-muted-foreground">{t('body')}</p>
      {reason === 'locked' ? <p role="status">{t('locked')}</p> : null}
      <p>{t('resume')}</p>
      <div>
        <a
          href={signInHref}
          className="inline-flex items-center rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground"
        >
          {t('signIn')}
        </a>
      </div>
      <section
        aria-labelledby="continuity-title"
        className="rounded-md border p-4"
        data-testid="continuity"
      >
        <h2 id="continuity-title" className="text-lg font-semibold">
          {t('continuityTitle')}
        </h2>
        <p>{t('continuityBody')}</p>
        <a className="underline" href="/api/v1/m7/continuity/offline-kit">
          {t('continuityKit')}
        </a>
      </section>
    </div>
  );
}
