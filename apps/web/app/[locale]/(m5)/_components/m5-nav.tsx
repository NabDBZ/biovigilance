'use client';

import { SubNav } from '@biovigil/ui';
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
    <SubNav
      label={t('label')}
      linkAs={Link}
      items={LINKS.map(([key, href]) => ({ href, label: t(key), current: current === key }))}
    />
  );
}
