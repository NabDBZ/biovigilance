# Démonstrations D3, D4 et D5 (INT-03)

> Jalons `03_plan_agents.md` §11, D3 à D5. Exécutées le 2026-11-29 sur la **pile réelle** :
> `apps/api/tests/acceptance/m4/d3-d5-pile-reelle.acceptance.test.ts` (exécuté par
> `pnpm --filter @biovigil/api test` quand `TEST_DATABASE_URL` et `REDIS_URL` sont définis).
> API assemblée par `assembleApi` (même chemin que `main.ts`), base PostgreSQL jetable migrée,
> jeux `seed/synthetic` et `seed/synthetic-cross` (licence RSD fictive, nœud de classement
> `QA-M4-SUPPLY`, compte de service `svc_m4_supply`), piste d'audit chaînée, bus à outbox avec
> relais unique et files par module consommées par l'API, stockage WORM local, **signatures
> réelles** (`PrismaEsignService`, réauthentification OIDC fraîche chez l'émetteur de
> développement, MFA simulée). Aucune transmission réelle ; données **100 % synthétiques**.
> Scénarios Gherkin : `tests/e2e-cross/d3-d5/`.

## D3 — Rappel de type I (✅ pile réelle)

| # | Étape | Acteur | Résultat |
|---|---|---|---|
| 1 | Import des mouvements de stock (`POST /m4/imports`, puis `…/accept`) | `regulatory_affairs`, `qa` | ✅ DIN fictif 99000001 résolu par les référentiels de M0, lot matérialisé |
| 2 | ERS (`POST /m4/hha`) et décision signée `approved` (`…/decide/challenge`, `…/decide`) | `qa` | ✅ rappel de type I créé, jour 0 = instant de la signature |
| 3 | Échéances `M4_RECALL_HC_INITIAL_24H`, `_HC_STRATEGY_72H`, `_COMMS_PRELAUNCH` | M4 | ✅ programmées à la minute |
| 4 | FRM-0356 initial (`POST /m4/recalls/{id}/hc-reports`) → `POST /m6/submissions` en processus | `qa` → `svc_m4_supply` | ✅ `HC_ROEB`, courriel, mode paquet (INT-02) |
| 5 | Paquet sans dossier, signature `submitted`, mise en file, `manual_pending`, envoi consigné | `regulatory_affairs` | ✅ M6 (décision 2026-11-29-m4-routes-ajoutees §5) |
| 6 | `submission.transmission.sent` → M4 | M4 (file `m4`) | ✅ échéance 24 h `met`, `metAt` = envoi prouvé (INT-03) |
| 7 | Stratégie 72 h | idem | ✅ `met` |
| 8 | Lettres FR et EN, avis téléphonique, lancement signé sans copie des communications | `qa` | ✅ 409 `M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY` |

Variante complète (copie prélancement transmise → `ready_to_launch` → lancement) :
`apps/api/tests/acceptance/m4/d3-m6.acceptance.test.ts` (services réels de M4 et M6 en mémoire).

## D4 — Vol de stupéfiant (✅ pile réelle, côté M4 ; ⚠️ déclenchement depuis M1)

| # | Étape | Acteur | Résultat |
|---|---|---|---|
| 1 | Incident RSD (`POST /m4/rsd/incidents`), jour 0 à la minute | `qp_rsd` | ✅ indéterminé : police 24 h et ministre 72 h programmées (prudence) |
| 2 | Qualification « vol », rapport de police | `qp_rsd` | ✅ `M4_RSD_THEFT_POLICE_24H` `met` |
| 3 | Déclaration au ministre par M6 (`HC_OCS`, courriel, paquet signé par la personne qualifiée) | `qp_rsd` | ✅ `M4_RSD_THEFT_MINISTER_72H` `met` à l'envoi consigné |

**Manque (non contourné)** : M1 ne publie pas encore `icsr.case.special_situation_flagged`
(INT-05) ; la création automatique de l'incident depuis le cas M1 est couverte en mémoire
(`rsd-incidents.acceptance.test.ts`, jalon D4) et reste `todo` sur la pile réelle.

## D5 — RSA compilé depuis M1 et M3, signé PSQ (✅ pile réelle, INT-FINAL 2026-11-30)

Cause du blocage : M2 n'était pas relié à l'API agrégée de M1 (`M2_M1_BASE_URL` absent), alors que
M1 la sert désormais (`GET /api/v1/m1/aggregate/cases`). Débloqué sans contournement :

| # | Étape | Acteur | Résultat |
|---|---|---|---|
| 1 | Date de référence (IBD, pièce téléversée) et calendrier annuel (DLP passée) | `pv_specialist` | ✅ |
| 2 | Approbation signée du calendrier (OIDC frais) | `pv_head` | ✅ rapport `BIO-ASR` créé |
| 3 | Cycle `asr_tick` (compte de service `svc_m2_safety`) | M2 | ✅ `data_locked`, échéance 70 j programmée |
| 4 | Activation signée du MedDRA fictif 29.1 ; `icsr.meddra_version.activated` → M2 | `pv_head` | ✅ |
| 5 | Compilation : API agrégée de M1 **par HTTP** (`M2_M1_BASE_URL`, jeton `svc_m2_safety`, `asOf`) et synthèse de M3 en processus | `pv_specialist` | ✅ instantané haché (`m1Query`, `literatureSummary`) |
| 6 | Document `TPL-M2-ASR-CA` (classement `PV-M2-REPORTS`), conclusion « aucun changement important » | `pv_specialist` | ✅ |
| 7 | Signatures `authored`, `reviewed` (PSQ `medical_reviewer`), `approved` (PSQ `pv_head`) | 3 rôles | ✅ |
| 8 | Rendu PDF/A (LibreOffice) → `signed` → consommateur `m2.document_status` | M0 → M2 | ✅ RSA `final`, `M2_HC_ASR_FINALIZE_70D` `met` |

Écarts corrigés pour y parvenir (pile réelle seulement) :

- `dev:all` et le banc injectent `M2_M1_BASE_URL` et `M2_SERVICE_TOKEN` ;
- nœuds de classement des documents de M2, M3 et M5 ajoutés au jeu `synthetic-cross` ;
- `@biovigil/documents` : un rôle non privilégié n'attend pas de seconde approbation pour signer
  (l'auteur `pv_specialist` était refusé `notAssignedSigner`) ;
- M2 : le consommateur déclaré `m2.document_status` n'existait pas ; le RSA restait `in_review`
  quand le PDF/A est signé de façon asynchrone ;
- M6 (D3, D4) : échéance `M6_PORTAL_PROOF` sans preuve du jour 0 et jour 0 en UTC
  (`day0_mismatch` entre 0 h et 5 h UTC) ; corrigés.

Limite : le RSA de la démo compile 0 cas (aucun cas M1 verrouillé dans la période) ; la lecture par
l'API de M1 est prouvée par `m1Query`. La transmission du RSA à M6 exige une demande de Santé
Canada (REQ-M2-005) : hors du scénario.

## Écarts constatés et corrigés par ce lot (pile réelle seulement)

- Échéances de M4 : preuve du jour 0 exigée par le moteur (`day0_evidence_required`) → note de
  jour 0 sans PII par défaut.
- Numérotation `biovigil_number` : entiers typés (`::integer`, Prisma transmet des `bigint`).
- Règles de signature des instantanés de M4 déclarées à `@biovigil/esign` (`M4_SIGNING_RULES`).
- Référentiels de M0 branchés (DIN → présentation pour les imports, substance désignée, désignations).

## Écart M6 (demande de contrat)

`2026-11-29-m6-regle-signature-paquet` : M6 ne déclare pas la règle de signature `submitted` du
paquet au montage ; le banc de D3 la déclare en attendant.
