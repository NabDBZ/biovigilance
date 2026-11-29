# M2 — Sources de veille des autorités étrangères (lot M2-15)

> Référence : `modules/M2_rapports_signaux.md` §3.5, §6 (`M2_FOREIGN_WATCH_CYCLE`), §11 ; REQ-M2-022.
> État au 2026-11-29. **Aucune URL n'est confirmée** : la vérification des sources officielles reste à faire (QO 11 de la spec M2).

## Liste des autorités

La liste officielle de Santé Canada (S14, version du 2026-10-01) compte **22 autorités**, communes aux parties A, B et C. Les specs n'en nomment que **13** (§11 et amorçage M2-01). Ce sont les seules amorcées par `packages/db/seed/m2`. Les **9 autres ne figurent dans aucune spec** : elles ne sont pas inventées et doivent être saisies à partir de la liste officielle, par le paramétrage (`PUT /api/v1/m2/foreign-authorities/:code`, pv_head).

| Code | Autorité | Usage | Méthode amorcée | URL |
|---|---|---|---|---|
| FDA | U.S. Food and Drug Administration | humain | revue manuelle | à confirmer (communications de sécurité, openFDA) |
| EMA | European Medicines Agency | humain | revue manuelle | à confirmer (PRAC, DHPC) |
| MHRA | Medicines and Healthcare products Regulatory Agency | humain | revue manuelle | à confirmer (Drug Safety Update) |
| TGA | Therapeutic Goods Administration | humain | revue manuelle | à confirmer (alertes) |
| SWISSMEDIC | Swissmedic | humain | revue manuelle | à confirmer (HPC) |
| ANSM | Agence nationale de sécurité du médicament | humain | revue manuelle | à confirmer |
| BFARM | Bundesinstitut für Arzneimittel und Medizinprodukte | humain | revue manuelle | à confirmer |
| PMDA | Pharmaceuticals and Medical Devices Agency | humain | revue manuelle | à confirmer |
| APVMA | Australian Pesticides and Veterinary Medicines Authority | vétérinaire | revue manuelle | à confirmer |
| ACVM | Agricultural Compounds and Veterinary Medicines | vétérinaire | revue manuelle | à confirmer |
| ANMV | Agence nationale du médicament vétérinaire | vétérinaire | revue manuelle | à confirmer |
| BVL | Bundesamt für Verbraucherschutz und Lebensmittelsicherheit | vétérinaire | revue manuelle | à confirmer |
| VMD | Veterinary Medicines Directorate | vétérinaire | revue manuelle | à confirmer |

Les autorités vétérinaires sont amorcées **actives** (valeur prudente, QO 6). Leur désactivation exige une justification et le pv_head.

## Connecteurs livrés

| Méthode | Connecteur | Format | Statut |
|---|---|---|---|
| `rss` | `HttpFeedConnector('rss')` | RSS 2.0, Atom 1.0 | livré, testé contre un serveur HTTP local (flux synthétique) |
| `api` | `HttpFeedConnector('api')` | JSON Feed 1.1 | livré, testé (analyse) ; une API propre à une autorité (ex. openFDA) demande un adaptateur dédié |
| `email_alert` | aucun | — | revue manuelle avec preuve |
| `manual_web_review` | aucun | — | revue manuelle avec preuve (méthode par défaut) |

Un connecteur ne s'exécute que si l'autorité a une méthode `rss` ou `api` **et** au moins une URL paramétrée. Aucune autorité n'en a à l'amorçage : toutes sont en revue manuelle tant que les URL ne sont pas confirmées.

## Règles de fonctionnement

- Cycle `checkEveryHours` : 24 h par défaut, 72 h au plus (validation). L'échéance `M2_FOREIGN_WATCH_CYCLE` vaut 24 h ; un cycle plus court la plafonne ; un cycle plus long garde 24 h (valeur prudente, variante non représentable par la règle).
- Échec d'un connecteur : 3 tentatives à délai croissant (5 s, puis 30 s), puis exécution `failed` et tâche `m2.foreign_watch.manual_review`. Le cycle n'est fait qu'après une exécution réussie ou une revue manuelle avec preuve (`evidenceAttachmentId`).
- Chaque exécution, même sans résultat, crée un `M2ForeignWatchRun` (ajout seulement) et un `SearchRecord` (source `foreign_authority`).
- Filtre : noms FR et EN des substances communes (mot entier, sans casse ni accents). Les éléments retenus vont dans la boîte de tri (`m2_foreign_watch_item`).

## À faire

1. Obtenir la liste officielle S14 et saisir les 9 autorités manquantes.
2. Vérifier, pour chaque autorité, les sources lisibles par machine (RSS, API) et leurs conditions d'utilisation, puis paramétrer `method` et `sourceUrls`.
3. Valider avec Biomed la surveillance des autorités vétérinaires (QO 6).
