# Changelog — @biovigil/audit

Données synthétiques seulement (aucune donnée réelle de patient ou de personne).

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
