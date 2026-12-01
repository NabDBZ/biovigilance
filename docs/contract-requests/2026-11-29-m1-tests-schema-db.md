# Demande de contrat — M1 : tests de schéma de `@biovigil/db` et migrations des modules

- **Demandeur** : M1 (lots M1-02 à M1-04, branche `feat/m1-02-domaine`)
- **Propriétaire** : M0 (`packages/db/test/schema.test.ts`)
- **Date** : 2026-11-29
- **Modules impactés** : tous les modules qui ajoutent un fichier `m<n>*.prisma` et une migration (M1, M2, M4, M6, M7…)

## Besoin

`packages/db/test/schema.test.ts` (M0-04) fige l'état v0 : un seul fichier `core.prisma`, une seule
migration `0001_core`, exactement 54 tables, aucune différence entre migrations et schéma. Dès qu'un
module ajoute son fichier Prisma et sa migration (03 §8), ces quatre assertions échouent, alors que la
convention (« aucune relation Prisma vers `core.prisma` : colonne `…_id` + clé étrangère SQL dans la
migration du module ») produit **par construction** des clés étrangères absentes du schéma Prisma, que
`prisma migrate diff` signale comme dérive.

## Proposition (appliquée provisoirement dans un commit séparé de la branche, à valider ou remplacer par M0)

1. Dossier `schema/` : `core.prisma` présent ; tout autre fichier suit `^m\d[\w-]*\.prisma$`.
2. Migrations : la première est `0001_core` ; les suivantes suivent `^\d{14}_m\d_\d{2}_[a-z0-9_]+$`
   (`<horodatage>_<module>_<lot>_<slug>`, 03 §8.2).
3. Comptage : les 54 tables de `core.prisma` (`@@map`) sont toutes présentes ; le total est ≥ 54.
4. Dérive : `prisma migrate diff --script` ne doit contenir que des
   `ALTER TABLE "…" DROP CONSTRAINT "…_xfk";`. **Convention proposée** : toute clé étrangère
   inter-modules déclarée seulement en SQL porte le suffixe `_xfk` (« cross-module foreign key ») ; les
   références internes à un module restent des relations Prisma (`_fkey`), donc contrôlées.
5. `prisma validate` sur un schéma multifichier affiche « The schemas at schema are valid » : l'assertion
   accepte `(is|are) valid`.

À ajouter à `03_plan_agents.md` §8.7 : suffixe `_xfk` des clés étrangères SQL vers `core`.
