# Changelog — @biovigil/security

Données synthétiques seulement (aucune donnée réelle de patient ou de personne).

## Non publié — M0-59c (2026-11-29)

- Tests : la base jetable applique toutes les migrations de `packages/db`.

## 0.1.0 (non publié) — M0-16 Paquet sécurité (PII)

- Chiffrement en enveloppe AES-256-GCM (`EnvelopeEncryption`) : une clé de données (DEK) par
  enregistrement (`EntityRef`), créée au premier chiffrement, stockée enveloppée par la clé
  maîtresse (KEK) dans `encryption_keys` (`SqlDataKeyStore`) ; texte chiffré v1 auto-descriptif
  (`0x01 ‖ id de la DEK ‖ iv ‖ chiffré ‖ étiquette`) lié à sa portée par les données associées.
- Interface `KeyProvider` (HSM ou Azure Key Vault plus tard) et `LocalKeyProvider` de
  développement (KEK depuis l'environnement via `@biovigil/config`, interdit en production).
- Rotation de KEK (`rotateKek`) : réenveloppement des DEK sans rechiffrer les données.
- Effacement cryptographique (`shred`) : enveloppe de la DEK détruite, `destroyed_at` et
  `destroyed_by_disposal_id` renseignés (REQ-M0-061).
- `EnvelopePiiCrypto` (contrat `PiiCrypto`) : `decrypt` contrôlé (`core.pii.unmask` pour
  `display_unmasked`) et audité `view_pii` dans la même transaction ; `shred` audité `dispose`
  (`core.disposal.approve`). Passe la suite de contrat `PiiCrypto` de `@biovigil/testing`.
- Masquage par défaut à longueur fixe (`maskPii`, REQ-M0-063) ; index aveugles HMAC-SHA-256 à
  clé dérivée par champ (`BlindIndexer`, REQ-M0-062).
- Enveloppes JSON `{$enc, kid}` aux chemins PII (`EnvelopePiiJsonSealer`), utilisées par l'audit.
- Extension Prisma `piiPrismaExtension` : chiffrement à l'écriture, index aveugle, masque à la
  lecture, refus des filtres et des `updateMany` sur une colonne chiffrée.
- Journal structuré sans PII (`createStructuredLogger`, `redactForLog`) : caviardage par nom de
  champ, des octets, des enveloppes, des courriels, téléphones et NAS, et du message des erreurs
  non `BiovigilError` ; test « canari PII » (REQ-M0-060).
- Tests contre PostgreSQL (base jetable `biovigil_m016_*`) : « CANARI-PII-0001 » absent de toutes
  les tables (texte, hexadécimal, base64), une seule DEK par enregistrement sous concurrence,
  effacement et rotation en base.
