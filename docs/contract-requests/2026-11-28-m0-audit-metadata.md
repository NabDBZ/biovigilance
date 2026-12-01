# Demande de contrat — métadonnées de l'audit et vérification de chaîne

- **Date** : 2026-11-28
- **Demandeur** : M0 (lots M0-17 et M0-19, flux B)
- **Contrats visés** : `packages/db/schema/core.prisma` + migration (mineure, ajout seulement),
  `@biovigil/contracts` (`audit.ts`, mineure, ajout seulement)

## 1. Colonne `metadata` de `audit_events`

### Besoin

`AuditRecordInput.metadata` (M0 §7.1.4 : « sans PII (validé) ») n'a pas de colonne dans
`audit_events` (M0 §5.2, migration `0001_core`). Or ces métadonnées sont des preuves : finalité
d'un démasquage `view_pii` (REQ-M0-060), format et nombre de lignes d'un export d'inspection
(REQ-M0-023), identifiant de la destruction d'un effacement cryptographique (REQ-M0-061).

### Solution provisoire (M0-17)

Les métadonnées sont rangées sous la clé réservée `$metadata` de la colonne `after`, donc couvertes
par le hachage. `changed_paths` est calculé sur les états métier seulement (sans `$metadata`).
Un `after` métier qui contient déjà `$metadata` est refusé (`VALIDATION`).

### Proposition

- `AuditEvent.metadata Json? @map("metadata")` ;
- forme canonique du hachage étendue à `metadata` avec `schema_version = 2` (les événements
  `schema_version = 1` restent vérifiés selon l'algorithme actuel) ;
- `AuditEventView.metadata?: Record<string, JsonValue>`.

## 2. Action d'audit des vérifications de chaîne

### Besoin

M0 §12.1 : « Les vérifications de chaîne et leurs résultats » sont audités. Aucune valeur de
`AUDIT_ACTIONS` ne convient (`verify_second_person` vise la double vérification d'une saisie).

### Solution provisoire (M0-19)

La vérification publie `core.audit.chain_verified` ou `core.audit.chain_verification_failed` dans
l'outbox (ajout seulement), sans événement d'audit.

### Proposition

Ajouter `'verify_chain'` à `AUDIT_ACTIONS` ; l'entité est `{module: 'm0', type: 'audit_chain',
id: <id de la vérification>}` avec `metadata: {fromSeq, toSeq, ok, firstBrokenSeq?}`.

## 3. Référence de l'objet WORM d'un ancrage

`AuditAnchor.objectKey` contient, en attendant, l'identifiant `fileId` renvoyé par
`ObjectStore.put` (le contrat `ObjectStore` ne lit un objet que par `fileId`) ; le nom de fichier
est `audit-anchors/<upToSeq>-<lastHash>.json`. Proposition : ajouter `AuditAnchor.fileId
String? @db.Uuid` (FK `file_objects`) et garder `objectKey` pour la clé S3 réelle.

## Modules impactés

M0 seulement (audit, stockage). Aucun changement pour M1 à M7 (le contrat `AuditService.record`
est inchangé).
