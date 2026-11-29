/**
 * Bibliothèque des 49 PNF que la plateforme doit appuyer (`M7_qualite_validation.md` §10.2) :
 * code, famille, titre français, modules BioVigil liés et base. Le contenu des PNF est rédigé
 * par Biomed (M0 `documents`) ; les titres anglais sont à fournir par Biomed (le titre français
 * est repris en attendant). Généré depuis la spec ; ne pas modifier à la main.
 *
 * @packageDocumentation
 */

import type { M7SopFamily } from './enums.js';

/** Entrée du catalogue des PNF. */
export interface M7SopCatalogueEntry {
  code: string;
  family: M7SopFamily;
  titleFr: string;
  modules: string[];
  basis: string;
}

/** Catalogue des PNF (§10.2, 49 entrées). */
export const M7_SOP_CATALOGUE: readonly M7SopCatalogueEntry[] = [
  {
    code: 'PNF-PV-001',
    family: 'PV',
    titleFr: 'Réception, saisie et suivi des effets indésirables (jour 0, critères minimaux)',
    modules: ['m1'],
    basis: 'GUI-0102 ; ligne directrice EI',
  },
  {
    code: 'PNF-PV-002',
    family: 'PV',
    titleFr: 'Évaluation médicale : gravité, caractère attendu, causalité (QHCP)',
    modules: ['m1'],
    basis: 'GUI-0102',
  },
  {
    code: 'PNF-PV-003',
    family: 'PV',
    titleFr: 'Déclaration accélérée (15 j) et transmission E2B ou repli',
    modules: ['m1', 'm6'],
    basis: 'C.01.017',
  },
  {
    code: 'PNF-PV-004',
    family: 'PV',
    titleFr: "Suivis (*follow-up*) et redémarrage de l'horloge",
    modules: ['m1'],
    basis: 'Ligne directrice EI',
  },
  {
    code: 'PNF-PV-005',
    family: 'PV',
    titleFr: 'Rapports de synthèse annuels (ASR) et rapports sur un enjeu (IRSR)',
    modules: ['m2', 'm6'],
    basis: 'C.01.018-019',
  },
  {
    code: 'PNF-PV-006',
    family: 'PV',
    titleFr: "Notification d'un changement important des risques et avantages",
    modules: ['m2', 'm6'],
    basis: 'C.01.018',
  },
  {
    code: 'PNF-PV-007',
    family: 'PV',
    titleFr: "Gestion des signaux et veille de l'environnement",
    modules: ['m2'],
    basis: 'GUI-0102',
  },
  {
    code: 'PNF-PV-008',
    family: 'PV',
    titleFr: 'Veille bibliographique',
    modules: ['m3'],
    basis: 'GUI-0102',
  },
  {
    code: 'PNF-PV-009',
    family: 'PV',
    titleFr: 'Mesures étrangères (risque grave)',
    modules: ['m2', 'm5'],
    basis: 'RAD',
  },
  {
    code: 'PNF-PV-010',
    family: 'PV',
    titleFr: "Échec inhabituel d'efficacité",
    modules: ['m1'],
    basis: 'C.01.017',
  },
  {
    code: 'PNF-PV-011',
    family: 'PV',
    titleFr: 'Ententes de PV (SDEA) et rapprochement avec les partenaires (Rusan, concédants)',
    modules: ['m7'],
    basis: 'GUI-0102',
  },
  {
    code: 'PNF-PV-012',
    family: 'PV',
    titleFr:
      "Mise à jour de l'étiquetage pour la sécurité (y compris l'alignement sur le concédant dans les 30 j)",
    modules: ['m5'],
    basis: 'GUI-0102 ; traitement administratif',
  },
  {
    code: 'PNF-PV-013',
    family: 'PV',
    titleFr:
      'Formation PV de tout le personnel (ventes, service à la clientèle, information médicale)',
    modules: ['m7'],
    basis: 'GUI-0102',
  },
  {
    code: 'PNF-PV-014',
    family: 'PV',
    titleFr: 'Conservation et récupération des dossiers de PV (25 ans, 72 h)',
    modules: ['m0', 'm7'],
    basis: 'C.01.020',
  },
  {
    code: 'PNF-PV-015',
    family: 'PV',
    titleFr: 'Désignation et suppléance du responsable PV',
    modules: ['m7'],
    basis: 'GUI-0102',
  },
  {
    code: 'PNF-QA-001',
    family: 'QA',
    titleFr: 'Maîtrise des documents et des PNF',
    modules: ['m0', 'm7'],
    basis: 'GUI-0102',
  },
  {
    code: 'PNF-QA-002',
    family: 'QA',
    titleFr: 'Formation et qualification',
    modules: ['m7'],
    basis: 'GUI-0102',
  },
  {
    code: 'PNF-QA-003',
    family: 'QA',
    titleFr: 'Déviations',
    modules: ['m7'],
    basis: 'GUI-0102',
  },
  {
    code: 'PNF-QA-004',
    family: 'QA',
    titleFr: "CAPA et vérification de l'efficacité",
    modules: ['m7'],
    basis: 'GUI-0102',
  },
  {
    code: 'PNF-QA-005',
    family: 'QA',
    titleFr: 'Gestion des changements',
    modules: ['m7'],
    basis: 'GUI-0102 ; Annexe 11 §10',
  },
  {
    code: 'PNF-QA-006',
    family: 'QA',
    titleFr: 'Audits internes et audits de fournisseurs',
    modules: ['m7'],
    basis: 'GUI-0102',
  },
  {
    code: 'PNF-QA-007',
    family: 'QA',
    titleFr: 'Qualification des fournisseurs (dont TI et infonuagique)',
    modules: ['m7'],
    basis: 'Annexe 11 §3',
  },
  {
    code: 'PNF-QA-008',
    family: 'QA',
    titleFr: 'Préparation et conduite des inspections (BPV, BPF, BSC)',
    modules: ['m7'],
    basis: 'GUI-0063',
  },
  {
    code: 'PNF-QA-009',
    family: 'QA',
    titleFr: 'Rappels (24 h, stratégie en 72 h)',
    modules: ['m4', 'm6'],
    basis: 'GUI-0039',
  },
  {
    code: 'PNF-QA-010',
    family: 'QA',
    titleFr: 'Pénuries et cessations de vente',
    modules: ['m4', 'm6'],
    basis: 'RAD C.01.014.9 et suiv.',
  },
  {
    code: 'PNF-QA-011',
    family: 'QA',
    titleFr: 'Plaintes qualité',
    modules: ['m4'],
    basis: 'BPF',
  },
  {
    code: 'PNF-CSV-001',
    family: 'CSV',
    titleFr: 'Validation des systèmes informatisés',
    modules: ['m7'],
    basis: 'Annexe 11 §4 ; GUI-0102',
  },
  {
    code: 'PNF-CSV-002',
    family: 'CSV',
    titleFr: 'Gestion et revue des accès',
    modules: ['m0', 'm7'],
    basis: 'Annexe 11 §12',
  },
  {
    code: 'PNF-CSV-003',
    family: 'CSV',
    titleFr: "Revue de la piste d'audit",
    modules: ['m7'],
    basis: 'Annexe 11 §9 ; PI 041-1 §9.8',
  },
  {
    code: 'PNF-CSV-004',
    family: 'CSV',
    titleFr: 'Sauvegarde, restauration et archivage',
    modules: ['m7'],
    basis: 'Annexe 11 §7, §17',
  },
  {
    code: 'PNF-CSV-005',
    family: 'CSV',
    titleFr: 'Gestion des incidents TI',
    modules: ['m7'],
    basis: 'Annexe 11 §13',
  },
  {
    code: 'PNF-CSV-006',
    family: 'CSV',
    titleFr: 'Continuité des activités : mode manuel et retour',
    modules: ['m7'],
    basis: 'Annexe 11 §16 ; GUI-0102',
  },
  {
    code: 'PNF-CSV-007',
    family: 'CSV',
    titleFr: 'Signatures électroniques',
    modules: ['m0'],
    basis: 'Annexe 11 §14',
  },
  {
    code: 'PNF-CSV-008',
    family: 'CSV',
    titleFr: 'Revue périodique des systèmes',
    modules: ['m7'],
    basis: 'Annexe 11 §11',
  },
  {
    code: 'PNF-CSV-009',
    family: 'CSV',
    titleFr: 'Mise en production et déploiement',
    modules: ['m7'],
    basis: 'Annexe 11 §10',
  },
  {
    code: 'PNF-CSV-010',
    family: 'CSV',
    titleFr: "Migration de données (dont l'import de la documentation antérieure)",
    modules: ['m7'],
    basis: 'Annexe 11 §4.8',
  },
  {
    code: 'PNF-RA-001',
    family: 'RA',
    titleFr: 'Soumissions électroniques (CESG, REP, eCTD, non-eCTD) et accusés',
    modules: ['m6'],
    basis: 'REQ-M6-001 à 021',
  },
  {
    code: 'PNF-RA-002',
    family: 'RA',
    titleFr: "Canaux de repli et preuves d'envoi",
    modules: ['m6'],
    basis: 'REQ-M6-024, 029',
  },
  {
    code: 'PNF-RSD-001',
    family: 'RSD',
    titleFr: 'Pertes et vols (police 24 h, ministre 72 h)',
    modules: ['m4', 'm6'],
    basis: 'RSD art. 67-68',
  },
  {
    code: 'PNF-RSD-002',
    family: 'RSD',
    titleFr: 'Rapport mensuel (15 du mois suivant)',
    modules: ['m4', 'm6'],
    basis: 'RSD art. 85',
  },
  {
    code: 'PNF-RSD-003',
    family: 'RSD',
    titleFr: "Permis d'importation et d'exportation",
    modules: ['m5'],
    basis: 'RSD',
  },
  {
    code: 'PNF-RSD-004',
    family: 'RSD',
    titleFr: 'Transactions douteuses (72 h)',
    modules: ['m4'],
    basis: 'RSD art. 69',
  },
  {
    code: 'PNF-RSD-005',
    family: 'RSD',
    titleFr: 'Destruction des substances désignées',
    modules: ['m4'],
    basis: 'RSD',
  },
  {
    code: 'PNF-PRP-001',
    family: 'PRP',
    titleFr: 'Gouvernance des renseignements personnels et désignation du responsable',
    modules: ['m7'],
    basis: 'Loi 25 art. 3.1-3.2',
  },
  {
    code: 'PNF-PRP-002',
    family: 'PRP',
    titleFr: 'EFVP',
    modules: ['m7'],
    basis: 'art. 3.3, 17',
  },
  {
    code: 'PNF-PRP-003',
    family: 'PRP',
    titleFr: 'Incidents de confidentialité et registre',
    modules: ['m7'],
    basis: 'art. 3.5-3.8 ; règlement',
  },
  {
    code: 'PNF-PRP-004',
    family: 'PRP',
    titleFr: "Demandes d'accès et de rectification",
    modules: ['m7'],
    basis: 'Loi sur le privé',
  },
  {
    code: 'PNF-PRP-005',
    family: 'PRP',
    titleFr: 'Conservation, destruction et anonymisation',
    modules: ['m7'],
    basis: 'art. 23',
  },
  {
    code: 'PNF-PRP-006',
    family: 'PRP',
    titleFr: 'Communication hors Québec',
    modules: ['m7'],
    basis: 'art. 17',
  },
];
