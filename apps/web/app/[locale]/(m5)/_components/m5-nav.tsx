'use client';

import { useTranslations } from 'next-intl';
import { Link } from '../../../../i18n/navigation';

const LINKS = [
  ['registration', '/registration'],
  ['timeline', '/timeline'],
  ['licensors', '/licensors'],
  ['watch', '/watch'],
  ['alerts', '/watch/alerts'],
  ['regulatory', '/regulatory'],
  ['questions', '/regulatory/questions'],
  ['searches', '/searches'],
  ['sources', '/sources'],
  ['reference', '/reference'],
  ['import', '/import'],
  ['reporting', '/reporting'],
] as const;

/** Navigation entre les écrans de M5 (une seule entrée de la coquille : `/registration`). */
export function M5Nav({ current }: { current?: (typeof LINKS)[number][0] }) {
  const t = useTranslations('m5.nav2');
  return (
    <nav aria-label={t('label')} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {LINKS.map(([key, href]) => (
        <Link
          key={key}
          href={href}
          className="underline"
          {...(current === key ? { 'aria-current': 'page' as const } : {})}
        >
          {t(key)}
        </Link>
      ))}
    </nav>
  );
}
