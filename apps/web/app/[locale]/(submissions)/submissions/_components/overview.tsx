'use client';

import { useTranslations } from 'next-intl';
import { BoardSection, M6Nav, PageHeader } from '../../_components/common';

/** Écran « Suivi » : état, échéance, responsable et prochaine action de chaque élément. */
export function Overview() {
  const t = useTranslations('m6.board');
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M6Nav current="overview" />
      <BoardSection caption={t('title')} />
    </div>
  );
}
