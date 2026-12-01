# Demande de contrat — validation des manifestes exportée par les contrats

- **Date** : 2026-11-28
- **Demandeur** : M0 (lot M0-09)
- **Contrat visé** : `@biovigil/contracts` (mineure, ajout seulement) et `tools/contracts`

## Besoin

L'API valide chaque manifeste au démarrage (refus de démarrer s'il n'est pas conforme). Les
contrôles du lint des registres (`tools/contracts/src/lint.ts` : `lintManifest`,
`lintManifests`) ne sont pas importables à l'exécution (outil de CI hors des dépendances de
l'API). La coquille en recopie donc l'essentiel dans
`apps/api/src/m0-core/manifest-loader/validate-manifest.ts`, avec un risque de divergence.

## Proposition

Déplacer les fonctions pures de contrôle (`lintManifest`, `lintManifests`, sans accès au système
de fichiers) dans `packages/contracts/src/registry/lint-manifest.ts`, réexportées par l'index ;
`tools/contracts` et `apps/api` les importent toutes deux.

## Modules impactés

M0 (API, outil de lint). Aucun changement pour les modules M1 à M7.
