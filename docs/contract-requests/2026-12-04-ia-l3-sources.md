# Demande de contrat — IA-01 L3 : sources et passages (dette acceptée)

- **Date** : 2026-12-04
- **Lot** : IA-01 L3 (`feat/ia-l3`)
- **Statut** : acceptée provisoirement par l'orchestrateur ; dette à résorber
- **Modules impactés** : M0 (socle `packages/db`), M2, M3, M5

## Déjà intégré par le lot

- Permissions `m2.ai_draft.read` (rôles de `m2.ai_draft.review` + `qa`) et `m2.ai_draft.ingest`
  (`pv_head`, `pv_specialist`) dans `AI_DRAFT_PERMISSIONS` ; type d'entité audité
  `ai_source_document` (`AI_SOURCE_ENTITY_TYPES`) dans le manifeste de M2 ; libellés FR/EN.
- Contrats exposés par le sous-chemin `@biovigil/contracts/ai` (`src/ai/sources.ts`).
- Flag `m2.ai.asr_drafting.enabled` (déclaré par L1).

## Dette 1 : `packages/db/test/schema.test.ts` (fichier de M0)

Deux expressions régulières ont été assouplies : fichier de schéma `ai.prisma` (en plus de
`m<n>*.prisma`) et migrations `<horodatage>_ia_<NN|lN>_<slug>` (en plus de
`<horodatage>_m<n>_<NN>_<slug>`), pour `20261204100000_ia_l1_m2_hc_asr_format` et
`20261204110000_ia_03_ai_sources`.

**Demande** : que M0 confirme la convention de nommage des schémas et migrations de la fonction IA
(préfixe `ai`/`ia`, ou rattachement à `m2`) et l'inscrive en 03 §8.

## Dette 2 : lecture directe des tables de M3 et M5

`apps/api/src/ai/sources/readers.ts` lit en base, en lecture seule et par projection explicite
(liste blanche vérifiée par les tests) :

- `m3_article` : `id`, `pmid`, `doi`, `title`, `abstract`, `language` (jamais
  `corresponding_author_contact`, `authors` ni la notice brute) ;
- `m5_recall` : `nid`, `title`, `url`, `product`, `issue`, `category`, `lang` ;
- `m5_source` (`id` de `hc_announcements`) et `m5_regulatory_item` : `id`, `title`, `url`.

C'est un écart à CLAUDE.md §3 (« lecture des données d'un autre module par son API publique »).

**Demande** :

- **M3** : un service public `ArticleService.getPublicAbstract(id)` qui renvoie titre, résumé, PMID,
  DOI et langue, sans PII ;
- **M5** : un service public `getPublicNotice(ref)` pour les rappels et les avis de Santé Canada,
  idéalement avec le corps de l'avis (aujourd'hui seul le titre est stocké) et sa langue.

Les lecteurs Prisma seront remplacés par ces services sans changer `M3ArticleReader` ni
`M5NoticeReader`.
