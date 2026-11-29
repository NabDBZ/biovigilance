# Journal des modifications — M6 Soumissions (`apps/api/src/m6-submissions`)

## Non publié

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
