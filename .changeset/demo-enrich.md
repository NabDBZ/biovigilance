---
'@biovigil/tools-dev': minor
---

Ajout de `pnpm demo:enrich` : enrichit, contre une pile `pnpm dev:all` en marche et par l'API
réelle, la démonstration locale avec des données `SYNTHÉTIQUE — DEMO-ENRICH` (M0 à M7, dont des
soumissions E2B vers le simulateur M6), active l'assistant IA localement avec FakeProvider (demandes
de changement de flags) et complète le profil M6 avec le numéro de compagnie REP fictif
`SYNTH-99999`. Idempotente. Client HTTP sans navigateur (`http-session.ts`) : connexion OIDC de
développement avec pot à témoins et preuve de signature par réauthentification.
