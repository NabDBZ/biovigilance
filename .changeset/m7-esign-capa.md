---
'@biovigil/contracts': minor
'@biovigil/tools-dev': patch
---

M7 : défis de signature `approved` des changements, déviations et CAPA (`POST
/m7/{changes,deviations,capas}/{id}/sign-challenge`, schémas `m7DeviationSignChallengeBodySchema`
et `m7CapaSignChallengeBodySchema`, `M7_DEVIATION_SIGN_DECISIONS`) ; demande
`docs/contract-requests/2026-12-10-m7-esign.md`. `pnpm demo:enrich` crée un changement M7 approuvé
et signé, une déviation à `capa_required` et une CAPA dont le plan est approuvé.
