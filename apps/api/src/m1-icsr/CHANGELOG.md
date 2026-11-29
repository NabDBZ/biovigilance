# Journal des modifications — M1 Cas individuels (ICSR)

Module M1 : `apps/api/src/m1-icsr/**`, `packages/db/schema/m1-icsr.prisma` et migrations `*_m1_*`.

## [M1-03] Prisma : entités cliniques + PII — 2026-11-29

### Ajouté

- `m1-icsr.prisma` (section clinique) : `IcsrReporter`, `IcsrPatient`, `IcsrMedicalHistory`,
  `IcsrPastDrug`, `IcsrDeathCause`, `IcsrProduct`, `IcsrDosage`, `IcsrIndication`, `IcsrReaction`,
  `IcsrTest`, `IcsrCausality`, `IcsrNarrative`, `IcsrLiteratureRef`, `IcsrStudy`,
  `IcsrAttachmentLink`, `IcsrCaseFlag` et leurs énumérations.
- Migration `20261129001737_m1_03_clinical` : clés `_xfk` vers `product_presentations`, `products`,
  `users`, `document_versions`, `attachments` ; contrôles (E.i.3.2, G.k.10.r ∈ 1..11, dates partielles,
  codes MedDRA, sources de causalité, H.1 non vide) ; C.2.r.5 au plus une fois par version (déclencheur,
  REQ-M1-037) ; déclencheur `icsr_version_child_guard` sur les 16 tables (INSERT, UPDATE, DELETE refusés
  sous une version verrouillée, petits-enfants compris) ; TRUNCATE interdit.
- `apps/api/src/m1-icsr/crypto/**` : champs PII et masques, index aveugles normalisés (initiales, date
  de naissance, nom du déclarant), codec `IcsrPiiCodec` sur l'interface `PiiCrypto` des contrats
  (portée de chiffrement = le cas, pour la copie à l'écriture et l'effacement cryptographique).
- Tests : aller-retour de chiffrement, canari PII (colonnes stockées, audit), immuabilité en base.
- Paquet de test local `apps/api-m1-harness` (compile, contrôle et teste `apps/api/src/m1-icsr` et
  `apps/api/tests/acceptance/m1` tant que `apps/api` n'est pas sur `main`).

### Écarts avec la spec

- `IcsrPatient.parent` est en `Bytes` (PII chiffrée, `piiPaths` du manifeste) au lieu de `Json` ;
  ajout de `IcsrPatient.hasRecordNumber` (présence d'un numéro D.1.1.x, descripteur structuré non PII).
- `IcsrExpectedness` relève du lot M1-04 (référence à la RSI).

## [M1-02] Prisma : intake, cas, version — 2026-11-29

### Ajouté

- `packages/db/schema/m1-icsr.prisma` (section cœur) : énumérations `IntakeChannel`, `IntakeStatus`,
  `CaseStatus`, `VersionKind`, `VersionStatus`, `ReportType`, `SourceNature`, `SpecialSituation` ;
  modèles `IcsrIntake`, `IcsrCase`, `IcsrCaseVersion` (§5 de la spec).
- Migration `20261129001301_m1_02_core` (générée par `prisma migrate dev --create-only`, puis SQL brut) :
  - clés étrangères vers `core` (`users`, `organizations`, `attachments`, `partners`, `signatures`),
    suffixe `_xfk` (demande `2026-11-29-m1-tests-schema-db.md`) ;
  - contrôles : formats `BIO-INT-AAAA-NNNNNN`, `BIO-ICSR-AAAA-NNNNNN`, C.1.1 `CA-BIOMED-NNNNNNNNNN`
    (REQ-M1-037), `day0_at IS NULL ⇔ kind = 'amendment'` (REQ-M1-015), intake valide ⇒ jour 0,
    verrouillage ⇒ instantané haché, annulation ⇒ motif C.1.11.2 ;
  - immuabilité : `icsr_case_version_immutable` refuse tout UPDATE d'une version verrouillée et tout
    DELETE ; fonction `icsr_assert_version_unlocked(uuid)` réutilisée par les tables rattachées ;
  - aucune suppression physique : déclencheurs `biovigil_forbid_modification` (DELETE, TRUNCATE) et
    `REVOKE DELETE, TRUNCATE` à `biovigil_app` sur les tables racines.
- Tests PostgreSQL `packages/db/test/m1/m1-02-core.test.ts` (base jetable, migrations rejouées depuis
  `0001_core`).

### Écarts avec la spec

- `IcsrCaseNumberSequence` n'est pas créé : la numérotation passe par `biovigil_number('ICSR')` et
  `biovigil_number('INT')` de M0 (table `number_sequences`, transactionnelle, sans trou).
- Ajout de `statusReason` et `updatedAt` à `IcsrIntake`, `updatedAt` à `IcsrCase` ; `currentVersionId`
  unique et relié par une relation Prisma (référence circulaire contrôlée).
