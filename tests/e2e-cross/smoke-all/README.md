# Test de fumée de l'application complète (INT-FINAL)

Pile réelle `pnpm dev:all` (base jetable `biovigil_e2e_smoke`, ports 3712 à 3715), puis, pour
chacun des 10 comptes synthétiques : connexion par l'émetteur OIDC de développement (MFA simulée)
et ouverture de chaque écran principal de module visible dans sa navigation. Échec sur toute
réponse 4xx/5xx de l'API (hors sonde `GET /me`), toute erreur de page et toute erreur de console.

```bash
pnpm --filter @biovigil/tools-dev exec playwright test -c ../../tests/e2e-cross/smoke-all --trace off
```

- Ports : `SMOKE_WEB_PORT`, `SMOKE_API_PORT`, `SMOKE_ISSUER_PORT`, `SMOKE_SIM_PORT`. Une pile déjà
  à l'écoute sur ces ports est réutilisée.
- `SMOKE_KEEP_DB=1` garde la base à la fin.
- Chaque passage écrit une ligne `SMOKE <compte> écrans …` (écrans vérifiés) et une ligne par
  problème.
- Données 100 % synthétiques (jeu `seed/synthetic` et données de démonstration `SYNTHÉTIQUE`).
