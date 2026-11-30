/**
 * Règles de signature des instantanés de M1 (déclarées à `@biovigil/esign` par le module
 * propriétaire) : signification, permission exigée (contrôlée à la signature, conditions ◐ et
 * séparation des tâches par l'autorisation). Les instantanés de M1 ne contiennent aucune PII en
 * clair (références `{"$pii": sha256}`).
 *
 * @packageDocumentation
 */
import type { SignatureMeaning } from '@biovigil/contracts';

/** Règle de signature d'un instantané de M1. */
export interface M1SigningRule {
  entityModule: 'm1';
  entityType: string;
  meaning: SignatureMeaning;
  permission: string;
}

/** Règles de M1 (§3.3, §3.4, RSI, MedDRA). */
export const M1_SIGNING_RULES: readonly M1SigningRule[] = [
  {
    entityModule: 'm1',
    entityType: 'icsr_case_version',
    meaning: 'reviewed',
    permission: 'm1.case.review_sign',
  },
  {
    entityModule: 'm1',
    entityType: 'icsr_case_version',
    meaning: 'approved',
    permission: 'm1.case.approve',
  },
  {
    entityModule: 'm1',
    entityType: 'icsr_case',
    meaning: 'approved',
    permission: 'm1.case.nullify',
  },
  {
    entityModule: 'm1',
    entityType: 'icsr_sdea_terms',
    meaning: 'approved',
    permission: 'm1.sdea_terms.manage',
  },
  {
    entityModule: 'm1',
    entityType: 'icsr_partner_reconciliation',
    meaning: 'approved',
    permission: 'm1.sdea_terms.manage',
  },
  {
    entityModule: 'm1',
    entityType: 'icsr_e2b_message',
    meaning: 'submitted',
    permission: 'm1.message.submit',
  },
  {
    entityModule: 'm1',
    entityType: 'icsr_reference_safety_info',
    meaning: 'approved',
    permission: 'm1.rsi.manage',
  },
  {
    entityModule: 'm1',
    entityType: 'meddra_version',
    meaning: 'approved',
    permission: 'm1.meddra.activate',
  },
];
