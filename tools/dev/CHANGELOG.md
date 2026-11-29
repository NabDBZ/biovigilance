# Changelog — @biovigil/tools-dev

## 0.1.0 (non publié) — INT-D1

- `pnpm dev:all` (`src/dev-all.ts`) : construction, base `biovigil_dev` (création, migrations, jeu
  synthétique, `syncRoleCatalog`), comptes synthétiques rattachés à l'émetteur OIDC de
  développement (un par rôle, MFA simulée, déclaration de signature acceptée pour la démo),
  données de référence documentaires, puis émetteur, API, travailleur et web. Clés locales
  générées dans `tools/dev/.data/secrets.json` (non versionné).
- Passage Playwright `e2e/documents-real-api.spec.ts` (`pnpm test:e2e`) : pile `dev:all` sur la
  base jetable `biovigil_e2e`, connexion, bibliothèque, fiche et éditeur sur l'API réelle.
