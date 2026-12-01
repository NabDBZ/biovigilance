# Demande de contrat — preuve d'envoi manuel de M6 et règle `M6_PORTAL_PROOF`

- Date : 2026-12-01 — Demandeur : INT (intégration finale) — Modules : M6, M0 (moteur d'échéances), M4

## Constat (pile réelle)

Depuis la fusion de M6-22 (règles d'échéance de M6), `POST /api/v1/m6/transmissions/{id}/manual-record`
échoue en 400 sur la pile réelle :

1. `DeadlinesService.onProofRecorded` marque `M6_PORTAL_PROOF` avec `kind: 'manual_with_document'`,
   `ref: 'delivery_proof:<fileId>'` et `documentId: <fileId>` ;
2. le moteur de M0 (`assertManualEvidence`) exige pour ce type une **signature `approved`** en
   `ref` (UUID) et un `documentId` : refus `errors.deadlines.manual_evidence_incomplete` ;
3. la règle (`packages/contracts/src/deadlines/m6.ts`) n'admet que `manual_with_document`
   (`entity_state` est refusé : `errors.deadlines.evidence_kind`).

Les bancs en mémoire de M6 acceptent la preuve (doublure du moteur) : seuls les tests sur la pile
réelle le voient. Conséquence : les démos D3 et D4 (`apps/api/tests/acceptance/m4/d3-d5-pile-reelle`)
échouent à l'étape « envoi manuel consigné », alors qu'elles étaient vertes avant M6-22.

## Proposition (à trancher par M0 et M6)

- **Option A** (préférée) : ajouter `entity_state` aux `evidenceKinds` de `M6_PORTAL_PROOF` ; M6
  marque l'échéance avec `ref: 'transmission:<id>:delivery_proof:<fileId>'` (preuve WORM consignée
  et auditée par M6).
- Option B : la preuve d'envoi devient un document de M0 approuvé (signature `approved` de
  l'expéditeur) ; M6 passe `documentId` et l'identifiant de la signature.

Aucune modification faite par INT sur ce point (fichiers de M6 et contrat de M0).

## 2. `M6_CUTOFF_RISK` respectée avant son jour 0

`DeadlinesService.onReceipt` marque `M6_CUTOFF_RISK` `met` à la réception de l'accusé, alors que le
jour 0 de la règle est la date de l'échéance amont (souvent future) : le moteur refuse
(`errors.deadlines.met_at_before_day0`) et **toute la réception de l'accusé était annulée** (400 au
simulateur, démo D2 rouge). Correctif minimal d'INT : l'erreur est ignorée dans `onReceipt` (la
réception aboutit ; l'échéance reste ouverte et peut escalader à tort). À trancher : forme
`offset_before` (« au moins N avant » l'échéance amont) pour `M6_CUTOFF_RISK`, ou levée de
l'échéance par un autre moyen que `markMet`.
