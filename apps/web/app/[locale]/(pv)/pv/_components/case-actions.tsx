'use client';

/**
 * Actions de cycle de vie d'un cas, affichées sous le bandeau du poste de travail : suivis (M1-25),
 * exports CIOMS I (M1-30), annulation (M1-28, cas accepté seulement).
 */
import { buttonClasses } from '@biovigil/ui';
import { Link } from '../../../../../i18n/navigation';
import { useM1T } from './common';

/** Liens d'action d'un cas selon son état. */
export function CaseActions({ caseId, status }: { caseId: string; status: string }) {
  const t = useM1T('m1.caseActions');
  const items: [string, string][] = [
    [`/pv/cases/${caseId}/follow-ups`, 'followUps'],
    [`/pv/cases/${caseId}/flags`, 'flags'],
    [`/pv/cases/${caseId}/export`, 'export'],
  ];
  if (status === 'acknowledged') items.push([`/pv/cases/${caseId}/nullify`, 'nullify']);
  return (
    <nav aria-label={t('label')} className="mb-4 flex flex-wrap gap-2">
      {items.map(([href, key]) => (
        <Link key={key} href={href} className={buttonClasses('secondary')}>
          {t(key)}
        </Link>
      ))}
    </nav>
  );
}
