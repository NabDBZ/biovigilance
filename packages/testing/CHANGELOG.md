# Changelog — @biovigil/testing

Données synthétiques seulement (aucune donnée réelle de patient, de personne ou de DIN).

## 0.1.0 (non publié) — M0-07 Simulacres A : plateforme

- `createInMemoryCore(options)` : services de plateforme en mémoire (`audit`, `events`, `authz`,
  `storage`, `pii`, `transferGuard`, `settings`, `referentials`), horloge factice (`FakeClock`),
  transactions simulées (`transaction(ctx, fn)`), enregistrement des manifestes
  (`registerManifest` : permissions, types d'entités, politiques ABAC), `flush()` des événements.
- Audit : ajout seulement, chaîne SHA-256 sur la forme canonique JCS (RFC 8785) du contrat,
  `prev_hash` initial à 64 zéros, `seq` croissant sous un verrou équivalent à
  `pg_advisory_xact_lock(AUDIT_CHAIN_LOCK_KEY)`, `verifyChain()` qui détecte une altération,
  motif obligatoire (`REASON_REQUIRED`), PII chiffrées en enveloppe `{$enc, kid}` avant le
  hachage et masquées (`«masqué»`) dans les vues, métadonnées sans champ PII, annulation avec la
  transaction, export d'inspection (CSV, JSON Lines ; PDF simulé).
- Événements : outbox simulée (livrable après validation, retirée à l'annulation), validation par
  les schémas des contrats (`parseEventEnvelope`), refus d'un événement non inscrit au registre
  04 §3.3 ou hors du préfixe de son émetteur, consommateurs `<module>.<usage>` déclarés au
  registre, livraison au moins une fois et idempotente (`ProcessedEvent`), reprises, lettres
  mortes, `forModule()`.
- Autorisation : catalogue `CORE_PERMISSIONS` + manifestes, refus par défaut, politiques ABAC
  restrictives, annuaire synthétique et `listAuthorizedUsers`.
- Stockage : empreinte SHA-256, WORM simulé (écrasement et suppression refusés avant
  `retainUntil`, `RETENTION_HOLD`), URL signée ≤ 300 s auditée (`export`), contrôle d'intégrité.
- PII : chiffrement factice réversible par clé de données d'entité, masquage prudent, index aveugle
  HMAC-SHA-256 normalisé (clé de test), effacement cryptographique audité (`dispose`).
- `TransferGuard` : refus des PII hors Québec sans `DataTransferAuthorization` valide (organisation,
  finalité, période) ; organisation inconnue refusée.
- Paramètres et flags : valeurs prudentes (`session.idle_timeout_minutes` 15, `auth_time` ≤ 120 s,
  `sod.*` activés, `notifications.email_enabled` désactivé, jours ouvrables et report désactivés),
  demande de changement à deux personnes (`approveChange`, audit `config_change`,
  `core.config.changed`).
- Référentiels : jeu synthétique (DIN `99xxxxxx`), écriture autorisée, validée, auditée et publiée
  (`core.referential.updated`, `core.presentation.din_status_changed`).
- `@biovigil/testing/nest` : `CoreTestingModule.forRoot()` (jetons `CORE_SERVICE_TOKENS`).
- `@biovigil/testing/contract-tests/platform` : suite de contrat réutilisable
  (`describePlatformContract(nom, fabrique)`), verte sur les simulacres (74 tests).
- Les simulacres métier (lot M0-08) seront réexportés depuis `src/business.ts` à la
  réconciliation.
