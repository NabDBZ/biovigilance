# Demande de contrat — M0 : preuve `entity_state` de `CORE_SIGNATURE_STEP`

- **Demandeur** : intégration D1 (branche `int/d1-integration`), 2026-11-29
- **Contrat visé** : `packages/contracts/src/deadlines/m0.ts` (mineure, ajout seulement)
- **Modules impactés** : M0 (cycle de vie documentaire M0-24, échéances M0-45)

## Besoin

Le cycle de vie documentaire (M0-24, `DocumentLifecycle.backToDraft`) remet à zéro les étapes de
signature d'une version rejetée, retirée par l'auteur ou dont le rendu PDF/A a échoué (retour à
`draft`, REQ-M0-030). Il clôt alors l'échéance `CORE_SIGNATURE_STEP` de chaque étape par
`markMet` avec la preuve `entity_state` (`ref = version_rejected | version_withdrawn |
version_render_failed`) ; une nouvelle échéance est planifiée à la prochaine soumission en revue.

La règle publiée par M0-45 n'accepte que `document_signed` (« signature apposée », M0 §6.2) :
avec le service d'échéances réel, `markMet` lève `errors.deadlines.evidence_kind` et le rejet
échoue. Sans clôture, l'échéance d'une étape remise à zéro resterait ouverte et serait escaladée à
tort. La définition locale de M0-24 (retirée par l'intégration) acceptait les deux preuves.

## Proposition

```ts
export const CORE_SIGNATURE_STEP = m0Rule('CORE_SIGNATURE_STEP', {
  …,
  evidenceKinds: ['document_signed', 'entity_state'],
});
```

Variante : un statut de clôture sans respect (ex. `superseded` sans enfant, ou `cancelled`) pour
une échéance devenue sans objet, plutôt qu'un « respect » par l'état de l'entité.

## En attendant

`apps/api/src/m0-core/platform/m0-manifest.ts` (`M0_DEADLINE_RULES`) ajoute `entity_state` à
`CORE_SIGNATURE_STEP` dans le manifeste de M0 et le registre des règles de l'API. Le dépôt
documentaire utilise la règle du contrat (`CORE_SIGNATURE_STEP_RULE`).
