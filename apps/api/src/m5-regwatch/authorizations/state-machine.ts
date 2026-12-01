/**
 * Machine à états d'une autorisation (§3.2) : transitions permises et statut correspondant de
 * `RegulatoryAuthorization` (core).
 *
 * @packageDocumentation
 */
import type {
  AuthorizationStatus,
  AuthorizationType,
  SubmissionAuthority,
} from '@biovigil/contracts';
import type { M5AuthEvent, M5AuthStatus, M5AuthSubtype } from '@biovigil/contracts/m5';

/** Transitions : événement → (état de départ → état d'arrivée). */
export const M5_AUTH_TRANSITIONS: Readonly<
  Record<M5AuthEvent, Partial<Record<M5AuthStatus, M5AuthStatus>>>
> = {
  start: { planned: 'in_preparation' },
  submit: { in_preparation: 'submitted' },
  acknowledge: { submitted: 'screening' },
  accept: { screening: 'in_review' },
  request_info: { screening: 'clock_stopped', in_review: 'clock_stopped' },
  respond: { clock_stopped: 'in_review' },
  issue: { in_review: 'issued' },
  refuse: { in_review: 'refused' },
  withdraw: { submitted: 'withdrawn', in_review: 'withdrawn' },
  activate: { issued: 'active' },
  renewal_due: { active: 'renewal_due' },
  renew: { renewal_due: 'active' },
  suspend: { active: 'suspended' },
  reinstate: { suspended: 'active' },
  expire: { active: 'expired' },
  cancel: { active: 'cancelled' },
  waive_requirement: { planned: 'not_required' },
};

/** Événements réservés au système (horloge). */
export const SYSTEM_EVENTS: readonly M5AuthEvent[] = ['renewal_due', 'expire'];

/** Statut core correspondant (`AuthorizationStatus`). */
export function coreStatus(s: M5AuthStatus): AuthorizationStatus {
  switch (s) {
    case 'planned':
    case 'in_preparation':
    case 'not_required':
      return 'draft';
    case 'submitted':
    case 'screening':
    case 'in_review':
    case 'clock_stopped':
    case 'issued':
      return 'pending';
    case 'active':
    case 'renewal_due':
      return 'active';
    case 'suspended':
      return 'suspended';
    case 'expired':
      return 'expired';
    default:
      return 'cancelled';
  }
}

/** Type core le plus proche (CR-M5-01 : `subtype` porte le détail). */
export function coreType(subtype: M5AuthSubtype): AuthorizationType {
  switch (subtype) {
    case 'admin_submission_loa':
      return 'admin_submission';
    case 'din_application_div1':
      return 'din';
    case 'ands':
      return 'noc';
    case 'rsd_dealer_licence':
    case 'rsd_licence_amendment':
    case 'rsd_licence_renewal':
    case 'rsd_personnel_change':
      return 'rsd_dealer_licence';
    case 'del_amendment':
    case 'del_foreign_building':
    case 'sterile_activity_notice':
      return 'del_amendment';
    case 'del_annual_review':
      return 'del';
    case 'import_permit':
      return 'import_permit';
    case 'export_permit':
      return 'export_permit';
    case 'market_notification':
    case 'annual_drug_notification':
      return 'market_notification';
    case 'right_to_sell':
      return 'right_to_sell';
    case 'ramq_manufacturer_recognition':
      return 'ramq_manufacturer_recognition';
    case 'pcpa_tpf':
      return 'pcpa_tpf';
    case 'inesss_evaluation':
      return 'inesss_evaluation';
    case 'ramq_listing':
      return 'ramq_listing';
    case 'small_business_status':
      return 'small_business_status';
  }
}

/** Autorité par défaut d'un sous-type. */
export function defaultAuthority(subtype: M5AuthSubtype): SubmissionAuthority {
  if (subtype.startsWith('rsd_') || subtype.endsWith('_permit')) return 'HC_OCS';
  if (subtype.startsWith('del_') || subtype === 'sterile_activity_notice') return 'HC_ROEB';
  if (subtype.startsWith('ramq_')) return 'RAMQ';
  if (subtype === 'inesss_evaluation') return 'INESSS';
  if (subtype === 'pcpa_tpf') return 'pCPA';
  return 'HC_PDD';
}

/** Permis RSD (seuls sous-types ouverts à `qp_rsd`). */
export function isRsdPermit(subtype: M5AuthSubtype): boolean {
  return subtype === 'import_permit' || subtype === 'export_permit';
}
