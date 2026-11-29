# Demande de contrat — M1 ↔ M6 : contenu de l'ACK E2B lisible par M1

- **Demandeur** : M1 (lot M1-27), **impacté** : M6.
- **Besoin** : `submission.e2b.ack_received.ackFileId` désigne le message AS2 brut (chiffré). M1 ne
  peut donc pas relire ACK.B.r (numéro local AER, code CA/CR par message, texte d'erreur) pour
  le rapprochement fin (§3.1 étape 14, REQ-M1-039).
- **Proposition** : ajouter `ackPayloadFileId` (fichier XML déchiffré, WORM) à la charge utile, ou
  `ackMessageCode` + `receiverLocalNo` (sans PII). En attendant, M1 retient `ackCode` (valeur
  prudente : tout code autre que AA est un rejet).
- **Second point (INT-03)** : M1 marque l'échéance à `submission.e2b.ack_received`
  (`hcOfficialReceiptAt`) ; s'abonner aussi à `submission.receipt.confirmed` exigerait d'ajouter
  M1 à ses consommateurs au registre 04 §3.
