---
'@biovigil/contracts': minor
'@biovigil/documents': minor
---

[M7] Décisions `DECISIONS_2026-11-29b` (section M7, demande `2026-11-29-m7-vsr-version`) :

- `PermissionDef.conditionalRoles?` et `permissionDefSchema` : rôles ◐ (restreints par une politique ABAC) acceptés par le chargeur de manifestes ; M7 déclare ses permissions complètes.
- `DocumentService.getVersion(ctx, versionId)` (lecture seule ; contrôle de lecture du document ; `NOT_FOUND` si inconnue), implémentée par `@biovigil/documents` (`DocumentRepository.getVersion`) et par le simulacre de `@biovigil/testing`.
- `m7VsrSignBodySchema` (`{ esign, vsrVersionId }`) : corps de `POST /api/v1/m7/releases/{id}/vsr/sign`.
- Classe de conservation `M7_QUALITY_RECORDS_INDEFINITE` (registre 04 §2, ligne 166 ; registre régénéré) dans `M7_RETENTION_CLASSES`.
