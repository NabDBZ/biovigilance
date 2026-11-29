/**
 * Tâches planifiées de la piste d'audit, à enregistrer par le travailleur
 * (`apps/worker/src/m0-core/audit/**`, intégration à faire quand l'application existera) :
 * - `audit-chain-anchor` : toutes les heures (`AUDIT_ANCHOR_CRON`) ;
 * - `audit-chain-verify` : chaque jour à 02:00 HE (`AUDIT_VERIFY_CRON`, M0 §12.2) ; un échec
 *   publie `core.audit.chain_verification_failed` (incident critique, M7).
 *
 * @packageDocumentation
 */
import type { ChainVerificationResult, RequestContext, UUID } from '@biovigil/contracts';
import { uuidv7 } from '@biovigil/security';
import type { AnchorCycleResult, PostgresAuditService } from '../service.js';
import { AUDIT_JOBS_TIMEZONE, AUDIT_VERIFY_CRON } from '../verify/verifier.js';
import { AUDIT_ANCHOR_CRON } from './anchorer.js';

/** Identifiant de l'acteur système des tâches de l'audit (même valeur que `@biovigil/testing`). */
export const AUDIT_SYSTEM_ACTOR_ID = '00000000-0000-7000-8000-000000000001' as UUID;

/** Contexte système d'une exécution de tâche (corrélation propre à l'exécution). */
export function auditSystemContext(job: string): RequestContext {
  return {
    actor: { kind: 'system', id: AUDIT_SYSTEM_ACTOR_ID, roles: [], permissions: new Set() },
    locale: 'fr',
    correlationId: `job:${job}:${uuidv7()}`,
  };
}

/** Définition d'une tâche planifiée. */
export interface AuditJobDef<T> {
  name: string;
  cron: string;
  timezone: string;
  run: (service: PostgresAuditService) => Promise<T>;
}

/** Ancrage horaire WORM de la tête de chaîne. */
export const auditAnchorJob: AuditJobDef<AnchorCycleResult> = {
  name: 'audit-chain-anchor',
  cron: AUDIT_ANCHOR_CRON,
  timezone: AUDIT_JOBS_TIMEZONE,
  run: (service) => service.anchorHead(auditSystemContext('audit-chain-anchor')),
};

/** Vérification complète quotidienne (recalcul des hachages + ancrages WORM). */
export const auditVerifyJob: AuditJobDef<ChainVerificationResult> = {
  name: 'audit-chain-verify',
  cron: AUDIT_VERIFY_CRON,
  timezone: AUDIT_JOBS_TIMEZONE,
  run: (service) => service.verifyAndReport(auditSystemContext('audit-chain-verify')),
};

/** Tâches de l'audit pour le travailleur. */
export const AUDIT_JOBS = [auditAnchorJob, auditVerifyJob] as const;
