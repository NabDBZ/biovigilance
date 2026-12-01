// Outils communs des tests de M5 (travailleur) : réexports et jeux figés synthétiques.
export * from '../../src/m5/index.js';
export type { DpdProduct } from '../../src/m5/connectors/dpd_api/connector.js';

/** Fichier de rappels synthétique (forme de `SCRSAMDonneesOuvertes.json`). */
export const RECALLS_SYNTH = JSON.stringify([
  {
    NID: 'SYN-1',
    Titre: 'SYNTH Hydromorphone injectable : rappel',
    URL: 'https://exemple.test/r1',
    Organization: 'Médicaments et produits de santé',
    Produit: 'Hydromorphone (synthétique)',
    'Classe de rappel': 'Type I',
    'Dernière mise à jour': '2027-02-01',
    Archivé: false,
  },
]);
