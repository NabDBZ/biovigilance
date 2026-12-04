# Demande de contrat — IA-01 L5 : métadonnées bibliographiques des sources (annexe 7)

- **Date** : 2026-12-04
- **Demandeur** : IA-01 lot L5 (`feat/ia-l5`)
- **Modules impactés** : M0 (contrats, `packages/db`), M2, M3
- **Contrat visé** : `@biovigil/contracts` (`src/ai/sources.ts`, mineure ; ajout seulement) et
  `packages/db/schema/ai.prisma` (colonnes facultatives)

## Besoin

L'annexe 7 du RSA (IA-01 §2) est une bibliographie **Vancouver** générée à partir des citations
d'articles (`pubmed_abstract`, `pmc_oa_article`). Le lot L5 la produit de façon déterministe
(`applyBibliography`, `@biovigil/documents/editor/ai-draft`). Le lot L3 n'enregistre que le
**titre**, le **PMID** et le **DOI** (`AiSourceDocument`). Manquent : **auteurs**, **revue**
(abréviation NLM), **date de publication**, **volume**, **numéro**, **pages**.

En attendant, L5 dégrade proprement : les champs absents sont omis de la référence et signalés
dans `BibliographyEntry.missing` (`authors`, `journal`, `published_on`, `identifier`) ; une source
citée mais inconnue reçoit le marqueur « [À JUSTIFIER] », qui bloque le contrôle qualité. Le type
`BibliographicSource` accepte déjà ces champs (paramètre `extra` de
`bibliographicSourceFromAiSource`), que l'appelant peut lire dans l'article M3 d'origine
(`m3ArticleId`).

## Proposition

Ajout facultatif à `aiSourceDocumentSchema` (et colonnes nulles de `ai_source_document`), rempli à
l'ingestion PubMed/PMC depuis M3 (aucune PII : les auteurs d'un article publié ne sont pas des
données de patient ; jamais de courriel ni d'affiliation) :

```ts
bibliographic: z
  .object({
    authors: z.array(z.string().min(1).max(200)).max(100), // format NLM « Nom AB »
    journal: z.string().min(1).max(300).optional(), // abréviation NLM
    publishedOn: z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/).optional(),
    volume: z.string().max(50).optional(),
    issue: z.string().max(50).optional(),
    pages: z.string().max(50).optional(),
  })
  .strict()
  .nullable()
```

## Compatibilité

Ajout compatible (version mineure), champ nullable ; aucune migration de données (sources en ajout
seulement : les sources existantes restent `null`, la bibliographie les signale).

## Décision (rempli par l'arbitre M0)

- **Décision** : intégrée sur `feat/ia-integ` (à confirmer à la fusion). `aiBibliographicSchema`
  conforme à la proposition, champ `AiSourceDocument.bibliographic` facultatif et nullable ;
  colonnes `bib_*` et `published_on` (migration `ia_09_source_metadata`). M3 enregistre en plus
  l'abréviation NLM, le volume, le numéro et les pages reçus dans le XML PubMed (migration
  `m3_17_article_bibliographic`) ; les notices antérieures les recevront à leur prochaine mise à
  jour. Auteurs réduits à « Nom AB » (initiales sans diacritique), jamais d'affiliation, et non
  copiés dans les tables IA (garde « aucune colonne de personne » de L3) : ils sont lus dans
  `m3_article` à la demande (`readM3Authors`).
- **Version publiée** : changeset `ia-integ-m0` (mineure).
