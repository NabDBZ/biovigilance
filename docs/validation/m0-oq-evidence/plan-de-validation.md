# Plan de validation du socle M0 (extrait pour la qualification)

REQ-M0-001 (gestion du risque pendant tout le cycle de vie), REQ-M0-004 (validation avant mise en
service). Références : Annexe 11 (PIC/S) §4.1, GAMP 5 (2e éd.), ICH Q9.

## Approche fondée sur le risque

L'effort de validation est proportionné à l'impact GxP, à la complexité et à la nouveauté de chaque
fonction (pensée critique ; pas de test systématique de ce qui n'a pas d'impact).

| Fonction de M0 | Impact GxP | Complexité | Nouveauté | Effort |
|---|---|---|---|---|
| Piste d'audit chaînée, signatures, lien signature-version | Élevé | Élevée | Faible | Maximal : tests automatisés d'immuabilité, de chaîne et de hachage (CI + OQ) |
| Calcul des échéances | Élevé | Élevée | Faible | Maximal : tests par propriétés et table de cas (couverture ≥ 80 %) |
| Conservation, destruction, gel juridique | Élevé | Moyenne | Faible | Élevé : tests d'acceptation, double approbation |
| Protection des PII (chiffrement, masquage, index aveugles) | Élevé (Loi 25) | Moyenne | Faible | Élevé : jeux « canari » dans les journaux, erreurs et index |
| Sauvegarde et restauration | Élevé | Moyenne | Faible | Élevé : test de restauration trimestriel, rapport signé |
| Recherche, référentiels, tableaux de bord | Moyen | Faible | Faible | Modéré : tests fonctionnels |
| Interface (accessibilité, FR/EN) | Faible | Faible | Faible | Modéré : audit axe WCAG 2.1 AA |

## Catégorisation GAMP (proposée, à confirmer par M7)

BioVigil = application sur mesure (catégorie 5) ; composants d'infrastructure (PostgreSQL, Redis,
Gotenberg, Tika) = logiciels d'infrastructure ou configurés. Rigueur maximale sur le code M0.

## Cycle de validation

1. Spécifications : exigences `REQ-M0-NNN` (spec M0 §2), tracées par la matrice générée (M7-07).
2. Qualification d'installation (IQ) : `tools/iq` (versions, empreintes, migrations, configuration).
3. Qualification opérationnelle (OQ) : contrôles de `controles-oq.md`, exécutés en CI et au déploiement.
4. Qualification de performance (PQ) : sous la responsabilité de M7, avec des données synthétiques.
5. Rapport de validation : consigne les résultats ; approbation par l'AQ dans BioVigil (signature).

## Pièce requise avant la mise en service

Rapport de validation signé par l'AQ (`missing` dans `dossier.json` jusqu'à signature).
