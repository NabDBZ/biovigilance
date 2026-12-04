---
'@biovigil/contracts': minor
---

[IA] `@biovigil/contracts/ai` : sources (`src/ai/sources.ts`, IA-01 lot L3) : liste blanche des types de source, schémas des
sources, pages et passages localisés (chemin de section, pages, décalages), entrées d'ingestion,
`sliceSourceText` (règle `page-text-v1`) et routes de lecture `GET /api/v1/m2/ai/...`. Permissions `m2.ai_draft.read` et
`m2.ai_draft.ingest`, type d'entité `ai_source_document` au manifeste de M2.
