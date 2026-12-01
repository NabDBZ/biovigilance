# INT-01 — Harnais de bout en bout commun

- **Local (sans Docker)** : `node tests/e2e-cross/harness/start.mjs` démarre la pile de
  `pnpm dev:all` (base, migrations, jeu synthétique, émetteur OIDC de développement, API, travailleur,
  web) et le simulateur M6 sur `127.0.0.1:4080` (FDA ESG, HC, Canada Vigilance ; ACK renvoyés vers
  `http://127.0.0.1:4000/api/v1/m6/inbound/as2`). Options : `--sim-only`, `--skip-build`, `--no-web`.
  Identité AS2 de bac à sable (`BIOMED-SYNTH`) dans `.data/` (ignoré par git).
- **CI** : `docker compose -f docker/e2e/docker-compose.yml up --build` (non exécuté dans
  l'environnement des agents) ; `prepare.mjs` applique les migrations, le jeu synthétique et génère
  l'identité AS2.
- Variables de bac à sable transmises à l'API : `M6_SANDBOX_CVP_URL`, `M6_SANDBOX_AS2_CERT`,
  `M6_SANDBOX_AS2_KEY` (lues au montage de M6, à venir : voir
  `docs/contract-requests/2026-11-29-int-api-montage-m1-m6.md`).
- Aucune transmission réelle ; données 100 % synthétiques.
