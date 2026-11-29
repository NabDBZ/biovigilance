# Journal des modifications — M5 (veille réglementaire et homologations)

Données de démonstration : **synthétiques seulement**. Les documents antérieurs de Biomed
(`timeline.json`, `revision.md`, `R1_exactitude.md`, `R2_finances_calendrier.md`, `model_d.py`,
`model_d.json`, trousse) **ne sont pas dans le dépôt** : les importateurs et les emplacements sont
prévus, les données réelles sont absentes.

## Non publié — [M5-01] Schéma Prisma M5

- `packages/db/schema/m5.prisma` : transcription du §5.1 (36 tables `m5_*`, 20 énumérations `M5*`).
- Migration `20261129200000_m5_01_init` : partie générée (instructions M5 seulement) + SQL brut :
  clés étrangères `_xfk` vers le socle, contrôles (double vérification REQ-M5-028, autorité,
  scores, motifs d'abandon et de suppression logique), une seule référence `frozen` par scénario
  (index partiel), PII des contacts chiffrées (`pii:` exigé), aucune suppression physique
  (déclencheurs), registres en ajout seulement (horloge, instantanés, VAN, recherches).
- Écarts à la spec : relations inverses explicites ; `deletedAt`/`deletedReason` et horodatages sur
  `M5Milestone`, `M5LicensorDeal`, `M5RegulatoryItem`, `M5ReferenceFact` ; `M5Baseline.supersededAt`,
  `changeReason` ; `M5MonthlyReport.documentVersionId` ; unicité (`dealId`, `itemCode`).
- Test : `packages/db/test/m5/m5-01-init.test.ts` (base jetable).
