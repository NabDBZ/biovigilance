# language: fr
# Tests d'acceptation M6 (spec §13) — accusés (lot M6-14).
# Implémentation : apps/api/test/m6/m6-14-acks.test.ts, packages/gateway/test/acks.test.ts.
Fonctionnalité: Accusés et réception officielle

  @REQ-M6-008 @REQ-M6-009
  Scénario: L'ACK Receipt de Santé Canada fixe la date officielle de réception
    Étant donné une transmission CESG au statut "gateway_ack"
    Quand le simulateur envoie un ACK Receipt horodaté "2026-12-04T17:00:05-05:00"
    Alors la transmission passe à "hc_receipt_received"
    Et hcOfficialReceiptAt vaut "2026-12-04T22:00:05Z"
    Et deemedReceiptDate vaut "2026-12-07"

  @REQ-M6-014
  Scénario: Rapprochement d'un rapport d'échec de validation reçu par courriel
    Étant donné une transmission "hc_receipt_received" pour le dossier "p123456"
    Quand regulatory_affairs importe le courriel de rapport d'échec et le rapproche
    Alors la transmission passe à "hc_validation_failed"
    Et une nouvelle version du paquet est créée au statut "draft"
