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
  créer une base.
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

Le montage est complet : M0 à M7 sont montés dans l'API, sans avertissement « non monté » ni
« montage dégradé ». L'API agrégée de M1 est servie à M2 par la même API (`M2_M1_BASE_URL`,
jeton du compte `svc_m2_safety`) : la compilation des RSA est possible. M8 (statistiques) n'a
encore que ses contrats ; il n'est pas monté.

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
(`dropdb biovigil_dev`) et le dossier `tools/dev/.data/`.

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

## 6. Tests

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

## 7. Limites connues

- L'émetteur OIDC de développement remplace Entra ID. Entra ID réel n'est pas testé (P-05).
- La conformité PDF/A n'est contrôlée que de façon minimale (veraPDF n'est pas installé).
- La file des rendus PDF/A tourne dans le processus de l'API, pas dans le travailleur.
- Le canal courriel des notifications est désactivé (QO-52). Les notifications restent internes.
- Les routes `GET /templates` et `GET /merge-fields` ne sont pas encore dans l'API réelle. Les
  écrans « nouveau document » qui en dépendent restent limités.
