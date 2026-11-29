# Démonstration D2 — Premier cas grave déclaré en E2B de bout en bout (bac à sable)

> Jalon `03_plan_agents.md` §11, D2. Exécutée le 2026-11-29 sur l'**API HTTP** de M1 et M6
> (contrôleurs réels, garde des permissions et filtre d'erreurs de la coquille) assemblée sur les
> **simulacres de plateforme** (`@biovigil/testing`), avec le **simulateur M6** (AS2 signé et
> chiffré, MDN, ACK E2B) sur la boucle locale. Aucune transmission réelle ; données **100 %
> synthétiques** ; MedDRA : fichiers fictifs « SYNTHETIC — NOT MedDRA » (codes 19999xxx).

## Résultat

| # | Étape | Acteur (compte synthétique) | Résultat |
|---|---|---|---|
| 1 | Formulaire d'effet indésirable (`POST /m1/intakes/internal-form`) | `employee` | ✅ `BIO-INT-2027-000001`, texte libre chiffré |
| 2 | Validité et jour 0 (`POST /m1/intakes/{id}/validity`) | `pv_specialist` | ✅ `valid`, jour 0 = 2027-03-04 (connaissance par Biomed) |
| 3 | Création du cas (`POST /m1/intakes/{id}/link`) | `pv_specialist` | ✅ `BIO-ICSR-2027-000001`, C.1.1 `CA-BIOMED-2027000001` |
| 4 | Codage MedDRA (`POST /m1/meddra/versions`, `GET /m1/meddra/search`) | `admin_system`, `pv_specialist` | ✅ LLT 19999001 « SYNTH Drowsiness » → PT, SOC primaire |
| 5 | Triage « grave, canadien » (`POST …/triage`) | `medical_reviewer` | ✅ décision HC déclarable |
| 6 | Échéance `M1_HC_SERIOUS_DOMESTIC_ADR_15D` | système | ✅ échéance 2027-03-19 23 h 59 HE (15 jours civils) |
| 7 | Revue `reviewed` et approbation `approved` (`POST …/sign-challenge`, `…/sign`) | `medical_reviewer`, `pv_head` | ✅ OIDC frais (MFA simulée), version verrouillée et hachée |
| 8 | XML E2B (`POST …/messages`) | `pv_specialist` | ✅ R3 valide : XSD de test + règles ICH et Santé Canada ; déclarant et initiales en `MSK` |
| 9 | Signature `submitted` + `POST /m6/submissions` (`POST /m1/messages/{id}/submit`) | `pv_head` → compte de service `svc_m1_icsr` | ✅ soumission idempotente, échéance amont transmise (INT-02, INT-04) |
| 10 | Canal CVP vers le simulateur | travailleur (file M6) | ✅ AS2 signé et chiffré, MDN synchrone |
| 11 | ACK AA | simulateur → `/m6/inbound/as2` | ✅ `submission.e2b.ack_received` → M1 rapproche le message |
| 12 | `markMet` | M1 | ✅ échéance `met`, `metAt` = 2027-03-05 14:00:05 UTC = réception officielle (INT-03) |

Traces : `trace.json` (appels HTTP et statuts, sans PII) et `message-e2b-r3.xml` (message transmis
au simulateur, sans PII).

Variantes couvertes par `apps/api/tests/acceptance/m1/soumission-e2b.acceptance.test.ts` : ACK AE et
AR (tâche critique `pv_head`, échéance de nouvel envoi plafonnée, message remplacé), message
invalide (identifiants BGRPC absents : `validation_failed`, aucune signature possible), profil R2 par
défaut (QO-01).

## Sur la pile réelle (2026-11-29, décision 2026-11-29b)

`apps/api/tests/acceptance/m1/d2-pile-reelle.acceptance.test.ts` rejoue les 12 étapes contre
l'API assemblée par `assembleApi` (même chemin que `main.ts`) : base PostgreSQL jetable migrée,
jeux `seed/synthetic` et `seed/synthetic-cross`, piste d'audit chaînée, bus à outbox avec relais
unique et file `m1` consommée par l'API, stockage WORM local, **signatures réelles**
(`PrismaEsignService`, réauthentification chez l'émetteur OIDC de développement, MFA simulée),
dépôts PostgreSQL de M1 et M6, processeur des transmissions de M6, simulateur M6 (AS2). Résultat :
message `ack_accepted`, cas `acknowledged`, échéance `M1_HC_SERIOUS_DOMESTIC_ADR_15D` `met` avec
`metAt` = `Submission.hcOfficialReceiptAt`.

```bash
bash tools/dev/services.sh && pnpm install && pnpm build
TEST_DATABASE_URL=postgresql://biovigil:biovigil@localhost:5432/biovigil REDIS_URL=redis://localhost:6379 \
  pnpm --filter @biovigil/api exec vitest run tests/acceptance/m1/d2-pile-reelle.acceptance.test.ts
# pile locale complète (API, travailleur, web, simulateur) :
node tests/e2e-cross/harness/start.mjs
```

## Rejouer

```bash
bash tools/dev/services.sh && pnpm install
pnpm turbo run build --filter=@biovigil/api^...
pnpm --filter @biovigil/api exec vitest run tests/acceptance/m1/d2-bout-en-bout.acceptance.test.ts
# Traces régénérées :
D2_TRACE_DIR=$PWD/docs/demos/D2 pnpm --filter @biovigil/api exec vitest run \
  tests/acceptance/m1/d2-bout-en-bout.acceptance.test.ts
```

## Limites (à lever avant une D2 sur la pile complète)

1. ~~M1 et M6 ne sont pas montés dans l'API réelle~~ (levé : `modules/m1.ts`, `modules/m6.ts`) (`apps/api/src/modules/`) : les services de
   plateforme dont ils dépendent (signatures, échéances, tâches, PII, exécuteur de transactions) ne
   sont pas exposés aux modules métier, et les abonnements de M1/M6 (handlers dans l'API) ne sont
   pas répartis par le travailleur. Demande `docs/contract-requests/2026-11-29-int-api-montage-m1-m6.md`.
2. ~~Aucune capture d'écran~~ (levé : écrans M1-20/M1-36, captures dans `ecrans/`). Les captures
   sont prises contre l'API de M1 **simulée** (gestionnaires MSW de `apps/web/tests/m1/handlers.ts`,
   données synthétiques), pas contre la pile réelle : le harnais utilise des ports fixes (3000,
   4000, 4080) et la base `biovigil_dev`, partagés entre agents. Régénération :
   `CAPTURE_SCREENSHOTS=1 E2E_PORT=<port> MOCK_API_PORT=<port> pnpm --filter @biovigil/web test:e2e d2-screenshots`.
3. L'ACK est conservé par M6 sous sa forme AS2 chiffrée : M1 retient le code et la réception
   officielle de l'événement (demande `2026-11-29-m1-m6-ack-payload.md`).
4. XSD de **test** (`BIOVIGIL-TEST-ONLY-minimal-icsr.xsd`) : la XSD ICH officielle et le profil du
   BGRPC (QO-01) restent à obtenir ; identifiants N.1.3/N.1.4 synthétiques (`BIOMED-SYNTH`,
   `HC-CVP-SIM`).
5. Dépôts Prisma de M1 (`IcsrRepository`, `meddra_*`) non livrés : la démo tourne sur les dépôts en
   mémoire (mêmes invariants que la base).

## Captures du parcours (FR, densité 2)

| Étape | Capture |
|---|---|
| Réception (formulaire interne, boîte PV avec compte à rebours) | `ecrans/01-reception.png` |
| Liste des cas (échéance, responsable, prochaine action) | `ecrans/02-liste-des-cas.png` |
| Fiche du cas (bandeau, PII masquées, démasquage par motif) | `ecrans/03-fiche-du-cas.png` |
| Codage MedDRA (LLT non courant signalé) | `ecrans/04-codage-meddra.png` |
| Triage | `ecrans/05-triage.png` |
| Récit FR/EN | `ecrans/06-recit.png` |
| Causalité (matrice OMS-UMC) | `ecrans/07-causalite.png` |
| Revue et signature (réauthentification) | `ecrans/08-revue-et-signature.png` |
| Envoi E2B | `ecrans/09-envoi-e2b.png` |
| Signature `submitted` et soumission | `ecrans/10-signature-soumission.png` |
| Suivi des accusés (AA) | `ecrans/11-accuses.png` |
