/**
 * Base réglementaire de M1 (REQ-M1-001, REQ-M1-042) : textes appliqués par le traitement des cas et
 * dates de mise en œuvre. Source unique pour l'écran de validation (M7) et la recette : ajouter une
 * ligne ne change aucun comportement, mais la recette exige que chaque texte nomme un `REQ`.
 *
 * @packageDocumentation
 */

/** Texte appliqué. */
export interface RegulatoryBasisItem {
  code: string;
  title: string;
  /** Date de mise en œuvre par Santé Canada, le cas échéant (AAAA-MM-JJ). */
  inForceFrom?: string;
  /** Exigences de la spec couvertes. */
  reqs: readonly string[];
}

/** Textes appliqués par M1. */
export const M1_REGULATORY_BASIS: readonly RegulatoryBasisItem[] = [
  {
    code: 'RAD_C01_016_019',
    title:
      'Règlement sur les aliments et drogues, C.01.016 à C.01.019 : la non-conformité de PV interdit la vente',
    reqs: ['REQ-M1-001'],
  },
  {
    code: 'ICH_E2D_R1',
    title: 'ICH E2D(R1) : gestion des données de sécurité après autorisation',
    // Mise en œuvre par Santé Canada depuis le 12 janvier 2026 (page ICH de Santé Canada).
    inForceFrom: '2026-01-12',
    reqs: ['REQ-M1-042', 'REQ-M1-015', 'REQ-M1-016', 'REQ-M1-040'],
  },
  {
    code: 'LD_EI_2018',
    title: 'Ligne directrice Déclaration des effets indésirables (LD-EI)',
    reqs: ['REQ-M1-002', 'REQ-M1-014', 'REQ-M1-028'],
  },
  {
    code: 'ICH_E2B_R3',
    title: 'ICH E2B(R3) (en cours de mise en œuvre) et E2B(R2) en repli',
    reqs: ['REQ-M1-019', 'REQ-M1-037', 'REQ-M1-038'],
  },
];

/** Textes en vigueur à une date (AAAA-MM-JJ). */
export function basisInForce(on: string): RegulatoryBasisItem[] {
  return M1_REGULATORY_BASIS.filter((b) => !b.inForceFrom || b.inForceFrom <= on);
}
