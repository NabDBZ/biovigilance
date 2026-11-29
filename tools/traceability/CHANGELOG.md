# Journal des modifications — @biovigil/tools-traceability

## 0.1.0 — 2026-11-29

### [M7-05] Analyseur de REQ

- `parseSpecRequirements` : lit les tableaux de la section 2 des specs (en-tête `REQ` ou `ID`, plusieurs tableaux par section), normalise le statut (`confirmé…` et « exigence interne » → `confirmed`, « à confirmer » → `to_confirm`, code barré ou « retiré » → `withdrawn`), reprend la source « idem », gère les barres échappées et signale les specs mal formées (doublon, code d'un autre module, nombre de cellules, ligne hors tableau).
- `diffRequirements` : ajouts, changements, retraits explicites, disparitions sans retrait.
- `gitBlobHash` : empreinte git d'une spec (identique à `git hash-object`).

### [M7-06] Collecteur de tests

- Gherkin : étiquettes `@REQ-…` du scénario et de la fonctionnalité (les commentaires ne comptent pas).
- Vitest et Playwright : codes `REQ-…` (formes `@REQ-…`, `[REQ-…]`) dans le titre d'un `describe`, `it` ou `test`, avec leurs modificateurs (`.skip`, `.skipIf(…)`, `.each(…)`, etc.).
- JUnit XML : résultats par cas et rapprochement exact (même fichier, titre identique à un segment du nom).
