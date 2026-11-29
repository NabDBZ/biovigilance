/**
 * Règles de signature des instantanés de M3, déclarées à `@biovigil/esign` par le module
 * propriétaire au montage : approbation d'une stratégie (`approved`, `m3.strategy.approve`) et
 * confirmation d'une issue par le PSQ (`reviewed`, `m3.outcome.confirm`). Les instantanés de M3
 * ne contiennent aucune PII.
 *
 * @packageDocumentation
 */
import type { SignatureMeaning } from '@biovigil/contracts';

/** Règle de signature d'un instantané de M3. */
export interface M3SigningRule {
  entityModule: 'm3';
  entityType: string;
  meaning: SignatureMeaning;
  permission: string;
}

/** Règles de M3 (§3.1, §3.4). */
export const M3_SIGNING_RULES: readonly M3SigningRule[] = [
  {
    entityModule: 'm3',
    entityType: 'm3_lit_strategy',
    meaning: 'approved',
    permission: 'm3.strategy.approve',
  },
  {
    entityModule: 'm3',
    entityType: 'm3_article_outcome',
    meaning: 'reviewed',
    permission: 'm3.outcome.confirm',
  },
];
