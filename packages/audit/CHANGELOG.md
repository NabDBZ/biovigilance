# Changelog — @biovigil/audit

Données synthétiques seulement (aucune donnée réelle de patient ou de personne).

## Non publié — Correctifs du guide (2026-12-01)

- Ancrage : la tête de chaîne (`head()`) et la liste des ancrages (`list()`) étaient triées sur l'alias texte (`ORDER BY seq` sur `seq::text AS seq`) : une chaîne de 10 à 89 événements était ancrée au seq 9, puis l'ancrage cessait d'avancer. Tri sur la colonne `bigint`. Aucune entrée existante modifiée.
- Tests : ancrage au-delà de 9 événements ; document d'ancrage introuvable → vérification en échec (fermeture prudente).

## Non publié — M0-59c Contrats 0.3.0 (2026-11-29)

- Métadonnées dans la colonne `audit_events.metadata` (plus sous `after.$metadata`), couvertes par la forme canonique 2 (`schema_version = 2`) ; les événements de forme 1 restent vérifiés et leurs métadonnées relues ; `AuditEventView.metadata`.
- `verifyAndReport` consigne la vérification et son résultat (`verify_chain`, entité `m0/audit_chain`) dans la même transaction que l'événement publié ; pas le cycle d'ancrage horaire.
- Ancrages : `audit_anchors.file_id` et clé de stockage réelle quand l'objet WORM est inscrit dans `file_objects` ; `AuditAnchorRecord.fileId` ; la vérification relit l'objet par `fileId`.
- Tests : la base jetable applique toutes les migrations de `packages/db`.

## 0.1.0 (non publié)

### M0-17 Audit : écriture chaînée

- `AuditRecorder.record(ctx, input)` : appel **dans la transaction** de l'écriture métier
  (`ctx.tx` = client de transaction Prisma, `INVALID_STATE` sinon, y compris pour un client
  racine) ; l'annulation de la transaction annule l'événement.
- Validation : action connue, type d'entité déclaré (`EntityTypeResolver`,
  `StaticEntityTypeRegistry`), motif obligatoire (`REASON_REQUIRED`) pour une entité réglementée
  et une action de `REASON_REQUIRED_ACTIONS`, JSON valide, métadonnées sans champ PII (chemins
  renvoyés, jamais les valeurs).
- `changed_paths` calculés sur les états en clair ; PII de `before`/`after` chiffrées en enveloppe
  `{$enc, kid}` (`@biovigil/security`) **avant** le hachage, hors du verrou.
- Chaînage sous `pg_advisory_xact_lock(AUDIT_CHAIN_LOCK_KEY)` : `seq = dernier + 1` (aucun trou après
  une annulation), `prev_hash` = hachage précédent (64 zéros pour le premier), `at` = horloge du
  serveur de base à la milliseconde ; forme canonique JCS (RFC 8785) + SHA-256 identique au
  simulacre de `@biovigil/testing` (test d'équivalence).
- Écart provisoire : métadonnées rangées sous `after.$metadata` (aucune colonne en base) ; voir
  `docs/contract-requests/2026-11-28-m0-audit-metadata.md`.
- Tests contre PostgreSQL : 10 000 écritures concurrentes (pool de 16 connexions) = chaîne continue
  et valide (`AUDIT_CONCURRENCY_WRITES` pour réduire en local), annulation sans trou, motif,
  canari PII absent de `audit_events`, altération directe détectée au premier `seq` rompu,
  `UPDATE` refusé pour `biovigil_app`.

### M0-19 Audit : lecture, vérification, ancrage

- `PostgresAuditService` : implémentation complète de `AuditService` (passe la suite de contrat
  `AuditService` de `@biovigil/testing` contre PostgreSQL).
- Consultation (`AuditReader`) : pagination par curseur `seq`, filtres `AuditQuery` (entité,
  module, acteur, actions, période), total, historique d'une entité (REQ-M0-021) ; vues sans PII
  (`«masqué»` sous un chemin PII ou sur une enveloppe chiffrée), métadonnées retirées des vues ;
  journal des connexions `auth_events` sans adresse IP ni agent utilisateur (REQ-M0-015).
- Vérification (`AuditChainVerifier.verify(fromSeq, toSeq)`) : `seq` contigu (un événement
  supprimé est signalé au numéro manquant), `prev_hash`, recalcul JCS + SHA-256, confrontation de
  chaque ancrage à la chaîne et au document WORM (réécriture cohérente et troncature détectées) ;
  `verifyAndReport` publie `core.audit.chain_verified` ou `core.audit.chain_verification_failed`.
- Ancrage (`AuditAnchorer`, `anchorHead`) : document JSON de la tête écrit en WORM (25 ans, valeur
  prudente) via le contrat `ObjectStore`, ligne `audit_anchors` ; une chaîne rompue n'est pas
  ancrée. Tâches `audit-chain-anchor` (toutes les heures) et `audit-chain-verify` (02:00 HE) pour
  le travailleur (`AUDIT_JOBS`).
- Export d'inspection CSV et JSON Lines (cellules protégées contre l'injection de formules), déposé
  dans le stockage objet, audité `export` et annoncé par `core.export.generated` ; PDF refusé
  (`INVALID_STATE`) en attendant M0-22 et M0-27.
- Endpoints REST `/api/v1/m0` (`AuditHttpHandlers`, schémas `m0Api`) et module Nest autonome
  `AuditApiModule` (`@biovigil/audit/nest`) : `GET /audit-events`,
  `GET /audit-events/entity/{module}/{type}/{id}`, `POST /audit-events/exports`,
  `POST /audit-chain/verify`, `GET /auth-events`. À brancher dans `apps/api/src/m0-core/audit/`.
- Tests contre PostgreSQL (simulacres de `@biovigil/testing` pour l'autorisation, le bus et le
  stockage WORM) : 1 000 événements et altération directe détectée au premier `seq` rompu avec
  publication de l'échec, suppression, troncature, réécriture cohérente détectée par l'ancrage,
  effacement cryptographique sans rupture de chaîne, pagination et filtres, export, API.
