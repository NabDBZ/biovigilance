# Changelog — @biovigil/esign

Données synthétiques seulement (aucune donnée réelle de patient ou de personne).

## 0.1.0 (non publié)

### IA QO-IA-07 Raison réservée à l'enregistrement (2026-12-04)

- `sign` : `reasonRecordOnly` (avec une raison seulement) enregistré dans `signatures`, inscrit à
  l'événement d'audit `sign` (`after.reasonRecordOnly`) et renvoyé dans la vue. La raison reste
  liée à la signature ; elle n'est pas reproduite sur la page de signatures du document.

### INT-D1 Intégration au cycle de vie documentaire

- `SignatureLifecycleHook.assertCanSign` (facultatif, `DocumentLifecycle` de M0-24) : pour une
  version `in_review`, le cycle de vie désigne l'étape au défi et la recontrôle sous verrou à la
  signature ; `onSignatureApplied` passe ensuite l'étape à `signed` (et la version à `approved`
  à la dernière étape) dans la transaction de `sign`. Le service ne met plus l'étape à jour
  lui-même dans ce cas (aucun double traitement). Sans `assertCanSign`, comportement inchangé.

### M0-25 Signatures électroniques

- `PrismaEsignService` (implémentation réelle d'`EsignService`, DC-M0-ESIGN) :
  - `createChallenge({target, meaning, stepId?})` : signataire humain en son nom propre (compte de
    service, « pour le compte de » et, avec `sod.admin_cannot_sign`, administrateur système
    refusés), déclaration de signature en vigueur exigée, blocage après échecs ; permission selon la
    signification (`SigningRuleRegistry`, refus par défaut), conditions ABAC et séparation des
    tâches (`authorId`), désignations exigées par la règle (`PrismaDesignationResolver`), étape du
    plan de signature assignée ; hachage figé : version gelée (`hash_sha256`) ou instantané
    d'entité canonicalisé côté serveur (JCS), PII chiffrées en enveloppe, stocké dans
    `signed_snapshots` (audit `create`) ; défi à usage unique de 5 min, URL `prompt=login&max_age=0`.
  - `sign({challengeId, idToken})` : jeton OIDC frais vérifié (nonce du défi comparé à son
    empreinte, JWKS, `assertFreshMfa` : MFA, même utilisateur, `auth_time` ≤ 120 s) ; cible
    inchangée (`HASH_MISMATCH`) ; une seule `submitted` par cible (INT-04, verrou consultatif) ;
    dans la transaction (celle de l'appelant si `ctx.tx`) : consommation du défi, audit `sign`,
    `Signature` (`signed_hash`, énoncé FR/EN figé, nom imprimé, `auth_time`), étape signée,
    `auth_events.reauth_success`, `core.signature.applied` par l'outbox.
  - Échecs de réauthentification journalisés (`auth_events.reauth_failure` / `mfa_missing`, audit
    `reauth` du défi) ; deux échecs en 15 min bloquent la signature 15 min (`LOCKED`, M0 P3.5).
  - `invalidateForVersion` : motif obligatoire, version `draft`/`in_review`/`approved` seulement,
    une seule fois par signature, jamais un instantané ; étapes remises en attente ; audit
    `signature_invalidated` ; `core.signature.invalidated`.
  - `verify` (hachage recalculé, événement d'audit et chaîne), `listForTarget`.
- `ReauthCoordinator`, `OidcCodeExchanger`, demandes en attente en mémoire ou dans Redis
  (`GETDEL`, clé = empreinte de l'état).
- `EsignDeclarationService` : texte FR/EN versionné (`ESIGN_DECLARATION` 1.0), réauthentification
  préalable, preuve fraîche à usage unique, `users.esign_declaration_*` audité,
  `core.user.esign_declaration_accepted`.
- `ESIGN_ENTITY_TYPES` (`signature`, `signature_challenge`, `signed_snapshot`), `SIGNATURE_STATEMENTS`.
- Tests de bout en bout avec `DevOidcIssuer` contre PostgreSQL (audit, outbox, autorisation réels).
- Écarts : demande de contrat `docs/contract-requests/2026-11-28-m0-esign-reauth.md`.
