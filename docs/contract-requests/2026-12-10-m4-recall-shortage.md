# Demande de contrat — M4 — Rôle propre des comptes de service, pièce jointe de la preuve HPS

- **Demandeur** : M4 (correctifs `fix/m4-recall-shortage`), 2026-12-10.
- **Modules impactés** : M0 (authentification, comptes de service, stockage, contrats), M4, M6
  (lecture seule : aucun fichier de M6 modifié), outils de démarrage local.
- **Origine** : défauts relevés par `pnpm demo:enrich` (contournés jusqu'ici dans
  `tools/dev/src/demo-enrich-items.ts`).

## 1. `POST /api/v1/m4/recalls/{id}/hc-reports` en 500

**Cause racine.** M6 (`SubmissionService.assertCaller`, INT-02) déduit le module appelant d'un
compte de service de son **rôle propre** `svc_<module>_…` (M0-15, `serviceAccountModule`) et
refuse sinon (`SOURCE_MODULE_MISMATCH`, 403). Or les deux authentificateurs de M0 rendaient un
acteur de service **sans rôle** (`roles: []`) :

- `DevOidcStubAuthenticator` (bouchon de développement) ignorait les rôles d'un jeton
  `kind: 'service'`, et le schéma des revendications n'admettait pas un code `svc_…` ;
- `ServiceAccountService.authenticate` (jeton `client_credentials` réel) ne recopiait pas le rôle
  `svc_<nom>` attribué au compte ;
- `devServiceToken` (outils) n'émettait pas de rôle.

Le montage HTTP de M4 (`M4_M6_BASE_URL` + `M4_SERVICE_TOKEN`, celui de `pnpm dev:all`) recevait
donc un 403 de M6, que `HttpM6SubmissionPort` transformait en `Error` non typée : 500.

**Correctif (M0).**

- L'acteur d'un compte de service porte ses rôles propres `svc_…` actifs ; **aucune permission
  n'en découle** (les permissions restent les permissions techniques nominatives). Un rôle RBAC
  dans un jeton de service est ignoré ; un rôle `svc_…` dans un jeton d'utilisateur aussi.
- `ServiceAccountView.serviceRoles` (ajout) : rôles propres actifs du compte.
- `devStubClaimsSchema.roles` admet `svc_[a-z][a-z0-9_]{1,40}` (`serviceRoleCodeSchema`, ajout).

**Correctif (M4).** Un refus en aval devient une erreur typée i18n, jamais un 500 :

| Réponse de M6 | Erreur de M4 |
|---|---|
| 401, 403, `UNAUTHENTICATED`, `FORBIDDEN`, `TRANSFER_NOT_AUTHORIZED` | `INVALID_STATE` (409), `details.reason = M4_SUBMISSION_REFUSED`, `downstreamStatus`, `downstreamCode`, `downstreamReason` |
| autre 4xx à code connu | code et clé i18n de M6, `details.via = 'm6'` |
| 5xx, réponse illisible, réseau | `INVALID_STATE` (409), `details.reason = M4_SUBMISSION_UNAVAILABLE` |

Nouveaux motifs `M4_ERROR_REASONS` : `M4_SUBMISSION_REFUSED`, `M4_SUBMISSION_UNAVAILABLE`,
`M4_EVIDENCE_FILE_NOT_FOUND` (libellés FR/EN dans `m4.json`). Le mode dégradé sans M6
(`UNAVAILABLE_SUBMISSIONS`) emploie désormais la clé `m4.errors.m4_submission_unavailable`.

**Effet de bord à valider par M0.** Les contrôles « lecteur exécutif seulement »
(`!roles.some((r) => r !== 'executive_reader')`, M5 et M8) ne traitent plus un compte de service
comme un lecteur exécutif (il n'a plus une liste de rôles vide). Aucun compte de service actuel ne
lit ces rapports ; à confirmer.

## 2. `POST /api/v1/m4/shortages/{id}/posting` en 500

**Cause racine.** `m4_shortage.posting_evidence_id` et `m4_shortage_update.posting_evidence_id`
ont une clé étrangère vers `attachments` (migration `m4_13_shortages`), mais l'API reçoit
l'identifiant d'un **fichier** téléversé (`POST /m0/files`, table `file_objects`) et aucune route
ne crée de pièce jointe pour M4 : violation de la clé étrangère, 500. La preuve marquait aussi
l'échéance `met` par `manual_with_document`, nature qui exige une signature `approved` de M0, alors
que l'affichage HPS est un acte manuel sans signature (M4 §3.2).

**Correctif.** Aucune migration (le modèle `Attachment` de M0, A8, existe déjà).

- `ObjectStore.attach?(ctx: TxRequestContext, { owner, fileId, piiFlag? }): Promise<AttachedFile>`
  (ajout facultatif, `packages/contracts/src/storage.ts`) : crée la ligne `attachments` dans la
  transaction de l'appelant (type MIME et empreinte recopiés de `file_objects`), auditée (`create`,
  entité `m0/attachment`, propriétaire en métadonnées). Fichier inconnu ou détruit : `NOT_FOUND`.
  Implémentations : `PrismaObjectStore` et le simulacre `InMemoryObjectStore`.
- Type d'entité d'audit `m0/attachment` (`ATTACHMENT_ENTITY_TYPE`) déclaré au manifeste de M0 et
  au catalogue des tests.
- M4 (`ShortageService`) : pour la pénurie, une mise à jour ou une cessation, le service crée la
  pièce jointe depuis le fichier, rattachée à l'entité, et range son identifiant dans
  `postingEvidenceId` (réponse). Le corps des routes garde `postingEvidenceId` = **identifiant du
  fichier** (documenté dans `m4PostingBodySchema`). Fichier inconnu : `VALIDATION`,
  `M4_EVIDENCE_FILE_NOT_FOUND`. L'échéance est marquée `met` par `entity_state`
  (`hps:<n°>;attachment:<id>`). Une mise à jour déjà affichée ou d'une autre pénurie est refusée.
- Règles d'échéance de M4 (`packages/contracts/src/deadlines/m4.ts`, fichier de M4) :
  `M4_SHORTAGE_ANTICIPATED_GT6M`, `M4_SHORTAGE_ANTICIPATED_LE6M_5D`,
  `M4_SHORTAGE_UNANTICIPATED_5D`, `M4_SHORTAGE_UPDATE_2D`, `M4_SHORTAGE_END_2D`,
  `M4_DISCONTINUATION_GT12M`, `M4_DISCONTINUATION_LE12M_5D` admettent `entity_state` en plus de
  `manual_with_document` (**version 2**). Le moteur de M0 exige pour `manual_with_document` une
  signature `approved` (`ref` = identifiant de signature), que l'affichage HPS n'a pas : sans ce
  changement, la preuve échouait même avec une pièce jointe valide. Calcul, jour 0 et registre
  04 §2 inchangés. Une échéance planifiée avant ce changement garde son instantané (version 1) :
  sa preuve d'affichage est refusée par une erreur typée (`VALIDATION`), à déroger ou replanifier.

Une pénurie passe ainsi `confirmed` → `posted_actual` → `resolved` (test d'acceptation
`@REQ-M4-023 @REQ-M4-025`, `penuries.feature`).

## 3. Outils de démarrage local

`devServiceToken` émet le rôle propre du compte. `demo-enrich-items.ts` soumet le rapport
initial (24 h) du rappel de démonstration à M6 (mode paquet : aucun envoi, ni réel ni au
simulateur, le canal courriel de Santé Canada n'ayant pas de bac à sable) et crée une pénurie
publiée puis résolue ; les limites correspondantes sont retirées de `docs/DEMARRAGE_LOCAL.md`.
