# Demande de contrat — M0 : import de la documentation antérieure (lots M0-36 à M0-39)

**Module demandeur** : M0 (socle) · **Date** : 2026-11-29 · **Contrat** : `@biovigil/contracts` 0.3.x

## Ajouts servis par l'API (`apps/api/src/m0-core/imports`, `IMPORT_EXTRA_ROUTES`)

| Méthode | Chemin | Accès | Sortie |
|---|---|---|---|
| GET | `/imports` | `core.import.review` | `ImportBatchView[]` |
| GET | `/imports/{id}` | `core.import.review` | `ImportBatchView & { items: ImportItemView[] }` |

- `POST /imports/{id}/files` : champ facultatif `filenames: Record<fileId, nom>` ajouté au corps
  (`importAddFilesBodySchema` est `strict`) : le stockage objet ne persiste aucun nom de fichier
  (PII possibles), le nom d'origine n'existe donc que dans `import_items.original_filename`
  (chemin PII du type `import_item`).
- `ImportService.addFiles` reçoit ce 4ᵉ paramètre facultatif.

## Comportements (valeurs prudentes)

- Un item avec PII suspectées ne se confirme qu'en `restricted_pii` ; son texte n'est jamais
  indexé. Un doublon doit être exclu (motif) avant la clôture.
- Le conteneur ZIP devient un item `excluded` (« archive décompressée ») ; ses entrées sont des
  items enfants. MSG : `errors.import.msg_unsupported` tant qu'aucun analyseur n'est choisi.
- L'ingestion s'exécute en processus dans l'API ; la file BullMQ du travailleur
  (`apps/worker/src/m0-core/import`) reste à faire.
