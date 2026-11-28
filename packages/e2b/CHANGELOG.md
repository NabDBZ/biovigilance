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
