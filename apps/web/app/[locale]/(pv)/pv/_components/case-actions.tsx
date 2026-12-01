'use client';

/**
 * Actions de cycle de vie d'un cas, affichées sous le bandeau du poste de travail : suivis (M1-25),
 * situations spéciales, exports CIOMS I (M1-30), annulation (M1-28, cas accepté seulement : action
 * irréversible, confirmée sur son propre écran).
 */
import { buttonClasses, ICON_PROPS } from '@biovigil/ui';
import { Ban, FileDown, Flag, History, type LucideIcon } from 'lucide-react';
import { Link } from '../../../../../i18n/navigation';
import { useM1T } from './common';

/** Liens d'action d'un cas selon son état. */
export function CaseActions({ caseId, status }: { caseId: string; status: string }) {
  const t = useM1T('m1.caseActions');
  const items: [string, string, LucideIcon][] = [
    [`/pv/cases/${caseId}/follow-ups`, 'followUps', History],
    [`/pv/cases/${caseId}/flags`, 'flags', Flag],
    [`/pv/cases/${caseId}/export`, 'export', FileDown],
  ];
  if (status === 'acknowledged') items.push([`/pv/cases/${caseId}/nullify`, 'nullify', Ban]);
  return (
    <nav aria-label={t('label')}>
      <ul className="flex flex-wrap gap-2">
        {items.map(([href, key, Icon]) => (
          <li key={key}>
            <Link
              href={href}
              className={buttonClasses(
                'secondary',
                'sm',
                key === 'nullify'
                  ? 'text-danger hover:border-danger hover:bg-danger-soft'
                  : undefined,
              )}
            >
              <Icon {...ICON_PROPS} />
              {t(key)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
