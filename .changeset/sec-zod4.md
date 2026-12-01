---
'@biovigil/contracts': patch
---

Migration vers zod 4.6.7 (GHSA-mrhx-c7xc-m3w5) et @asteasolutions/zod-to-openapi 9.1.0. Ajout de l'utilitaire `partialNoDefaults` (équivalent de `.partial()` de zod 3, sans application des valeurs par défaut) pour les corps de PATCH ; `z.partialRecord` pour les compteurs indexés par énumération. API publique inchangée.
