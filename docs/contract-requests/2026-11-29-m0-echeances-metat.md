# Demande de contrat — M0 : instant de la preuve dans `markMet`, export des règles `CORE_*`

- **Demandeur** : M0-45 (service d'échéances), 2026-11-29.
- **Propriétaire** : M0 (`packages/contracts/src/deadlines.ts`, `src/index.ts`).

## 1. `DeadlineMetEvidence.metAt`

### Besoin
INT-03 (`01_architecture.md` §5) : `metAt` = réception officielle par Santé Canada (`hcOfficialReceiptAt`), ou l'horodatage prouvé de l'envoi pour un canal sans accusé. Le module propriétaire appelle `markMet` **après** la réception de `submission.receipt.confirmed` : l'instant d'appel n'est pas l'instant de la preuve. Le contrat `DeadlineMetEvidence = { kind, ref, documentId? }` ne permet pas de le transmettre.

### Proposition
```ts
export interface DeadlineMetEvidence {
  kind: DeadlineEvidenceKind;
  ref: string;
  documentId?: UUID;
  /** Instant de la preuve (INT-03) ; défaut : instant de l'appel. Refusé s'il est futur. */
  metAt?: IsoInstant;
}
```
Ajout facultatif, compatible (version mineure). `@biovigil/deadlines` l'accepte déjà (`MarkMetEvidence`).

## 2. Export de `src/deadlines/m0.ts`

`CORE_DEADLINE_RULES` (6 règles `CORE_*`) est livré sans export (le lot ne modifie ni `package.json` ni `src/index.ts`). Proposition : `export * from './deadlines/m0.js';` dans `src/index.ts` (pas de collision de noms : préfixe `CORE_`/`m0Rule`), pour que `apps/api` l'ajoute au manifeste M0 (`deadlineRules`).

## 3. Entité d'une échéance

La table `deadlines` porte `module` (module propriétaire de la règle) mais pas le module de l'entité. `@biovigil/deadlines` exige donc `entity.module = rule.module`. Si un module doit planifier une échéance sur l'entité d'un autre module, ajouter une colonne `entity_module` (migration M0).

## Modules impactés
M1, M4, M6 (appelants de `markMet`) : ajout facultatif, aucun changement obligatoire.
