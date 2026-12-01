# Changelog — @biovigil/search

Versionnement sémantique ; propriété de M0.

## Non publié — Correctifs du guide (2026-12-01)

- Recherche par préfixe : sans syntaxe avancée, chaque mot est aussi cherché comme préfixe (`to_tsquery('mot:*')`, mots d'au moins deux caractères) ; « SYNTH » trouve « SYNTHÉTIQUE », sans égard à la casse ni aux accents (`unaccent`). Les guillemets, `OR` et l'exclusion gardent la correspondance par mots entiers.

## 0.1.0 — M0-40, M0-41, M0-44 Recherche (2026-11-29)

- `PrismaSearchService` (contrat `SearchService`, M0 §7.1.9) sur `search_entries` :
  configurations `biovigil_fr` (`french` + `unaccent`) et `biovigil_en`, syntaxe
  `websearch_to_tsquery` (guillemets, `OR`, `-exclusion`), langue `fr`, `en` ou `auto` (les deux),
  filtres (modules, types, états, produits, DIN, période), tri (pertinence, date), pagination par
  curseur opaque, total et facettes (`module`, `docType`, `status`, `language`, `GROUPING SETS`).
- **ACL en SQL** (`acl.ts`) : par groupe d'accès (permission exigée, confidentialité, signée),
  `core.search.use` et la permission de l'entrée ; `restricted_pii` exige en plus
  `core.pii.unmask` (motif `search_restricted_entry`, valeur prudente) ; accès aux métadonnées
  seulement (`view: 'metadata'`, ex. `admin_system`) : titre sans extrait. Une entrée refusée
  n'apparaît ni dans les résultats, ni dans le total, ni dans les facettes.
- Extraits `ts_headline` sûrs : sentinelles, HTML échappé, termes en `<b>…</b>` seulement.
- Recherches sauvegardées : les siennes et les partagées ; suppression par l'auteur seul.
- Indexeurs : `indexableText` (retire les `piiPaths`, REQ-M0-060), `entitySearchInput`,
  `importItemSearchInput` (aucun texte avant confirmation si des PII sont suspectées),
  `Reindexer` (lots, idempotent).
- API : `parseSearchQueryString`, `saveSearchBodySchema`, `toQueryString`.
- Tests : suite de contrat `SearchService` de `@biovigil/testing` sur PostgreSQL, accents et
  pluriels FR, racinisation EN, ACL, facettes, pagination ; performance dans `tools/perf`.
