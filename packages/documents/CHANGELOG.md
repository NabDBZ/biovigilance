# Changelog — @biovigil/documents

Versionnement sémantique ; propriété de M0.

## 0.1.0 — M0-18 Stockage objet (2026-11-28)

- Sous-chemin `@biovigil/documents/storage` : adaptateur `ObjectBackend` et implémentation `PrismaObjectStore` du contrat `ObjectStore` (M0 §7.1.12), adossée à `file_objects` (M0 §5.2 A8).
- `S3ObjectBackend` (`@aws-sdk/client-s3` 3.1164.0) : compartiment versionné, verrou d'objet en mode **conformité** (`ObjectLockMode: COMPLIANCE`, `ObjectLockRetainUntilDate`), empreinte `ChecksumSHA256` contrôlée par le stockage, écriture conditionnelle (`If-None-Match: *`), URL signées SigV4 d'une version précise, contrôle `assertWormReady` (versionnement + verrou d'objet) au démarrage ; jamais de `BypassGovernanceRetention`.
- `LocalFsObjectBackend` (développement et tests) : versions écrites en exclusif et en lecture seule, WORM simulé (suppression et écrasement refusés avant `retainUntil`, `RETENTION_HOLD`), URL signées HMAC vérifiées à temps constant, protection contre la traversée de chemin ; interdit en production et en validation.
- `PrismaObjectStore` : SHA-256 calculé à l'écriture et **vérifié à chaque lecture** (`HASH_MISMATCH`, REQ-M0-040) ; taille bornée (`MAX_UPLOAD_BYTES`) ; `worm_retain_until` recopié ; écriture de `file_objects` dans la transaction de l'appelant ; URL signée ≤ 300 s auditée (`export`) ; destruction contrôlée `purge` refusée avant `retainUntil`, fiche résiduelle `purged_at`, audit `dispose` avec motif (REQ-M0-022) ; chiffrement par clé de données de l'entité via `ObjectEncryption` (REQ-M0-061), refusé tant qu'aucune implémentation n'est fournie ; aucun nom de fichier persisté.
- Configuration `loadStorageConfig` / `createObjectBackend` (`STORAGE_*`, via `@biovigil/config`) : région S3 obligatoire, sans valeur par défaut (M0 Q-01).
- Sous-chemin `@biovigil/documents/storage/nest` : `FilesModule.forRoot({ store, resolveContext })`, `POST /files` (multipart, 201 `{fileId, sha256}`), `GET /files/{id}/download-url` (`core.document.read`, `{url, expiresAt}`), `GET /files/local/{bucket}` (pilote local), filtre d'erreurs normalisé sans PII.
- Tests : adaptateur S3 contre la doublure `aws-sdk-client-mock`, adaptateur local réel, service et endpoints contre PostgreSQL (base jetable `biovigil_m018_*`).
