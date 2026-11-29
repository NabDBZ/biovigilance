# INT-02 — Démo D2

Le scénario exécutable est `apps/api/tests/acceptance/m1/d2-bout-en-bout.acceptance.test.ts`
(exécuté par `pnpm --filter @biovigil/api test`). Il reste dans `apps/api` tant que
`tests/e2e-cross/*` n'est pas un paquet du monodépôt (`pnpm-workspace.yaml`, fichier racine) et tant
que M1 et M6 ne sont pas montés dans l'API réelle : voir
`docs/contract-requests/2026-11-29-int-api-montage-m1-m6.md`. Compte rendu : `docs/demos/D2/README.md`.
