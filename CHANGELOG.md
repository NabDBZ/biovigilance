# Changelog — BioVigil (racine)

## M0-01 — Monodépôt et CI (2026-11-28)

- pnpm + Turborepo, TypeScript 5.9 strict, ESLint 9 partagé (`@biovigil/config-eslint`), Prettier, Vitest.
- `@biovigil/config` : chargement typé de l'environnement, sans révéler de valeur ; bouchon OIDC interdit en production.
- CI GitHub Actions (formatage, lint, types, tests + couverture, lint des registres, matrice REQ).
- Docker Compose de dev : PostgreSQL 16, Redis, MinIO, Gotenberg, Tika.
