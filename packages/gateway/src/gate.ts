/**
 * Barrière du mode direct (lot M6-04 ; `M6_soumissions.md` §11.1, REQ-M6-002, REQ-M6-007,
 * REQ-M6-022) : fonction pure qui dit si un canal peut transmettre **réellement** (connecteur
 * AS2 ou API) vers une autorité, et sinon quelles conditions manquent. Le mode effectif est
 * `package` (paquet à télécharger) tant qu'une seule condition manque.
 *
 * Conditions (toutes requises, `M6_DIRECT_MODE_GATE_CONDITIONS`) :
 * - `enrollment_in_production` : démarches externes du canal au statut `production` (ou
 *   `test_passed`… jamais : seul `production` lève la barrière ; pour l'environnement d'essai
 *   externe, la démarche d'essai doit être `test_passed` ou `production`). CESG = démarche
 *   P-01 (compte ESG, lettre de non-répudiation) ; CVP = démarche P-03 (TPMO) ;
 * - `certificate_active` : certificat AS2 `active` qui expire dans plus de 7 jours ;
 * - `connector_qualified` : OQ/PQ approuvé par M7 (`validation.connector.qualified`) ;
 * - `dual_approval` : approbation RA puis co-approbation QA, par deux personnes distinctes ;
 * - `direct_mode_flag` : flag global `m6.direct_mode.enabled` approuvé (absent = `false`).
 *
 * Le bac à sable local (simulateur `tools/m6-simulator`) n'est **pas** une transmission réelle :
 * il ne passe pas par cette barrière mais par {@link assertSandboxEndpoint} (boucle locale).
 *
 * @packageDocumentation
 */
import {
  M6_DIRECT_MODE_FLAG,
  M6_DIRECT_MODE_GATE_CONDITIONS,
  M6_DIRECT_MODE_MIN_CERT_DAYS,
  type M6DirectModeGate,
  type M6DirectModeGateCondition,
  type M6EnrollmentKind,
  type M6EnrollmentStatus,
  type M6Environment,
} from '@biovigil/contracts/m6';
import type { SubmissionChannel } from '@biovigil/contracts';

/** Canaux AS2 (certificat exigé). */
export const M6_AS2_CHANNELS: readonly SubmissionChannel[] = ['CESG_AS2', 'CVP_AS2'];

/**
 * Démarches externes exigées par canal et par environnement externe (§11.1, `03_plan_agents.md`
 * §9 : P-01 pour le CESG, P-03 pour Canada Vigilance). Un canal absent de la table ne peut
 * jamais passer en mode direct (USP, portail, poste, support physique : toujours assistés).
 */
export const M6_DIRECT_MODE_REQUIRED_ENROLLMENTS: Readonly<
  Partial<Record<SubmissionChannel, Readonly<Record<M6Environment, readonly M6EnrollmentKind[]>>>>
> = {
  CESG_AS2: {
    test: ['fda_esg_account_test', 'fda_lnr'],
    production: ['fda_esg_account_prod', 'fda_lnr', 'hc_rep_company_id'],
  },
  // API NextGen : en plus, confirmation écrite que l'API achemine vers « HC » (QO-25).
  CESG_API: {
    test: ['fda_esg_account_test', 'fda_lnr'],
    production: ['fda_esg_account_prod', 'fda_lnr', 'hc_rep_company_id'],
  },
  CVP_AS2: { test: ['tpmo_e2b_test'], production: ['tpmo_e2b_prod'] },
  email: { test: ['shared_mailbox'], production: ['shared_mailbox'] },
  fax: { test: ['fax_provider'], production: ['fax_provider'] },
};

/** Flag de la confirmation de l'acheminement de l'API NextGen vers « HC » (QO-25 ; défaut `false`). */
export const M6_CESG_API_HC_ROUTING_FLAG = 'm6.cesg_api.hc_routing_confirmed';

/** Démarche externe (forme minimale de `M6ExternalEnrollment`). */
export interface GateEnrollment {
  kind: M6EnrollmentKind;
  environment?: M6Environment | null;
  status: M6EnrollmentStatus;
  expiresAt?: Date | null;
}

/** Configuration de canal (forme minimale de `M6ChannelConfig`). */
export interface GateChannelConfig {
  validationRecordId?: string | null;
  approvedById?: string | null;
  qaApprovedById?: string | null;
}

/** Certificat AS2 (forme minimale de `M6Certificate`). */
export interface GateCertificate {
  status: string;
  notAfter: Date;
}

/** Entrée de {@link evaluateDirectModeGate}. */
export interface DirectModeGateInput {
  channel: SubmissionChannel;
  environment: M6Environment;
  now: Date;
  enrollments: readonly GateEnrollment[];
  channelConfig?: GateChannelConfig | null;
  certificate?: GateCertificate | null;
  /** OQ/PQ du connecteur approuvé par M7 (`validation.connector.qualified`). */
  connectorQualified: boolean;
  /** Valeurs des flags (absent = `false`, valeur prudente). */
  flags: Readonly<Record<string, boolean>>;
}

const DAY_MS = 86_400_000;

function enrollmentSatisfied(
  e: GateEnrollment | undefined,
  environment: M6Environment,
  now: Date,
): boolean {
  if (!e) return false;
  if (e.expiresAt && e.expiresAt.getTime() <= now.getTime()) return false;
  if (environment === 'production') return e.status === 'production';
  return e.status === 'test_passed' || e.status === 'production';
}

/** Démarche correspondante : celle de l'environnement visé, sinon celle sans environnement. */
function findEnrollment(
  enrollments: readonly GateEnrollment[],
  kind: M6EnrollmentKind,
  environment: M6Environment,
): GateEnrollment | undefined {
  return (
    enrollments.find((e) => e.kind === kind && e.environment === environment) ??
    enrollments.find((e) => e.kind === kind && (e.environment ?? null) === null)
  );
}

/** Démarches manquantes pour un canal (pour le message d'erreur ; codes seulement). */
export function missingEnrollments(
  input: Pick<DirectModeGateInput, 'channel' | 'environment' | 'enrollments' | 'now'>,
): M6EnrollmentKind[] {
  const required = M6_DIRECT_MODE_REQUIRED_ENROLLMENTS[input.channel]?.[input.environment];
  if (!required) return [];
  return required.filter(
    (k) =>
      !enrollmentSatisfied(
        findEnrollment(input.enrollments, k, input.environment),
        input.environment,
        input.now,
      ),
  );
}

/**
 * Évalue la barrière du mode direct. Résultat conforme à `m6DirectModeGateSchema` :
 * `allowed` est vrai si et seulement si `missing` est vide.
 */
export function evaluateDirectModeGate(input: DirectModeGateInput): M6DirectModeGate {
  const required = M6_DIRECT_MODE_REQUIRED_ENROLLMENTS[input.channel]?.[input.environment];
  if (!required) {
    // Canal toujours assisté : aucune transmission directe possible.
    return { allowed: false, missing: [...M6_DIRECT_MODE_GATE_CONDITIONS] };
  }
  const missing: M6DirectModeGateCondition[] = [];
  const enrollmentOk =
    missingEnrollments(input).length === 0 &&
    (input.channel !== 'CESG_API' || input.flags[M6_CESG_API_HC_ROUTING_FLAG] === true);
  if (!enrollmentOk) missing.push('enrollment_in_production');
  if (M6_AS2_CHANNELS.includes(input.channel)) {
    const c = input.certificate;
    const ok =
      !!c &&
      c.status === 'active' &&
      c.notAfter.getTime() - input.now.getTime() > M6_DIRECT_MODE_MIN_CERT_DAYS * DAY_MS;
    if (!ok) missing.push('certificate_active');
  }
  if (!input.connectorQualified || !input.channelConfig?.validationRecordId) {
    missing.push('connector_qualified');
  }
  const cfg = input.channelConfig;
  if (!cfg?.approvedById || !cfg.qaApprovedById || cfg.approvedById === cfg.qaApprovedById) {
    missing.push('dual_approval');
  }
  if (input.flags[M6_DIRECT_MODE_FLAG] !== true) missing.push('direct_mode_flag');
  return { allowed: missing.length === 0, missing };
}

/**
 * Gate demandé par la RA (première moitié de la double approbation) : toutes les conditions
 * sauf `dual_approval`, qui sera complétée par la QA (`POST /channels/{id}/approve-direct`).
 */
export function preApprovalMissing(gate: M6DirectModeGate): M6DirectModeGateCondition[] {
  return gate.missing.filter((m) => m !== 'dual_approval');
}

/** Clé i18n du premier motif de refus du mode direct (scénario §13 « mode direct interdit »). */
export function directModeBlockedKey(missing: readonly M6DirectModeGateCondition[]): string {
  const first = missing[0];
  switch (first) {
    case 'enrollment_in_production':
      return 'm6.errors.enrollment_not_production';
    case 'certificate_active':
      return 'm6.errors.certificate_not_active';
    case 'connector_qualified':
      return 'm6.errors.connector_not_qualified';
    case 'dual_approval':
      return 'm6.errors.dual_approval_missing';
    case 'direct_mode_flag':
      return 'm6.errors.direct_mode_flag_off';
    default:
      return 'm6.errors.direct_mode_blocked';
  }
}

/** Hôtes de boucle locale acceptés par le bac à sable. */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * Hôtes réels connus des autorités : refusés même en bac à sable (garde-fou ; liste non
 * exhaustive, la règle principale est la boucle locale).
 */
const REAL_AUTHORITY_HOST_SUFFIXES = ['fda.gov', 'fda.hhs.gov', 'hc-sc.gc.ca', 'canada.ca'];

/**
 * Bac à sable : refuse tout point de terminaison qui n'est pas la boucle locale (simulateur
 * `tools/m6-simulator`). Aucune URL réelle de la FDA, de Santé Canada ou de Canada Vigilance
 * n'est jamais configurée par défaut ni acceptée par la doublure de dev.
 */
export function assertSandboxEndpoint(url: string): URL {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error('m6.sandbox.invalid_endpoint');
  }
  const host = u.hostname.toLowerCase();
  if (REAL_AUTHORITY_HOST_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`))) {
    throw new Error('m6.sandbox.real_authority_endpoint_refused');
  }
  if (!LOOPBACK_HOSTS.has(host)) throw new Error('m6.sandbox.non_loopback_endpoint_refused');
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('m6.sandbox.invalid_endpoint');
  }
  return u;
}

/** Vrai si l'URL désigne la boucle locale (bac à sable). */
export function isSandboxEndpoint(url: string): boolean {
  try {
    assertSandboxEndpoint(url);
    return true;
  } catch {
    return false;
  }
}
