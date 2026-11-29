---
'@biovigil/contracts': minor
---

[M4-23] Décision `2026-11-29-m4-routes-ajoutees` : `M4_ADDED_ROUTES` (35 endpoints servis par M4 hors de `M4_ROUTES` : lectures, défis de signature, actions, accusé public) et schémas associés (`m4LangQuerySchema`, `m4RenderedDocumentSchema`, `m4ChallengeBodySchema`, `m4ComplaintCapaBodySchema`, `m4RecallCommunicationBodySchema`, `m4PhoneNoticeBodySchema`, `m4FinalReportBodySchema`, `m4FinalReportCreatedSchema`, `m4RecallAckBodySchema`, `m4MonthlyLineIncidentBodySchema`, paramètres) ; champs facultatifs `operationQtyUnits` (qualification d'une perte), `signerPersonId` (demande de destruction), `wetInkAttachmentId` (déclaration de destruction). Classe de conservation `M4_SUPPLY_RETENTION_NO_PURGE` (`M4_RETENTION_CLASSES`, registre 04 §2 ligne 167, INT-10) dans le manifeste de M4. M6 : `HC_SHORTAGES` admet `email` en repli (QO-45). Refus métier toujours rendus en 400 `VALIDATION` avec `details.reason` (aucun 422 au socle). Ajouts seulement.
