---
'@biovigil/contracts': minor
---

[IA] Intégration M0 des demandes IA L5, L6 et L7 (ajouts compatibles) :
`FeatureFlagDef.clientVisible` et `clientVisibleFlagKeys` (liste blanche des flags publiés par
`GET /api/v1/m0/me`, booléens seulement ; `m2.ai.asr_drafting.enabled` marqué) ; route
`aiGetSourceFile` (`GET /api/v1/m2/ai/sources/{documentId}/file`, PDF ou 303 vers la vue
filigranée M3, `aiM3CopyViewPath`) ; champs facultatifs `revisedOn`, `publishedOn`,
`bibliographic` (`aiBibliographicSchema`), `hasFile` et `m3CopyId` de `AiSourceDocument` ;
`revisedOn` de l'entrée d'ingestion d'une monographie.
