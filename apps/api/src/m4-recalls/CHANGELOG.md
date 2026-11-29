# Journal des modifications — M4 (rappels, pénuries, plaintes qualité, substances désignées)

## Non publié

### [M4-06] ERS

- `HhaService` : création (classe proposée par l'assistant `proposeRecallClass`, REQ-M4-005),
  modification motivée avant décision, décision signée `approved` par le responsable AQ
  (`decidedAt` = instant de la signature = jour 0 du rappel), contrôles : 11 rubriques de
  l'annexe A pour un rappel (REQ-M4-011), justification écrite si le niveau détaillant est exclu
  (REQ-M4-008), date de l'ordre pour un rappel ordonné ; `supply.hha.decided`. Une ERS issue d'une
  plainte la fait passer à `under_hha`.
- Gabarit `m4.hha` : livré avec les gabarits du lot M4-11.

### [M4-05] Plaintes : domaine et API

- Socle du module : plateforme (`common/platform.ts` : UUID v7, erreurs typées `M4_ERROR_REASONS`,
  écriture transactionnelle, audit, outbox `supply.*`, signature d'un instantané calculé côté
  serveur), indicateurs prudents (`common/flags.ts`), numérotation `biovigil_number()`
  (`common/numbering.ts`), échéances (`common/deadlines.ts`), soumissions vers M6 en mode paquet
  (`common/submissions.ts`, INT-02) et destinations prudentes (QO-32, QO-41, QO-45), manifeste
  applicatif avec les types d'entités (`common/manifest.ts`).
- Dépôt générique par table (`store/`) : en mémoire et PostgreSQL (`PrismaM4Store`, conversions
  déduites du DMMF de Prisma).
- `ComplaintService` : réception (jour 0 = `receivedAt`, motif exigé au-delà de 24 h
  d'antériorité), PII chiffrée (`PiiCrypto`) et masquée sans `m4.complaint.unmask_pii`, triage,
  transfert à M1 (`supply.complaint.adverse_event_detected`, même jour 0, sans PII ; échéance
  `M4_COMPLAINT_AE_HANDOFF_1D`), avis et réponse du concédant, CAPA, clôture signée `approved`,
  annulation motivée. Échéances SOP `M4_COMPLAINT_TRIAGE_1BD` et `M4_COMPLAINT_INVESTIGATION_30D`.
- Abonnements : `icsr.case.created` (lien du cas M1), `icsr.case.quality_issue_flagged` (plainte
  `received` liée au cas, idempotente).
- Écarts : numéros `BIO-<PRÉFIXE>-…` sans tiret dans le préfixe (contrainte de
  `biovigil_number`) ; codes « 422 » de la spec rendus en `VALIDATION` (400) faute de code 422 au
  socle ; canal `web` pour une plainte issue de M1 (aucune valeur dédiée dans l'énumération).
