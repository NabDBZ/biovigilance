/**
 * Inventaire des renseignements personnels et de leurs flux (lot M0-53 ; REQ-M0-055 ; Loi 25,
 * art. 3.3 et 17). M0 fournit l'inventaire à partir des manifestes ; M7 produit l'EFVP.
 *
 * Les flux hors Québec (Toronto, Rusan en Inde, passerelle de la FDA, fournisseurs) exigent une
 * EFVP et une entente écrite **avant** la production et passent par `TransferGuard`.
 *
 * @packageDocumentation
 */
import type { EntityTypeDef } from '@biovigil/contracts';

/** Ligne de l'inventaire. */
export interface PiiInventoryEntry {
  module: string;
  entityType: string;
  piiPaths: string[];
  retentionClass: string;
}

/** Flux de renseignements personnels. */
export interface PiiFlow {
  id: string;
  from: string;
  to: string;
  purpose: string;
  /** Hors Québec : EFVP et entente écrite préalables (Loi 25, art. 17). */
  outsideQuebec: boolean;
  /** Passe par `TransferGuard` (autorisation de transfert). */
  viaTransferGuard: boolean;
  /** Identifiants de pièces exigées avant la production. */
  requiredEvidence: ('efvp' | 'written_agreement')[];
}

/** Flux déclarés (CLAUDE.md §2, `01_architecture.md` §8). */
export const PII_FLOWS: readonly PiiFlow[] = [
  {
    id: 'hosting_quebec',
    from: 'BioVigil',
    to: 'Hébergement Azure Canada Est (Québec)',
    purpose: 'Stockage principal',
    outsideQuebec: false,
    viaTransferGuard: false,
    requiredEvidence: ['written_agreement'],
  },
  {
    id: 'backup_canada',
    from: 'BioVigil',
    to: 'Sauvegarde Canada Centre (Toronto)',
    purpose: 'Sauvegarde et reprise',
    outsideQuebec: true,
    viaTransferGuard: false,
    requiredEvidence: ['efvp', 'written_agreement'],
  },
  {
    id: 'pv_subcontractor',
    from: 'BioVigil',
    to: 'Sous-traitant PV (Rusan, Inde)',
    purpose: 'Traitement de cas de pharmacovigilance',
    outsideQuebec: true,
    viaTransferGuard: true,
    requiredEvidence: ['efvp', 'written_agreement'],
  },
  {
    id: 'authority_gateway',
    from: 'BioVigil',
    to: 'Passerelle de soumission (Santé Canada, FDA)',
    purpose: 'Soumissions réglementaires',
    outsideQuebec: true,
    viaTransferGuard: true,
    requiredEvidence: ['efvp'],
  },
];

/** Inventaire des entités qui portent des champs PII. */
export function buildPiiInventory(entityTypes: readonly EntityTypeDef[]): PiiInventoryEntry[] {
  return entityTypes
    .filter((e) => e.piiPaths.length > 0)
    .map((e) => ({
      module: e.module,
      entityType: e.type,
      piiPaths: [...e.piiPaths].sort(),
      retentionClass: e.retentionClass,
    }))
    .sort((a, b) => `${a.module}.${a.entityType}`.localeCompare(`${b.module}.${b.entityType}`));
}

/** Flux qui exigent une pièce avant la mise en production, et qu'il manque. */
export function missingFlowEvidence(
  have: ReadonlySet<string>,
  flows: readonly PiiFlow[] = PII_FLOWS,
): string[] {
  return flows.flatMap((f) =>
    f.requiredEvidence.filter((e) => !have.has(`${f.id}:${e}`)).map((e) => `${f.id}:${e}`),
  );
}
