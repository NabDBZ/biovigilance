# Changelog — @biovigil/e2b

Toutes les données de test et fixtures sont SYNTHETIC (aucun patient ni déclarant réel).

## M1-05 — Modèle canonique et listes de codes (2026-11-28)

- Modèle canonique Zod E2B(R3) : lot N.1, message N.2.r, sections C, D, E, F, G, H et ACK
  (`src/model/**`), avec nullFlavor, horodatages HL7 TS (dates partielles, fuseau requis avec
  l'heure), MedDRA (version + LLT 8 chiffres) et quantités UCUM.
- Choix de minimisation : D.1.1.x (numéros de dossier) n'est pas modélisé (non transmis par
  défaut, §10.1).
- Listes de codes intégrées (`src/codelists/builtin.ts`) : valeurs de la spec M1 (`spec-M1`) ou
  connues mais **non vérifiées** (`unverified`) ; aucune n'est marquée `verified` avant le chargement
  du package ICH. Chargeur CSV normalisé `list_id,code,label` (`loadCodeListsCsv`).
- Script `scripts/fetch-ich-package.ts` (téléchargement depuis ich.org seulement, extraction,
  sommes SHA-256 figées dans `ich-package/manifest.json`, mode `--verify`).
- **Blocage** : le site de l'ICH (ich.org, admin.ich.org, database.ich.org) est refusé par le proxy
  réseau de l'environnement de construction (2026-11-28) ; le manifeste reste `not-fetched`.
- REQ : REQ-M1-024, REQ-M1-037 (C.1.1), REQ-M1-038 (traçabilité du package).

## M1-06 — Sérialiseur R3 : enveloppe, sections C et D (2026-11-28)

- Arbre XML minimal déterministe (`src/xml/builder.ts`) et analyseur sûr (`src/xml/parser.ts`,
  `@xmldom/xmldom` 0.9.12, entités refusées, erreurs sans contenu du document).
- Lot `MCCI_IN200100UV01` (N.1), message `PORR_IN049016UV` (N.2.r), `investigationEvent`,
  section C (C.1 à C.5) et D (D.1 à D.10) ; nullFlavor (MSK, UNK…) ; HL7 TS avec fuseau
  (`src/time.ts`).
- Racines d'OID, systèmes et codes d'observation HL7 regroupés dans `src/r3/hl7.ts`, marqués
  **non vérifiés** (`HL7_MAPPING_STATUS = 'unverified-pending-ich-package'`) : à confronter à
  l'IG v5.03 et à la XSD officielle dès réception du package ICH.
- Dépendances : `@xmldom/xmldom` 0.9.12, `xmllint-wasm` 5.3.0 (utilisé par M1-08).
- REQ : REQ-M1-037 (un ICSR par message, C.2.r.5 unique, C.1.1).

## M1-07 — Sérialiseur R3 : sections E, F, G, H (2026-11-28)

- Réactions (E.i) : terme du déclarant mot pour mot avec sa langue, traduction, LLT versionné,
  critères de gravité par réaction (`true` ou nullFlavor `NI`), issue, pays, durée.
- Examens (F.r) en organizer ; produits (G.k) : substances, DIN/pays/titulaire, posologies
  (SXPR_TS : période + intervalle), lot, forme et voie (texte libre par défaut, EDQM désactivé :
  Q-12), dose cumulée, gestation, indications, mesure prise, G.k.10.r, G.k.11 ; matrice G.k.9.i
  (délais d'apparition, réadministration, causalité par source) en `causalityAssessment`.
- Récit : H.1 dans `investigationEvent/text`, H.2, H.3.r, H.4, H.5.r (résumé en français, QO-08).
- `serializeR3(batch)` : validation Zod puis XML déterministe.
- REQ : REQ-M1-021, REQ-M1-024, REQ-M1-037.

## M1-08 — Validateur (2026-11-28)

- Rapport `{ ruleId, path, severity, message }` sans PII (`src/validation/report.ts`).
- XSD : interface `XsdProvider` ; `FileSystemXsdProvider` (sommes SHA-256 vérifiées contre
  `ich-package/manifest.json`, officiel seulement si le manifeste est `fetched`) ;
  `ichXsdProvider()` (schémas officiels, absent tant que le package n'est pas récupéré) ;
  validation par `xmllint-wasm` 5.3.0 avec masquage des valeurs citées par libxml2.
- **Schéma de test** `schemas/test-only/BIOVIGIL-TEST-ONLY-minimal-icsr.xsd` : écrit par BioVigil,
  NON officiel, ne contrôle que l'enveloppe ; tout rapport qui l'utilise porte l'avertissement
  `XSD-NOT-OFFICIAL`. Les instances de référence ICH (Appendix I(D)) ne sont pas testées : test
  conditionnel, ignoré tant que le package est absent (blocage réseau).
- Règles métier `BV-*` (catalogue `RULES`, base REQ citée) : C.1.1, C.2.r.5 unique, C.1.11.2,
  C.1.9.1, C.1.6.1, C.5 si étude, C.1.4/C.1.5, patient identifiable, références G.k.9.i, produit
  suspect, causalité des cas sollicités, H.1 non vide et sans nom ni coordonnée, listes de codes,
  version MedDRA active, C.1.8.1/C.1.8.2 inchangés en retransmission. Les identifiants des règles
  officielles de l'IG seront mis en correspondance à la réception du package.
- `generateAndValidateR3` : aucun XML n'est produit si une règle bloquante échoue.
- 32 cas négatifs rejetés.
- REQ : REQ-M1-006, REQ-M1-008, REQ-M1-020, REQ-M1-037, REQ-M1-038, REQ-M1-040.

## M1-09 — Profil Santé Canada et sérialiseur R2 (2026-11-28)

- Configuration `src/regions/hc/config.ts` (variables d'environnement, valeurs prudentes) :
  `HC_CV_FORMAT = R2`, `HC_REGIONAL_PROFILE = hc-cv-r2@draft`,
  `TRANSMIT_REPORTER_IDENTITY_TO_HC = false` (MSK), `TRANSMIT_PATIENT_DOB_TO_HC = false`,
  `FLAG_LIT_ATTACH = false`, `HC_CV_ATTACHMENTS_ALLOWED = false`, `HC_EDQM_TERMS_ENABLED = false`,
  `HC_REQUIRE_FR_SUMMARY = true` ; `HC_CV_SENDER_ID` / `HC_CV_RECEIVER_ID` sans défaut (BGRPC).
- `applyHcProfile` (minimisation Loi 25), règles `HC-001` à `HC-005`, `buildHcMessage` (R2 ou R3
  selon `HC_CV_FORMAT` ; génération bloquée sans identifiants BGRPC).
- Sérialiseur R2 `ichicsr` (`src/r2/serializer`) et projection R3 → R2 (`src/r2/mapping.ts`,
  statut **à confirmer**) : gravité, confirmation médicale et pays regroupés au niveau du cas ;
  issue 0 → 6 ; mesure 0 → 5, 9 → 6 ; âge UCUM → 800-805 ; rôle 4 → 2 + texte ; G.k.10.r en
  texte ; une entrée `drug` par posologie ; avertissements `R2-CONV-*` pour chaque perte.
- Validation DTD par le binaire système `xmllint --dtdvalid --nonet` (`xmllint-wasm` n'inclut pas
  la validation DTD) ; DTD de **test** `schemas/test-only/BIOVIGIL-TEST-ONLY-minimal-ichicsr.dtd`
  (NON officielle, noms d'éléments seulement). La DTD ICH ICSR 2.1 n'a pas pu être obtenue.
- REQ : REQ-M1-019, REQ-M1-037 ; QO-01, QO-02, QO-07, QO-08, QO-10.

## M1-10 — Analyseurs R3 et R2 (2026-11-28)

- `parseR3` (HL7 v3 → canonique) et `parseR2` (`ichicsr` → canonique), tolérants aux nullFlavor ;
  erreurs de structure rapportées en `BV-SCHEMA` / `PARSE-R*`, sans contenu du document.
- Forme canonique de comparaison `normalizeBatch` / `normalizeIcsr` (G.k.9.i triées par réaction).
- Aller-retour vérifié : `parseR3(serializeR3(x)) ≡ x` et `parseR2(serializeR2(x)) ≡ projectToR2(x)`.
- Projection R2 complétée : téléphone du déclarant et D.7.3 retirés (sans équivalent connu en R2).
- Couverture : les fichiers `index.ts` porteurs de logique sont désormais inclus dans la mesure.
- REQ : REQ-M1-037 (tolérance des fichiers partenaires), validation §12 point 4 (aller-retour).

## M1-11 — ACK et fixtures synthétiques (2026-11-28)

- `src/ack` : génération et analyse des ACK R3 (`MCCI_IN200101UV01`) et R2 (`ichicsrack`, codes
  01/02/03 → AA/AE/AR et 01/02 → CA/CR, **non vérifiés**), rapprochement `reconcileAck`
  (AR → `ack_rejected` ; CR → `ack_error` ; CA → `ack_accepted` ; message non confirmé sous AE →
  `ack_error`, valeur prudente ; ACK et entrées orphelins signalés).
- `fixtures/synthetic/` : 10 cas R3, 1 cas partenaire R2, 3 ACK, chacun avec son
  `*.canonical.json`, et `README.md` (REQ couverts). Instances « golden » régénérables
  (`UPDATE_FIXTURES=1`), formatées comme `pnpm format`. Codes MedDRA **fictifs** (19999xxx) ;
  les données de test existantes ont été converties à ces codes fictifs.
- Dépendance de développement : `prettier` 3.6.2 (formatage des fixtures générées).
- REQ : REQ-M1-039 (et REQ des fixtures, voir README).

## M1-12 — Modèle CIOMS I (2026-11-28)

- `toCiomsForm(icsr, 'fr' | 'en')` : correspondance canonique → champs CIOMS I 1 à 25 (cases 8-12
  structurées), gabarits de libellés FR/EN (`CIOMS_TEMPLATES`, **à valider** contre le
  formulaire officiel) et aperçu texte `renderCiomsText`. Le rendu PDF/A et DOCX relève de M1-30
  (M0 documents).
- Champs 20 et 21 dérivés (G.k.8 + E.i.7, G.k.9.i.4) ; cases « anomalie congénitale » et « autre
  condition médicalement importante » ajoutées par prudence (REQ-M1-004, Q-03) ; 24c = C.1.5.
- REQ : REQ-M1-022, REQ-M1-029 (fiches d'observation CIOMS).
