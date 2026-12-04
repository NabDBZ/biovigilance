# Journal des modifications — @biovigil/tools-traceability

## Non publié

### [IA L8] Exigences `REQ-IA-NNN` (fonction transverse IA-01)

- Codes `REQ-IA-NNN` reconnus par l'analyseur, le collecteur de tests et la barrière ; module `ia` dans `DEFAULT_SCOPE`.
- Specs lues : `docs/specs/modules/M<n>_*.md` et `docs/specs/ia/IA-NN_*.md` (`SPEC_PATH_RE`). Pour une spec IA, la section des exigences est `## 2.` ou toute section `## <n>. Exigences…` (IA-01 §13) ; un code d'un autre module reste une erreur de spec dans les deux sens.
- `moduleOfCode` (`REQ-M4-001` → `m4`, `REQ-IA-001` → `ia`) ; chemin de la spec abrégé (`ia/IA-01_….md`) dans le rapport Markdown.

### [M8-01] M8 dans le périmètre

- `DEFAULT_SCOPE` couvre M0 à M8 (spec M8 v0.2 en vigueur, 2026-11-29) ; `DEFAULT_EXCLUDED` est vide.

## 0.1.0 — 2026-11-29

### [M7-05] Analyseur de REQ

- `parseSpecRequirements` : lit les tableaux de la section 2 des specs (en-tête `REQ` ou `ID`, plusieurs tableaux par section), normalise le statut (`confirmé…` et « exigence interne » → `confirmed`, « à confirmer » → `to_confirm`, code barré ou « retiré » → `withdrawn`), reprend la source « idem », gère les barres échappées et signale les specs mal formées (doublon, code d'un autre module, nombre de cellules, ligne hors tableau).
- `diffRequirements` : ajouts, changements, retraits explicites, disparitions sans retrait.
- `gitBlobHash` : empreinte git d'une spec (identique à `git hash-object`).

### [M7-06] Collecteur de tests

- Gherkin : étiquettes `@REQ-…` du scénario et de la fonctionnalité (les commentaires ne comptent pas).
- Vitest et Playwright : codes `REQ-…` (formes `@REQ-…`, `[REQ-…]`) dans le titre d'un `describe`, `it` ou `test`, avec leurs modificateurs (`.skip`, `.skipIf(…)`, `.each(…)`, etc.).
- JUnit XML : résultats par cas et rapprochement exact (même fichier, titre identique à un segment du nom).

### [M7-07] Matrice et barrière CI

- Matrice REQ ↔ spec (empreinte) ↔ tests ↔ résultats : `docs/validation/traceability/matrix.json` (déterministe), `matrix.csv` et rapport `docs/validation/matrice.md`.
- Barrière CI (`generate`) : échec si un REQ confirmé n'a aucun test, si un test cite un REQ inconnu, si un REQ disparaît sans retrait, si une spec est mal formée, ou si un test d'un REQ confirmé échoue (JUnit fourni). Le fichier machine n'est pas réécrit quand la barrière échoue.
- Registre des dérogations transitoires (`derogations.json`, cliquet) : REQ sans test au rapport initial ; une dérogation devenue inutile fait échouer la CI (`--prune-derogations` la retire) ; `--strict` (barrière de déploiement) les ignore.
- `deploy-gate` : interroge `GET /api/v1/m7/releases/:id/gate` et refuse le déploiement en cas de doute.
- Corpus de référence (`test/fixtures/repo`) avec résultat attendu figé : OQ du générateur (M7 §12).
- Écart : le rendu DOCX/PDF-A signé de la matrice passe par M0 `documents` (API M7 `/releases/:id/traceability`), pas par l'outil.
