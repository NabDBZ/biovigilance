---
'@biovigil/contracts': minor
---

[M0-45] Règles d'échéance de M0 (`src/deadlines/m0.ts`) : les 6 règles datées `CORE_*` du registre 04 §2 (lignes 5 à 10), construites par `m0Rule` depuis `RULE_CODE_REGISTRY`, `CORE_DEADLINE_RULES` et durées par défaut. Ajout compatible ; l'export (`export * from './deadlines/m0.js'` dans `src/index.ts`, ou sous-chemin) est à ajouter par l'orchestrateur.
