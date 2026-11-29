/**
 * Règles de signature des instantanés de M2 (déclarées à `@biovigil/esign` par le module
 * propriétaire) : signification et permission exigée. Les documents (RSA, avis, procès-verbaux)
 * suivent les règles de signature des versions de documents de M0.
 *
 * @packageDocumentation
 */
import type { SignatureMeaning } from '@biovigil/contracts';

/** Règle de signature d'un instantané de M2. */
export interface M2SigningRule {
  entityModule: 'm2';
  entityType: string;
  meaning: SignatureMeaning;
  permission: string;
}

const rule = (
  entityType: string,
  meaning: SignatureMeaning,
  permission: string,
): M2SigningRule => ({
  entityModule: 'm2',
  entityType,
  meaning,
  permission,
});

/** Règles de M2 (§3.1, §3.3, §3.5, §3.6, §3.7). */
export const M2_SIGNING_RULES: readonly M2SigningRule[] = [
  rule('m2_reporting_schedule', 'approved', 'm2.schedule.approve'),
  rule('m2_signal', 'reviewed', 'm2.signal.validate'),
  rule('m2_signal', 'approved', 'm2.signal.decide'),
  rule('m2_foreign_action', 'reviewed', 'm2.foreign_action.triage'),
  rule('m2_risk_management_plan', 'approved', 'm2.rmp.approve'),
  rule('m2_risk_communication', 'approved', 'm2.risk_comm.sign'),
];
