/**
 * Règles de signature des instantanés de M7, déclarées à `@biovigil/esign` par le module
 * propriétaire (convention DC-M0-ESIGN, comme M1 à M5) : type d'entité, signification et
 * permission exigée pour créer le défi. Les contrôles plus fins (rôle attendu au rang de la
 * signature, demandeur exclu, permission de clôture `m7.quality.close` réservée à l'AQ) restent
 * dans les services du domaine.
 *
 * Sans ces règles, `PrismaEsignService` refuse tout défi d'un instantané de M7
 * (`esign.errors.no_signing_rule`) : les changements restaient `pending_approval` et aucune
 * déviation ne passait à `capa_required` (défaut relevé par `pnpm demo:enrich`).
 *
 * @packageDocumentation
 */
import type { SignatureMeaning } from '@biovigil/contracts';

/** Règle de signature d'un instantané de M7. */
export interface M7SigningRule {
  entityModule: 'm7';
  entityType: string;
  meaning: SignatureMeaning;
  permission: string;
}

const rule = (
  entityType: string,
  meaning: SignatureMeaning,
  permission: string,
): M7SigningRule => ({ entityModule: 'm7', entityType, meaning, permission });

/** Règles de M7 (spec §3.2, §3.3 ; REQ-M7-005, REQ-M7-018, REQ-M7-019, REQ-M7-027). */
export const M7_SIGNING_RULES: readonly M7SigningRule[] = [
  // Approbation d'un changement : AQ, plus pv_head, qp_rsd, privacy_officer selon l'impact (§3.2).
  rule('change_request', 'approved', 'm7.change.approve'),
  // Déviation : conclusion de l'enquête (`capa_required` | `closed_no_capa`), clôture, et
  // approbation d'une déviation planifiée avant application (§3.3). La clôture et l'approbation
  // préalable exigent en plus `m7.quality.close` (AQ), contrôlée par le service.
  rule('deviation', 'approved', 'm7.deviation.investigate'),
  // CAPA : approbation du plan (`planned` → `in_progress`) et clôture après vérification de
  // l'efficacité (`m7.quality.close`, contrôlée par le service).
  rule('capa', 'approved', 'm7.capa.manage'),
];

/** Registre des règles de signature (sous-ensemble de `SigningRuleRegistry` de `@biovigil/esign`). */
export interface M7SigningRuleRegistry {
  snapshotRule(module: 'm7', type: string, meaning: SignatureMeaning): unknown;
  registerSnapshotRule(rule: M7SigningRule): void;
}

/** Déclare les règles de M7 au registre d'esign (idempotent) ; renvoie le nombre ajouté. */
export function registerM7SigningRules(registry: M7SigningRuleRegistry | undefined): number {
  if (!registry) return 0;
  let added = 0;
  for (const r of M7_SIGNING_RULES) {
    if (!registry.snapshotRule(r.entityModule, r.entityType, r.meaning)) {
      registry.registerSnapshotRule(r);
      added += 1;
    }
  }
  return added;
}
