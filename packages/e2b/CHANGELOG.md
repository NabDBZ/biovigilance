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
