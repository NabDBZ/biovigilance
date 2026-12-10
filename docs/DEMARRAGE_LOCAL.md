# Démarrage local de BioVigil (démo D1)

Ce guide lance toute la plateforme sur un poste de développement : base de données, données de
test, connexion, API, travailleur et application web. Les données sont **100 % synthétiques**.
Aucun compte réel, aucune donnée de patient.

## 1. Prérequis

| Outil | Version | Rôle |
|---|---|---|
| Node.js | 22 ou plus | API, travailleur, web, scripts |
| pnpm | 10.28 (`corepack enable`) | Monodépôt |
| PostgreSQL | 16 | Base `biovigil_dev`, créée au premier démarrage |
| Redis | 7 ou plus | Sessions, files du travailleur (BullMQ) |
| LibreOffice (`soffice`) | 7 ou plus | Rendu PDF/A des documents signés |
| Chromium | déjà installé dans `/opt/pw-browsers` | Test de bout en bout (Playwright) |

Valeurs attendues par défaut :

- PostgreSQL : `postgresql://biovigil:biovigil@localhost:5432`. Le rôle `biovigil` doit pouvoir
  créer une base et des rôles (les migrations créent le rôle applicatif `biovigil_app`) :
  `CREATE ROLE biovigil LOGIN PASSWORD 'biovigil' CREATEDB CREATEROLE;`.
- Redis : `redis://localhost:6379`.

Pas de Docker : MinIO, Gotenberg et Tika sont remplacés par le stockage local WORM simulé
(`tools/dev/.data/object-store`) et par LibreOffice.

## 2. Démarrer

```bash
pnpm install
pnpm dev:all
```

`pnpm dev:all` (script `tools/dev/src/dev-all.ts`) fait, dans l'ordre :

1. construit les paquets (`turbo run build`). Pour sauter cette étape : `pnpm dev:all --skip-build` ;
2. crée la base `biovigil_dev` si elle n'existe pas, applique les migrations et charge le jeu
   synthétique (`db:seed:synthetic`). L'opération peut être répétée sans risque ;
3. aligne le catalogue des rôles (`syncRoleCatalog`) ;
4. rattache les comptes de test à l'émetteur OIDC de développement et leur fait accepter la
   déclaration de signature électronique (pour la démo seulement) ;
5. ajoute les données de référence documentaires : classe de conservation `PV_RECORDS_25Y`, nœud
   de classement `PV-03-02` et plan de signatures des SOP (revue `qa`, approbation `pv_head`) ;
6. démarre l'émetteur OIDC de développement, l'API, le travailleur et le web.

Au premier démarrage, des clés locales sont générées dans `tools/dev/.data/secrets.json` (fichier
non versionné) : KEK des données personnelles, signature des URL de téléchargement, secret du
client OIDC, clé du journal des connexions. Ce sont des **clés de développement**. Elles
n'existent jamais en production.

Autres options :

- `pnpm dev:all --prepare-only` : prépare la base et affiche les comptes, sans lancer les services ;
- `pnpm dev:all --no-web` : sans l'application web.

### Avertissements au démarrage

Le montage est complet : M0 à M8 sont montés dans l'API, sans avertissement « non monté » ni
« montage dégradé ». L'API agrégée de M1 est servie à M2 par la même API (`M2_M1_BASE_URL`,
jeton du compte `svc_m2_safety`) : la compilation des RSA est possible. Le travailleur de M8 lit
les agrégats des modules sous le compte `svc_m8_stats` ; celui de M6 (repli, rapprochement,
veille REP du lundi) appelle l'API sous `svc_m6_submissions`.

### Données de démonstration (SYNTHÉTIQUE)

Au démarrage, `dev:all` charge le MedDRA **fictif** 29.1 (codes 19999xxx, `synthetic-not-meddra`),
l'active par la signature de `pv_head` (parcours réel de M1, audité ; développement seulement, et
jamais si une autre version est déjà active) puis crée,
par l'API réelle et une seule fois par module, des données marquées `SYNTHÉTIQUE` : deux SOP (une
en revue), deux cas M1, un signal M2, deux stratégies M3, une plainte et une pénurie M4, une
autorisation M5, le profil de l'entreprise M6 (organisation Biomed synthétique,
`M6_ORGANIZATION_ID`, sans numéro de compagnie REP : à saisir), un changement et une déviation M7.
`--no-demo` les désactive. Les soumissions (M6) et les statistiques (M8) se remplissent à partir
des parcours ci-dessous.

**Assistant de rédaction IA (IA-01).** L'étape « IA » crée aussi deux RSA fictifs `hc_asr` du produit
fictif « Velquorastat » (`BIO-ASR-2026-9001` en français, `-9002` en anglais), compilés, avec leur
document, et leurs sources IA (monographie PDF de 10 pages, trois résumés d'articles, deux avis),
lues dans `docs/validation/ia/donnees-essai-ia.json`. L'assistant reste **désactivé** (valeur par
défaut). Pour l'essayer localement, l'activer par le mécanisme prévu, deux demandes de changement
(`POST /api/v1/m0/config-changes` de type `flag`, proposées par `admin_system`, approuvées par
`qa`) :
`m2.ai.provider` = `"fake"` (FakeProvider : aucun appel à un modèle), `m2.ai.tokens.max_per_report`
= `1000000`, `m2.ai.tokens.max_per_month` = `10000000`, puis `m2.ai.asr_drafting.enabled` = `true`.
`GUIDE_ONLY=ia node tools/dev/demo/guide-captures.cjs` fait ces demandes puis parcourt le chapitre
du guide (§6.5) ; il suppose une base de démonstration neuve. Le travailleur exécute la file de
l'assistant toutes les 30 s.

### Enrichir la démo

`pnpm demo:enrich`, dans un second terminal, **pendant** que `pnpm dev:all` tourne (`API_URL`,
défaut `http://localhost:4000` ; `WEB_URL`, défaut `http://localhost:3000`). Sans navigateur : la
commande se connecte par le parcours OIDC de l'émetteur de développement (comptes de test) et
signe par sa réauthentification (MFA simulée). Tout passe par l'API réelle ; rien n'est écrit en
SQL, rien n'est transmis ailleurs qu'au simulateur M6. Elle :

- active l'assistant IA **localement** avec FakeProvider (les quatre demandes de changement
  ci-dessus, `admin_system` puis `qa`) ; une valeur déjà appliquée est sautée ; les valeurs par
  défaut du dépôt ne changent pas ;
- crée des données `SYNTHÉTIQUE — DEMO-ENRICH <clé>` : 4 SOP (brouillon, en revue, revue signée,
  signée) ; 20 cas M1 à tous les stades, dont 4 soumis en E2B au simulateur (accusés, 2 clos) ;
  6 signaux M2 (détectés, validés, non validé, un évalué sur un rapport `TPL-M2-SIG-ASSESS`
  puis décidé), un calendrier RSA approuvé (RSA planifiés, un verrouillé puis compilé) et une
  demande de Santé Canada ; 4 stratégies M3 (brouillon, en approbation,
  actives, dont une avec exécution Embase importée, triée et un résultat) ; 2 lots fictifs, 7
  plaintes M4 (reçues à rappel de classe II décidé, dont le rapport initial de 24 h est soumis à
  M6 en mode paquet, sans envoi), 3 pénuries (anticipée, réelle à publier, publiée sur le site des
  pénuries avec capture en pièce jointe puis résolue) et 2 incidents RSD (vol avec police avisée,
  perte) ; 4 autorisations M5 et une molécule surveillée ; 4 changements M7
  (brouillon à approuvé et signé par l'AQ), 4 déviations (dont une à `capa_required`, conclusion
  signée) et une CAPA issue de cette déviation (plan approuvé et signé) ;
- complète le profil M6 avec le numéro de compagnie REP **fictif** `SYNTH-99999` (préfixe
  `SYNTH-` : ce n'est pas un identifiant de Santé Canada ; à remplacer par le vrai numéro hors
  démonstration) et deux contacts `@example.test`.

Idempotente : chaque élément est reconnu par son repère (ou, pour les textes masqués, par
l'empreinte de son horodatage : secondes 41, millisecondes = rang) ; un second passage ne crée
rien. Un élément en échec est signalé (`!`) sans arrêter les autres ; relancer le retente.
`DEMO_ENRICH_ONLY=IA,M6` limite aux modules nommés. Aucune limite connue à ce jour.

Seules les intégrations externes sont désactivées, volontairement (aucun appel réseau sortant,
aucune transmission réelle). `dev:all` les affiche en information :

| Intégration | Module | Comportement en développement |
|---|---|---|
| PubMed | M3 | Désactivé (`M3_PUBMED_ENABLED`) : import manuel (assistant en 4 étapes) |
| Embase | M3 | Exécution manuelle |
| Connecteurs des sources | M5 | Sources désactivées : téléversement manuel (mode dégradé prévu) |
| Canaux réels (ESG de la FDA, Santé Canada) | M6 | Bac à sable vers le simulateur local |
| Microsoft Graph (boîte PV) | M1 | Désactivé (P-05) |
| Courriel des notifications | M0, M6 | Désactivé (QO-52) : notifications internes seulement |
| XSD ICH officielle | M1 | XSD de test du bac à sable, sauf si `HC_ICH_XSD_ENTRY` est fourni |

`Ctrl+C` arrête tous les processus. Pour repartir de zéro, supprimer la base `biovigil_dev`
(`dropdb biovigil_dev`) et le dossier `tools/dev/.data/` de l'extraction principale.

**Arbres de travail git.** La base `biovigil_dev` est commune à toutes les extractions du dépôt.
Le dossier `tools/dev/.data/` (KEK des PII, stockage objet local qui contient les ancrages WORM de
la piste d'audit) est donc toujours celui de l'extraction principale, même lancé depuis un arbre
de travail (`DEV_DATA_DIR` l'emporte). Avant ce correctif, chaque arbre avait son propre dossier :
la vérification de la chaîne d'audit lancée depuis un autre arbre que celui qui avait écrit
l'ancrage ne trouvait pas le document WORM et signalait, à juste titre (fermeture prudente),
« chaîne rompue au numéro 1 », alors que les hachages étaient intègres. Si la vérification échoue
encore pour cette raison (ancrage écrit depuis un arbre supprimé), repartir de zéro :
`dropdb -h localhost -U biovigil biovigil_dev && rm -rf <extraction principale>/tools/dev/.data`,
puis `pnpm dev:all`. Ne jamais modifier les lignes de `audit_events` ni de `audit_anchors`.

Toute variable déjà présente dans l'environnement l'emporte. Exemple :
`DATABASE_URL=postgresql://…/autre_base pnpm dev:all`. La liste commentée des variables est dans
`.env.example`.

## 3. Adresses

| Service | URL |
|---|---|
| Application web (bibliothèque documentaire) | http://localhost:3000/fr/documents |
| Connexion (redirige vers l'émetteur de développement) | http://localhost:4000/api/v1/m0/auth/login |
| API : santé | http://localhost:4000/api/v1/health |
| API : OpenAPI (développement seulement) | http://localhost:4000/api/v1/openapi.json |
| Émetteur OIDC de développement | http://127.0.0.1:4100 |

Le web appelle l'API réelle (`NEXT_PUBLIC_API_BASE_URL=http://localhost:4000`). L'API accepte les
requêtes CORS avec témoins de `WEB_BASE_URL` (`http://localhost:3000`). Utilisez `localhost` et
non `127.0.0.1` dans le navigateur, sinon le témoin de session n'est pas partagé.

## 4. Comptes de test

Ouvrez http://localhost:4000/api/v1/m0/auth/login. L'émetteur de développement affiche la liste
des comptes synthétiques. Cliquez sur l'un d'eux. La MFA est simulée (`amr: ["pwd", "mfa"]`) et
aucun mot de passe n'est demandé. Vous revenez ensuite sur l'application web avec une session.

Il y a un compte par rôle. Chaque compte a aussi le rôle de base `employee`.

| Compte (`login_hint`) | Rôle | Pour la démo D1 |
|---|---|---|
| `pv_specialist` | Spécialiste PV | Rédiger une SOP et la soumettre en revue |
| `qa` | Assurance qualité | Signer la revue (« reviewed ») |
| `pv_head` | Responsable PV | Signer l'approbation (« approved ») |
| `regulatory_affairs` | Affaires réglementaires | Référentiels (produits, DIN) |
| `qp_rsd` | Personne qualifiée / RSD | Référentiels, désignations |
| `medical_reviewer` | Évaluateur médical | Lecture |
| `privacy_officer` | Responsable des renseignements personnels | Autorisations de transfert |
| `read_only_auditor` | Inspecteur (accès limité dans le temps) | Lecture et piste d'audit |
| `executive_reader` | Lecture de direction | Lecture |
| `admin_system` | Administrateur système | Administration (ne signe pas) |

Les adresses de courriel sont fictives (`<rôle>@example.test`).

## 5. Parcours de démonstration D1

1. Connectez-vous avec **`pv_specialist`**, puis ouvrez http://localhost:3000/fr/documents.
2. Créez une SOP (classement `PV-03-02`), rédigez-la dans l'éditeur et soumettez-la en revue.
   L'échéance `CORE_SIGNATURE_STEP` (3 jours civils) est créée pour chaque étape.
3. Déconnectez-vous, puis reconnectez-vous avec **`qa`**. Ouvrez la fiche et signez « reviewed ».
   L'écran demande une réauthentification : choisissez de nouveau `qa` chez l'émetteur. La page
   de retour est `/fr/documents/sign/callback`.
4. Reconnectez-vous avec **`pv_head`** et signez « approved ». La version passe à « approved ».
   Le rendu PDF/A (LibreOffice) la fait ensuite passer à « signed ». La version est verrouillée
   et son PDF/A est stocké en WORM.
5. Le travailleur traite les rappels et escalades d'échéances et les notifications. Il ancre aussi
   la piste d'audit chaque heure et la vérifie chaque jour à 02:00 (heure de l'Est).

## 6. Parcours de test par module

Connexion : http://localhost:3000/fr, puis « Se connecter » et le compte indiqué chez l'émetteur.
Pour changer de compte : menu utilisateur, « Se déconnecter ». Une signature demande une
réauthentification : choisissez de nouveau le même compte.

| Module | Compte | Écran | Quoi cliquer | Résultat attendu |
|---|---|---|---|---|
| M0 Accueil | `qa` | `/fr` | Widgets « À faire aujourd'hui », « À signer », indicateurs AQ | La SOP `SYNTHÉTIQUE` en revue apparaît à signer |
| M0 Documents | `qa` | `/fr/documents` | Ouvrir la SOP « réception des cas », « Signer » (reviewed) | Étape `reviewed` signée ; `pv_head` approuve ensuite (parcours D1, §5) |
| M0 Tâches, échéances | `qa` | `/fr/tasks`, `/fr/deadlines` | Filtrer par module | Tâche et échéance `CORE_SIGNATURE_STEP` de la SOP |
| M0 Recherche | `pv_specialist` | `/fr/search` | Chercher « SYNTHÉTIQUE » | Les deux SOP ; aucun document inaccessible |
| M0 Référentiels | `regulatory_affairs` | `/fr/referentials` | Produits, puis une fiche | 10 produits fictifs (DIN 9900000x), historique |
| M0 Audit | `read_only_auditor` | `/fr/audit` | Filtrer par entité | Événements des données de démonstration |
| M0 Inspection | `qa` | `/fr/inspection` | « Nouvelle session » | Session pour un inspecteur `read_only_auditor` |
| M0 Administration | `admin_system` | `/fr/admin/users`, `/fr/admin/system` | Liste des comptes, inventaire | Comptes synthétiques et de service ; versions |
| M1 Cas | `pv_specialist` | `/fr/pv/cases` | Ouvrir un cas `SYNTHÉTIQUE`, compléter, « Triage » | Échéances M1 à la minute ; PII masquées |
| M1 Réception | `pv_specialist` | `/fr/pv/intake` | Nouveau formulaire, validité | Jour 0 et cas créé |
| M2 Tableau de bord | `pv_specialist` | `/fr/m2` | Signal `SYNTHÉTIQUE`, puis validation (PSQ `pv_head`) | Signal validé et signé |
| M2 RSA | `pv_specialist` puis `medical_reviewer`, `pv_head` | `/fr/m2`, puis un rapport | Compiler, document, conclusion, signer | RSA `final` après le PDF/A (démo D5) |
| M3 Veille | `pv_specialist` | `/fr/m3`, `/fr/m3/strategies` | Ouvrir une stratégie brouillon, la soumettre | Stratégie en approbation (PSQ) |
| M4 Approvisionnement | `qa` | `/fr/m4` | Plainte et pénurie `SYNTHÉTIQUE` ; « Nouvelle ERS » | Échéances M4 ; ERS signée → rappel (démo D3) |
| M4 RSD | `qp_rsd` | `/fr/m4/rsd` | « Nouvel incident » | Échéances police 24 h et ministre 72 h (démo D4) |
| M5 Homologation | `regulatory_affairs` | `/fr/registration` | Autorisation `SYNTHÉTIQUE`, transitions | Jalons et échéances M5 |
| M6 Soumissions | `regulatory_affairs` | `/fr/submissions` | Ouvrir une soumission issue de M4, assembler, signer, transmettre | Paquet signé ; envoi manuel consigné ; échéance `met` |
| M7 Qualité | `qa` | `/fr/quality` | Changement et déviation `SYNTHÉTIQUE` | Échéance d'enquête de 30 jours |
| M8 Statistiques | `executive_reader` | `/fr/stats` | Tableau de bord | Indicateurs agrégés (sans PII) |

## 7. Tests

```bash
export TEST_DATABASE_URL=postgresql://biovigil:biovigil@localhost:5432/biovigil
export DATABASE_URL=$TEST_DATABASE_URL REDIS_URL=redis://localhost:6379

# Test de fumée : API réelle assemblée comme main.ts, sur une base jetable, appelée en HTTP.
pnpm --filter @biovigil/api exec vitest run test/smoke.test.ts

# De bout en bout : pile dev:all sur la base jetable biovigil_e2e, puis /fr/documents dans
# Chromium (la base est supprimée à la fin).
pnpm --filter @biovigil/tools-dev test:e2e
```

Si `pnpm dev:all` tourne déjà, le passage Playwright utilise la pile en cours (et sa base).

Test de fumée de l'application complète (10 comptes, écran principal de chaque module visible,
aucune réponse 4xx/5xx ni erreur de console ; base jetable `biovigil_e2e_smoke`, ports 3712 à
3715) :

```bash
pnpm --filter @biovigil/tools-dev exec playwright test -c ../../tests/e2e-cross/smoke-all --trace off
```

## 8. Limites connues

- L'émetteur OIDC de développement remplace Entra ID. Entra ID réel n'est pas testé (P-05).
- La conformité PDF/A n'est contrôlée que de façon minimale (veraPDF n'est pas installé).
- La file des rendus PDF/A tourne dans le processus de l'API, pas dans le travailleur.
- Le canal courriel des notifications est désactivé (QO-52). Les notifications restent internes.
- Le MedDRA chargé est fictif (`synthetic-not-meddra`) ; aucun fichier MSSO.
- Plusieurs piles sur la même machine partagent Redis : les files nommées sans préfixe (rendus,
  notifications, M4, M7) peuvent être consommées par une autre pile. Utilisez une seule pile à la
  fois, ou des noms de file propres (`EVENTS_QUEUE_NAME`, `M7_JOBS_QUEUE_NAME`).
