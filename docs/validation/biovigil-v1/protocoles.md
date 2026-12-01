# Protocoles IQ / OQ / PQ de BioVigil v1 — BROUILLON (gabarit `TPL-M7-PROTO`)

> Brouillon non approuvé. Résultats réellement obtenus : `../integration/recette-integration.md`.

## Cas, pas et résultats attendus

| Cas | Étape | Pas | Résultat attendu | Exécution actuelle |
|---|---|---|---|---|
| IQ-01 à IQ-05 | IQ | `tools/iq` : version, commit, images, migrations, configuration | conformes | exécutables en local (01, 02, 04, 05 OK ; images : non applicables hors conteneurs) |
| IQ-06 à IQ-10 | IQ | région, chiffrement, TLS, sauvegarde, restauration, NTP | conformes | **non exécutables hors Azure Canada Est** : écarts attendus en local |
| OQ-M0 | OQ | `m0-oq-evidence/controles-oq.md` | résultats par REQ | suites automatisées (recette) |
| OQ-D1 | OQ | document créé, révisé, approuvé, PDF/A signé | WORM, signatures valides | démo D1 |
| OQ-D2 | OQ | cas grave E2B de bout en bout (bac à sable) | ACK AA, `markMet` | scénario d'acceptation |
| OQ-D3 à D5 | OQ | rappel de type I, vol de stupéfiant, RSA | échéances 24 h/72 h, `met` par le propriétaire | scénarios sur pile réelle |
| OQ-D6 à D8 | OQ | homologations et VAN, matrice et barrière, tableau M8 | conformes | suites d'acceptation |
| OQ-SMOKE | OQ | `tests/e2e-cross/smoke-all` : 10 comptes, écrans principaux | aucune erreur 4xx/5xx, page ou console | voir recette |
| PQ-* | PQ | scripts manuels par rôle (PV, AQ, AR, RQ, direction) | à rédiger avec les utilisateurs | **non commencée** |
