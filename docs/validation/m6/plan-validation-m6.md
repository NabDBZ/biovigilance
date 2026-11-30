# Plan de validation de M6 (soumissions) — extrait du PV-BIOVIGIL

> Gabarit : `docs/validation/templates/TPL-M7-VP.fr.json` (signatures : rédigé, revu, approuvé).
> Statut : **projet du lot M6-29**, à reprendre dans le dossier de M7-08 puis à faire approuver par QA.

## Version et périmètre

- Version visée : branche `feat/m6-fin` (lots M6-01 à M6-29), contrats `@biovigil/contracts` 0.3.x.
- Périmètre : profil et contacts, dossiers, démarches externes, assembleur et validation de paquet,
  signature `submitted`, file d'envoi, canaux CESG (AS2, USP, API), Canada Vigilance (AS2), canaux hors
  CESG (courriel, portail, télécopieur, poste), accusés et rapprochement, pannes et repli, règles
  d'échéance techniques, veille des versions REP, tableau de suivi et tableau de bord, écrans FR/EN.
- Hors périmètre de cette version : toute transmission réelle. Le mode `direct` reste bloqué tant que
  la barrière du §11.1 de la spec n'est pas levée (démarches externes, certificat, qualification OQ/PQ
  par M7, double approbation RA + QA, drapeau `m6.direct_mode.enabled`).

## Systèmes

| Système | Rôle | Qualification |
|---|---|---|
| API M6 (`apps/api/src/m6-submissions`) | Machines à états, règles, audit | OQ automatisé (Vitest) |
| Passerelle (`packages/gateway`) | Codec AS2, accusés, validation, courriel, portail, télécopieur | OQ automatisé (Vitest) |
| Travailleur (`apps/worker/src/m6`) | File d'envoi, repli, rapprochement, veille REP | OQ automatisé (Vitest) |
| Écrans (`apps/web/.../(submissions)`) | Saisie, suivi, signature | Playwright + axe-core (FR/EN) |
| Simulateur AS2 FDA/CVP | Scénarios d'erreur (absence d'ACK, rejet, hors séquence) | Doublure de test |
| Connecteurs externes (FDA ESG, CVP, courriel, télécopieur) | Transmission réelle | **Non qualifiés** : OQ manuel en environnement d'essai à planifier |

## Environnements

- Développement et CI : base PostgreSQL jetable, Redis local, doublures de transport (aucun accès
  réseau externe). Aucun secret, aucune adresse réelle.
- Essai de qualification (à venir, par M7) : compte d'essai FDA ESG et profil CVP d'essai, boîte
  partagée de test, numéro de télécopieur de test, après EFVP et ententes écrites (Loi 25, art. 17).
- Production : mode `package` seulement jusqu'à la levée de la barrière.

## Rôles et responsabilités

| Rôle | Responsabilité |
|---|---|
| `regulatory_affairs` | Rédige les scripts manuels, exécute l'OQ des connecteurs, consigne les preuves |
| `pv_head`, `qp_rsd` | Revue des cas CVP, BSC et rappels ; signature des paquets du BSC (`qp_rsd`) |
| `qa` | Revue et approbation du dossier ; co-approbation du mode direct ; revue du rapprochement |
| `admin_system` | Configuration des canaux, certificats, destinataires (vides par défaut) |
| M7 | Qualification des connecteurs (`validation.connector.qualified`), VSR |

## Stratégie de test et critères d'acceptation

- Chaque exigence `REQ-M6-NNN` « confirmé » est couverte par au moins un test étiqueté ; la matrice
  est générée (`matrice-m6.md`). Critère : 100 % des REQ confirmés couverts (atteint : 32 / 32).
- Tests unitaires et d'intégration sous `apps/api/test/m6`, `packages/gateway/test`,
  `apps/worker/test/m6-*.test.ts` ; acceptation Gherkin sous `apps/api/tests/acceptance/m6`.
- Tests d'interface : `apps/web/tests/e2e/m6-*.spec.ts`, axe-core sans violation WCAG 2.1 A/AA en FR et EN.
- Critères : aucune transmission réelle ; aucune PII dans les messages, journaux ni courriels préparés ;
  tout changement d'état audité ; un paquet signé est immuable ; aucun renvoi après le MDN.
- Scripts OQ des connecteurs : `protocoles-oq-m6.md`. Données d'essai : `donnees-essai-m6.md`.
- Risques : `analyse-risques-m6.md`. Écarts et risques résiduels : `ecarts-m6.md`.
