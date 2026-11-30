# Démonstration D8 — premier tableau de bord M8 (statistiques)

> Jalon `03_plan_agents.md` §11, D8 : premier tableau de bord M8 sur données synthétiques
> (M8-03, M8-04, M8-07, M8-11, M8-12) ; ici avec E1 à E5, instantanés signés et rapport mensuel.
> Captures FR régénérables : `CAPTURE_SCREENSHOTS=1 pnpm --filter @biovigil/web test:e2e m8-screenshots`.
> L'API de M8 est simulée par les réponses **des services réels** (moteur `compute()`, petits
> nombres, instantanés signés par esign) sur le jeu fixe `fixture-kpi@1` (2027-01-01 → 2027-02-28),
> générées par `apps/api/src/m8-stats/test-support/generate-web-fixtures.ts`
> (`apps/web/tests/fixtures/m8/`). Données 100 % synthétiques ; aucune PII.

| Capture | Écran | Ce qu'elle montre |
|---|---|---|
| `e1-produits.png` | E1 Produits, teneurs et DIN | cas d'EI, signaux, plaintes, rappels, pénuries, homologations, marché ; infobulle « Définition » ouverte ; graphiques à motifs avec tableau équivalent |
| `e2-protocoles.png` | E2 Protocoles | PNF, formation, veille, PGR, validation ; études post-commercialisation « non disponible » (QO-M8-02) |
| `e3-conformite.png` | E3 Conformité | respect des délais par règle (règles internes à part), délai médian, retards, accusés, signatures, GUI-0063 |
| `e4-instantanes.png` | E4 Instantanés et rapports | liste, états, empreinte SHA-256, signature, définitions utilisées, valeurs figées, export ; rapports mensuels |
| `e5-definitions.png` | E5 Définitions | catalogue versionné, état d'approbation, valeurs attendues du jeu fixe |
| `e1-direction-petits-nombres.png` | E1 en `executive_reader` | cellules sous le seuil masquées « < 5 », aucun passage au détail |

Reproduction : `pnpm --filter @biovigil/api test` (acceptation `tests/acceptance/m8`),
`pnpm --filter @biovigil/web test:e2e m8-stats` (FR et EN, axe-core sans violation).

Limites : l'écran ne signe pas (signature par l'API `esign`) ; « Voir le détail » renvoie au chemin
de l'écran du module source tel que défini au catalogue. Les captures précèdent un léger
ajustement des marges des courbes (étiquettes de bord).
