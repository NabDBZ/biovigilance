# Brief commun des sous-agents BioVigil

> Tenu par l'orchestrateur. Chaque sous-agent le lit en entier avant de commencer.

## Contexte
BioVigil : plateforme de pharmacovigilance et d'affaires réglementaires de Biomed (génériques, Québec). Monodépôt pnpm + Turborepo. L'orchestrateur revoit et fusionne ; tu travailles dans ton propre arbre de travail git.

## Avant de commencer
1. Vérifie que ta branche part du dernier `main` : `git log --oneline -1 main` et `git merge-base --is-ancestor main HEAD`. Sinon, sur ta nouvelle branche : `git reset --hard main`.
2. Lis `CLAUDE.md` en entier, puis les sections des specs citées dans ta mission (`docs/specs/**`). Le registre `docs/specs/04_registres_transverses.md` fait foi en cas d'écart.
3. Lis les décisions de contrat : `docs/contract-requests/DECISIONS_2026-11-28.md`.
4. Regarde le code existant dont tu dépends (contrats, simulacres, modèles de paquets). Paquet modèle : `packages/config` (ESM, NodeNext, scripts `build`, `typecheck`, `lint`, `test`, `test:coverage`).

## Ce qui existe sur `main`
- `packages/contracts` 0.1.0 (+ changesets) : socle (`common`, `errors`, `enums`, `authz`, `manifest`, `audit`, `esign`, `deadlines`, `documents`, `tasks`, `search`, `notifications`, `referentials`, `settings`, `storage`, `security`, `search-records`, `submissions`), `api/m0` (111 routes), `events/**` (core, submission, m4, m1), `registry/**` (généré depuis 04), sous-chemins `./m1`, `./m4`, `./m6`, `./openapi`.
- `tools/contracts` : `lint:registry`.
- `packages/db` : Prisma 6.19.3, `schema/core.prisma` (54 tables), migration `0001_core`, seed synthétique.
- `packages/deadlines` : `compute()` pur (M0-06), `Clock`/`FakeClock`.
- `packages/testing` : simulacres plateforme (M0-07 : core, audit, events, authz, storage, pii, settings, referentials).
- `packages/e2b` (M1-05 à 12), `packages/i18n`, `packages/ui`, `apps/web` (Next 15.5, coquille FR/EN).

## Environnement
- PostgreSQL 16 local : `postgresql://biovigil:biovigil@localhost:5432/biovigil` (superutilisateur). Crée tes propres bases jetables (`biovigil_<lot>_<x>`) pour les tests et supprime-les ensuite.
- Redis local : `redis://localhost:6379`.
- **Pas de Docker** : MinIO, Gotenberg et Tika ne tournent pas. LibreOffice (`soffice`) est installé : utilisable comme moteur PDF/A de dev derrière une interface. Tout adaptateur externe a une interface et une doublure de test.
- Chromium préinstallé ; `@playwright/test` 1.65.1 ; `executablePath` via `/opt/pw-browsers/chromium-*/chrome-linux64/chrome` (voir `apps/web/playwright.config.ts`) ; jamais `playwright install` ; `--trace off`.
- Versions épinglées : TypeScript 5.9.3, zod 3.25.76, vitest 3.2.7, Prisma 6.19.3, Next 15.5.x, NestJS 11, React 19.1.

## Règles de travail
- Ne modifie **que** les fichiers possédés par ton lot (colonne « Fichiers possédés » du §14 de la spec) et `pnpm-lock.yaml`. Fichier racine ou contrat socle : demande de contrat `docs/contract-requests/2026-11-28-<module>-<sujet>.md`, que l'orchestrateur tranche.
- Si tu ajoutes un sous-chemin d'export à `packages/contracts`, ne touche pas à `package.json` ni à `src/index.ts` : indique-le dans ton rapport.
- Un commit par lot, message `[M<n>-NN] Titre`, puis une ligne vide, puis :
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01JcbjdFPBTquMyoH1bcVRwz
  ```
  avec `git -c user.name="BioVigil agent <module>" -c user.email="noreply@anthropic.com" commit ...`. Ne pousse rien.
- **Commite dès qu'un lot est terminé**, avant de passer au suivant : une interruption ne doit pas perdre un lot fini.
- Aucune donnée réelle de patient ; aucune valeur réglementaire inventée (registre 04 ou question ouverte + valeur prudente).
- Tests d'acceptation : titre ou étiquette avec l'identifiant `REQ-M<n>-NNN` couvert.

## Définition de terminé (à la racine)
`pnpm install`, `pnpm format`, puis `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm format:check` et `pnpm --filter @biovigil/tools-contracts lint:registry` verts. Exporte `TEST_DATABASE_URL` et `DATABASE_URL` si tes tests utilisent la base. CHANGELOG du paquet à jour.

## Rapport final (court, en français)
Branche, commits, fichiers, REQ couverts, résultats exacts des commandes, exports ou fichiers racine à modifier, demandes de contrat, écarts avec la spec, questions ouvertes.
