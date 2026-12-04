import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '../../../../../../i18n/routing';
import { AiSourcesDemo } from '../../_components/ai-sources/demo';

/**
 * Démonstration de la visionneuse de sources et du panneau Sources (IA-01 §6, lot L6), avec des
 * données fictives (produit « Velquorastat »). Page isolée : l'écran de revue du RSA (lot L7)
 * monte les mêmes composants.
 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <AiSourcesDemo />;
}
