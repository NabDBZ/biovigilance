# Demande de contrat — M1 : MedDRA, réception, récit, causalité (lots M1-13, 14, 15, 23, 24)

Émetteur : agent M1 (couloir C, démo D2). Modules impactés : M0 (contrats, manifeste, migrations),
intégration `apps/api`. Aucun fichier socle n'a été modifié par ces lots.

## 1. Routes à ajouter au catalogue `M1_ROUTES` (`packages/contracts/src/m1/routes.ts`)

| Méthode | Chemin | Permission | Corps / sortie (schéma livré dans `apps/api/src/m1-icsr`) |
|---|---|---|---|
| GET | `/meddra/versions` | `m1.meddra.read` | `meddraVersionViewSchema[]` |
| GET | `/meddra/llt/{code}/hierarchy` | `m1.meddra.read` | codage + chemins HLT/HLGT/SOC (`MeddraHierarchyPath`) |
| GET | `/meddra/versions/{version}/impact` | `m1.meddra.read` | `MeddraImpactReport` (sans PII) |
| POST | `/cases/{id}/meddra-recode` | `m1.case.code` | `MeddraRecodeResult` |
| POST | `/intakes/internal-form` | `m1.intake.submit` | `internalAeFormSchema` → `intakeCreatedSchema` |
| POST | `/intakes/phone` | `m1.intake.import` | `phoneIntakeSchema` → `intakeCreatedSchema` |
| POST | `/intakes/email` | `m1.intake.import` | `emailIntakeSchema` → `intakeCreatedSchema` |
| POST | `/intakes/mailbox/poll` | `m1.intake.import` (compte de service du travailleur) | `MailboxPollReport` |
| PUT | `/cases/{id}/versions/{v}/narrative` | `m1.case.edit` | `narrativeSaveSchema` |
| GET | `/cases/{id}/narrative/history` | `m1.case.read` | `NarrativeHistoryEntry[]` |
| GET | `/cases/{id}/versions/{v}/causality` | `m1.case.read` | `CausalityMatrix` |
| POST | `/cases/{id}/versions/{v}/causality/proposal` | `m1.assessment.propose` | `causalityAssessBodySchema` → `CausalityMatrix` |

Et : étendre `causalityPutBodySchema` (champs facultatifs `whoUmc`, `naranjoAnswers`,
`reasonablePossibility` facultatif, `method` par défaut `who_umc`, `reason`) ; la réponse de
`PUT …/causality` devient la matrice. Les schémas Zod livrés (`intake/forms.ts`,
`causality/causality.service.ts`, `narrative/narrative.service.ts`) peuvent être déplacés tels
quels dans `packages/contracts/src/m1/`.

## 2. Manifeste M1 : types de tâches

`m1.mailbox_read_failed` (critique, `pv_head`, lecture de la boîte PV en échec depuis plus de
30 min) ; `m1.intake_missing_criteria` (déjà utilisé par M1-17) n'est pas non plus déclaré.

## 3. Base de données (migration M1 hors de ces lots)

- `icsr_intake_ingest_ledger` (`fingerprint` SHA-256 unique, `intake_id` → `icsr_intake`,
  `created_at`) : idempotence de la relève de la boîte PV (port `IntakeIngestLedger`).
- Pièces jointes multiples d'un intake : `IcsrIntake` ne porte que `rawAttachmentId` ; lien
  `Attachment` → intake à prévoir (table de liaison M1 ou entité de rattachement M0).
- Dépôt SQL MedDRA (`meddra_*`, migration M1-04 existante) et listes d'`IcsrRepository`
  (`listIntakes` pour la boîte de réception `GET /intakes`, cas ouverts et RSI actives pour
  `RepositoryMeddraUsageSource`) : implémentation Prisma à l'intégration.

## 4. Questions ouvertes liées

- QO-54 / P-04 : la disposition des fichiers ASCII MSSO n'est pas décrite par la spec (§11) ; le
  chargeur suit la documentation de distribution MSSO, à confirmer sur les fichiers réels
  (encodage du français notamment).
- QO-09 : délai de bascule `M1_MEDDRA_UPVERSION` (60 j, valeur prudente du registre) inchangé.
