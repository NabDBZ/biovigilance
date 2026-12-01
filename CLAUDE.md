# CLAUDE.md — Règles pour tous les agents qui construisent BioVigil

BioVigil est la plateforme de pharmacovigilance et d'affaires réglementaires de Biomed (génériques, Québec).
Ce fichier s'applique à **tous** les agents Claude Code, quel que soit leur module. Lis-le en entier avant d'écrire du code.

## 1. Avant de coder
1. Lis `00_LISEZMOI.md`, `01_architecture.md`, `02_modele_donnees_commun.md`, `03_plan_agents.md` et `04_registres_transverses.md` (registres des règles d'échéance, des événements et des décisions de contrat : ils priment sur une spec de module en cas d'écart).
2. Lis la spécification de TON module dans `modules/` en entier, y compris « Exigences réglementaires ».
3. Prends UN lot de travail (ticket) dans la section « Lots de travail » de ton module. Respecte ses dépendances.
4. Ne modifie que les fichiers que ton lot possède (colonne « Fichiers possédés »). Pour toucher un autre périmètre, ouvre une « demande de contrat » (section 6).

## 2. Règles non négociables (exigences réglementaires et de validation)
- **Piste d'audit** : toute création, modification, suppression logique, signature, export ou soumission d'un enregistrement réglementé passe par `@biovigil/audit` (`audit.record(...)`). Jamais d'écriture directe sans audit. Jamais de suppression physique d'un enregistrement réglementé.
- **Horodatage** : stocker en UTC (`timestamptz`), afficher en heure de l'Est (America/Toronto). Les délais réglementaires se calculent à partir du « jour 0 » défini dans la spec du module (date de connaissance par Biomed ou par son mandataire), avec le moteur `@biovigil/deadlines` seulement : en **heures** (à la minute), en **jours civils** (fin de journée HE, le jour 0 ne compte pas), en **jours ouvrables** (comptés en jours civils tant que le flag de la règle n'est pas approuvé : valeur prudente), en **mois**, ou « **au moins N avant** » une date cible (`offset_before`). Aucun report pour les fins de semaine ou jours fériés sans flag approuvé. Chaque `RULE_CODE` porte le préfixe de son module (`CORE_`, `M1_` … `M7_`) et figure au registre `04_registres_transverses.md` §2.
- **Signatures électroniques** : uniquement via `@biovigil/esign` : défi + **jeton OIDC frais** (réauthentification Entra ID avec MFA ; aucun mot de passe dans BioVigil), signification de la signature, lien indissociable avec la version ou l'instantané signé. Un endpoint qui signe reçoit `esign: EsignProof` ; l'instantané est calculé côté serveur. Une seule signature `submitted` par `Submission`.
- **Données personnelles** (Loi 25 du Québec, LPRPDE) : les champs marqués `PII` dans le modèle sont chiffrés au repos, masqués par défaut à l'écran et exclus des journaux applicatifs. Aucune donnée de patient dans les messages d'erreur, les logs ou les tests (utiliser des données synthétiques).
- **Résidence des données** : région principale au Québec (Azure Canada Est) ; tout traitement, toute sauvegarde ou toute communication de PII hors Québec (Toronto, Rusan en Inde, passerelle de la FDA, fournisseurs) exige une EFVP et une entente écrite **avant** la production (Loi 25, art. 17 ; `01_architecture.md` §8). Le code passe par `TransferGuard` pour tout export de PII vers une organisation.
- **Langues** : interface en français (par défaut) et en anglais ; aucun texte en dur dans les composants (clés i18n). Les documents réglementaires sortent dans la langue choisie.
- **Pas de secret dans le code** : variables d'environnement via `@biovigil/config`.
- **Validation** : chaque exigence réglementaire porte un identifiant `REQ-<MODULE>-<NNN>`. Chaque test d'acceptation référence au moins un `REQ`. La matrice de traçabilité est générée à partir de ces références (module M7).

## 3. Conventions de code
- TypeScript strict partout. ESLint + Prettier (config partagée `packages/config-eslint`).
- Nommage : code, tables et API en anglais (`snake_case` en base, `camelCase` en TS) ; libellés d'interface en français via i18n.
- Identifiants : UUID v7 (`id`) + numéro lisible métier quand la spec le demande (ex. `BIO-ICSR-2028-000123`).
- API : REST JSON sous `/api/v1/<module>/...`, schémas Zod partagés dans `packages/contracts`, documentés en OpenAPI généré.
- Événements internes : publiés sur le bus (`@biovigil/events`) avec un nom `préfixe.entité.verbe_passé` (ex. `icsr.case.submitted`). Chaque préfixe appartient à un seul module (`core`, `icsr`, `safety`, `literature`, `supply`, `homologation`/`regwatch`, `submission`, `validation`/`quality`/`training`/`inspection`/`privacy`/`continuity`) ; un module ne publie que sous ses préfixes. Tout événement publié ou consommé figure au registre `04_registres_transverses.md` §3, avec son émetteur unique et ses consommateurs déclarés des deux côtés. Aucune PII dans les charges utiles. Les schémas vivent dans `packages/contracts/src/events`.
- Échanges entre modules : soumission = `POST /api/v1/m6/submissions` (jamais par événement) ; le module propriétaire d'une échéance la marque `met` lui-même ; lecture des données d'un autre module par son API publique (jamais par sa base).
- Base de données : Prisma (multifichier) ; fichiers du module préfixés `m<n>` ; références aux entités communes par colonne `…_id` + clé étrangère SQL (pas de relation Prisma vers `core.prisma`) ; une migration par lot, créée **après** rebasage sur `main` (protocole `03_plan_agents.md` §8) ; aucune migration ne modifie une table appartenant à un autre module.
- Tests : Vitest (unitaires), Playwright (bout en bout), tests d'acceptation en Gherkin dans `apps/*/tests/acceptance`. Couverture ≥ 80 % sur la logique de délais, de validation XML et de calcul réglementaire.

## 4. Définition de « terminé » (pour chaque lot)
- [ ] Code + migrations + tests verts en CI.
- [ ] Les `REQ` du lot sont couverts par au moins un test d'acceptation.
- [ ] Audit, i18n FR/EN, contrôle d'accès vérifiés.
- [ ] OpenAPI et schémas `packages/contracts` à jour.
- [ ] Entrée ajoutée à `CHANGELOG.md` du module et à la matrice de traçabilité.
- [ ] Aucune donnée réelle de patient dans le dépôt.

## 5. Travail en parallèle
- Une branche par lot : `feat/<module>-<NN>-<slug>` (ex. `feat/m1-03-entites-cliniques`). Protocole de revue, de fusion et de migrations : `03_plan_agents.md` §7-8.
- Les contrats partagés (`packages/contracts`, `packages/db/schema/core.prisma`) appartiennent à l'agent **M0 (Socle)**. Les autres modules les consomment. Un module rédige ses propres DTO, événements et règles dans son sous-dossier (`packages/contracts/src/<m>/`, `…/events/<m>…`, `…/deadlines/<m>.ts`) ; la fusion exige l'approbation de M0 (CODEOWNERS) et la CI des registres.
- Si deux lots doivent changer le même contrat : demande de contrat (section 6), jamais de modification concurrente.

## 6. Demande de contrat
Créer `docs/contract-requests/<date>-<module>-<sujet>.md` : besoin, champ/endpoint/événement proposé, modules impactés. L'agent M0 tranche et publie une nouvelle version de `packages/contracts` (versionnement sémantique).

## 7. En cas de doute réglementaire
Ne pas deviner. Ajouter la question dans la section « Questions ouvertes » du module **et** dans `annexes/QUESTIONS_OUVERTES.md`, et marquer le comportement par un indicateur de configuration (feature flag) avec la valeur la plus prudente (ex. délai le plus court).
