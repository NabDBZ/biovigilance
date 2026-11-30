# INT-03 — Démonstrations D3, D4 et D5

Scénario exécutable (pile réelle) : `apps/api/tests/acceptance/m4/d3-d5-pile-reelle.acceptance.test.ts`,
exécuté par `pnpm --filter @biovigil/api test` (`TEST_DATABASE_URL`, `REDIS_URL`). Il reste dans
`apps/api` tant que `tests/e2e-cross/*` n'est pas un paquet du monodépôt. Compte rendu :
`docs/demos/D3-D5/README.md`. Données 100 % synthétiques ; aucune transmission réelle.

- `d3.feature` : rappel de type I (FRM-0356 24 h, stratégie 72 h, lancement bloqué).
- `d4.feature` : vol de stupéfiant (police 24 h, ministre 72 h).
- `d5.feature` : RSA compilé depuis M1 et M3 (bloqué : API agrégée de M1).
