// Fixture conforme : tous les libellés passent par des clés i18n ; seuls des attributs
// techniques (className, href, type) et de la ponctuation sont littéraux.
import { useTranslations } from 'next-intl';

export function TranslatedText() {
  const t = useTranslations('core');
  return (
    <section className="flex gap-2">
      <h1>{t('home.title')}</h1>
      <p>
        {t('app.name')} · {t('app.tagline')}
      </p>
      <button type="button" aria-label={t('dialog.close')}>
        {t('dialog.close')}
      </button>
      <span data-href="/fr">{t('nav.home')}</span>
    </section>
  );
}
