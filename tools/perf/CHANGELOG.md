# Changelog — @biovigil/tools-perf

## 0.1.0 — M0-44 Performance de la recherche (2026-11-29)

- `search/dataset.ts` : jeu synthétique de 10 ans (`generate_series`, FR 70 %, EN 30 %, 10 DIN
  fictifs, plusieurs modules, états, confidentialités et permissions ; aucune donnée réelle).
- `search/load-test.ts` : requêtes représentatives, p50, p95, max ; seuil p95 < 2 s
  (`01_architecture.md` §7, REQ-M0-043).
- `perf:search` (CLI, base jetable seulement, 200 000 entrées par défaut) ; test Vitest sur
  base jetable (`PERF_SEARCH_ROWS`, défaut 100 000). Mesure locale (4 cœurs, 100 000 entrées) :
  p50 236 ms, p95 400 ms.
