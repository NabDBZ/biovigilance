# Gabarit obligatoire d'une spécification de module (à suivre à la lettre)

Fichier : `modules/M<n>_<nom>.md`. En français. Sections dans cet ordre :

1. **Objectif et périmètre** — 5 lignes max ; ce qui est hors périmètre.
2. **Exigences réglementaires** — tableau : `REQ-M<n>-NNN` | exigence (en clair) | base (loi, règlement, article, ligne directrice, section) | délai ou fréquence | source (URL officielle consultée) | statut (`confirmé` / `à confirmer`). Chaque ligne vient d'une source officielle que tu as ouverte.
3. **Processus métier** — étapes numérotées, puis machine à états (tableau état → événement → état suivant → rôle autorisé → contrôle). Diagramme Mermaid `stateDiagram-v2` autorisé.
4. **Rôles et permissions** — matrice rôle × action (rôles de `01_architecture.md` §6).
5. **Modèle de données du module** — tables Prisma propres au module (nom, champs, types, contraintes, `PII`), références aux entités communes de `02_modele_donnees_commun.md` sans les redéfinir.
6. **Règles d'échéance** — codes de règles (`RULE_CODE` préfixé `M<n>_`, inscrit au registre `04_registres_transverses.md` §2), jour 0, délai et forme de calcul (`hours`, `calendar_days`, `business_days`, `months`, `offset_before`, `anchor`, `explicit` : M0 §6.1), rappels, escalade, preuve de respect.
7. **API** — endpoints REST (`/api/v1/m<n>/...`) : méthode, chemin, rôle, entrée, sortie, événements émis.
8. **Événements** — publiés et consommés (`préfixe.entité.verbe_passé`, préfixe propre au module), avec charge utile sans PII ; chaque nom figure au registre `04_registres_transverses.md` §3.
9. **Écrans** — liste des écrans, contenu, actions ; tableaux de bord et indicateurs.
10. **Documents, gabarits et exports** — gabarits fournis, champs fusionnés, formats de sortie (DOCX, PDF/A, XML), signatures requises.
11. **Intégrations externes** — sources/destinations (API publiques de Santé Canada, CESG, PubMed, etc.) : URL, fréquence, format, gestion d'erreur, mode dégradé manuel.
12. **Piste d'audit et validation** — ce qui est audité ; contrôles de validation (CSV) propres au module.
13. **Tests d'acceptation** — scénarios Gherkin, chacun référençant au moins un `REQ`.
14. **Lots de travail pour agents Claude Code** — tableau : ID (`M<n>-NN`) | titre | description courte | dépend de | fichiers possédés | estimation (jours-agent) | critères de fin. Les lots doivent pouvoir être réalisés en parallèle par plusieurs agents ; indiquer ceux qui sont parallélisables.
15. **Questions ouvertes** — ce qui doit être confirmé auprès de Santé Canada, du fournisseur ou de Biomed.
16. **Sources** — liste des pages officielles consultées (titre + URL + date de consultation).
