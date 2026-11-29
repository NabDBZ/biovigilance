# Journal des modifications — M6 Soumissions (`apps/api/src/m6-submissions`)

## Non publié

### Décision 2026-11-29-m4-routes-ajoutees §5 (lot M4-23)

- Assembleur : paquet **sans dossier** pour les canaux qui n'en ont pas (`email`, `fax`, `mail`,
  `portal` ; `M6_DOSSIERLESS_CHANNELS`), dossier de tête `sub-<id de la soumission>` ; un paquet
  eCTD ou un canal CESG sans dossier reste refusé (`DOSSIER_NOT_FOUND`).
- `HC_SHORTAGES` admet `email` en repli (QO-45 ; `M6_CHANNELS_BY_AUTHORITY`).
- Compte de service de M4 : `core.deadline.read` (lecture de l'échéance amont avec le contexte de
  l'appelant), accordé dans le jeu `seed/synthetic-cross` (`svc_m4_supply`).

### [M6-12] File d'envoi

- `TransmissionService` (§3.3) : mise en file d'un paquet `signed` (`POST /packages/{id}/transmit`)
  idempotente (clé `submissionId:packageVersion:channel`), contrôle d'intégrité avant la mise en
  file et avant chaque envoi (manifeste scellé + SHA-256 de la charge utile ; refus audité,
  `m6.errors.hash_mismatch`, REQ-M6-037), refus CESG au-delà de 10 Go avec proposition
  `physical_media` (REQ-M6-012) ; une seule transmission **en vol** par dossier, la suivante
  reste `queued` (REQ-M6-010) ; reprises limitées au transport avant réception (3 au plus :
  1, 4, 16 min ; même clé, même paquet), jamais après le MDN ; `checkOverdue` : tâches
  « ESG Help Desk » (MDN) et « écrire au CESG » (ACK HC), **aucun renvoi** (REQ-M6-011) ;
  barrière levée ou bac à sable local seulement, sinon bascule en mode paquet
  (`manual_pending` + tâche) ; annulation motivée.
- `TransmissionsController` : `POST /packages/{id}/transmit`, `GET /transmissions/{id}`,
  `POST /transmissions/{id}/cancel`. Le bac à sable n'est pas exposé par l'API.
- Options du module (`validateM6Options`) : bac à sable désactivé par défaut, boucle locale
  seulement, refusé si `NODE_ENV=production`.

### [M6-04] Démarches externes, barrière du mode direct, demande de soumission

- `EnrollmentService` : registre des démarches externes (`PUT /enrollments/{kind}`, preuves
  exigées pour `test_passed`/`production`, audit, `submission.enrollment.status_changed`) ;
  barrière du mode direct (`evaluateGate`) ; demande RA du mode direct refusée tant que la
  barrière tient (`DIRECT_MODE_BLOCKED`, clé du premier motif, ex.
  `m6.errors.enrollment_not_production` ; refus audité) ; co-approbation QA signée ; données de
  départ idempotentes (démarches `not_started`, canaux `package` désactivés **sans URL**).
- `SubmissionService` — `POST /api/v1/m6/submissions` (INT-02) : comptes de service du module
  source seulement (rôle `svc_<module>_…`, M0-15) ; un utilisateur `regulatory_affairs` ne peut
  demander que pour `sourceModule = m6` ; idempotent sur `sourceModule` + `sourceRef` (condensé du
  corps canonique : relecture `200`, contenu différent `IDEMPOTENCY_CONFLICT`) ; versions figées,
  échéance amont du module source et non close, dossier existant, signature `submitted` M1
  vérifiée (INT-04) ; canal par défaut (CESG → USP ; `HC_CV` → `CVP_AS2` si TPMO en production,
  sinon télécopieur, REQ-M6-024) ; **mode paquet seul actif** ; tâche « Demander un numéro de
  dossier » (REQ-M6-016) ; `submission.request.received`.
- Dépôts : `InMemoryM6Store` (mêmes invariants que la migration) et `PrismaM6Store`.
- Module Nest `M6SubmissionsModule.forRoot({ platform, store })` (non monté dans `main.ts`).
- Écart : `M6_CUTOFF_RISK` n'est pas encore planifiée à la demande (lot M6-22).
