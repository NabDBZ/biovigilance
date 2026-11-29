/**
 * Règles de signature des instantanés de M5 (déclarées à `@biovigil/esign` par le module
 * propriétaire) : gel du plan de référence (`approved`, §3.3) et évaluation d'un changement
 * réglementaire `critical` (`reviewed` par `qa`, §3.5). Les signatures du rapport mensuel portent
 * sur une version de document (règles de M0). Aucune PII dans ces instantanés.
 *
 * @packageDocumentation
 */
import type { SignatureMeaning } from '@biovigil/contracts';

/** Règle de signature d'un instantané de M5. */
export interface M5SigningRule {
  entityModule: 'm5';
  entityType: string;
  meaning: SignatureMeaning;
  permission: string;
}

/** Règles de M5. */
export const M5_SIGNING_RULES: readonly M5SigningRule[] = [
  {
    entityModule: 'm5',
    entityType: 'baseline',
    meaning: 'approved',
    permission: 'm5.baseline.freeze',
  },
  {
    entityModule: 'm5',
    entityType: 'regulatory_item',
    meaning: 'reviewed',
    permission: 'm5.regchange.review_critical',
  },
];
