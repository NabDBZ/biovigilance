# language: fr
# Tests d'acceptation M6 — canal E2B vers Canada Vigilance (lot M6-16, démo D2), bac à sable.
# Implémentation : apps/api/test/m6/m6-16-cvp-e2e.test.ts, apps/api/test/m6/m6-13-as2-e2e.test.ts.
Fonctionnalité: Transmission E2B vers Canada Vigilance sur le simulateur

  @REQ-M6-022 @REQ-M6-008
  Scénario: ACK E2B accepté
    Étant donné un message E2B approuvé et signé "submitted" par le pv_head dans M1
    Quand le compte de service de M1 appelle POST /api/v1/m6/submissions
    Et que le paquet E2B est envoyé en AS2 au simulateur de Canada Vigilance
    Et que le simulateur répond par un MDN puis un ACK E2B "AA"
    Alors la transmission passe à "accepted"
    Et les événements "submission.transmission.sent", "submission.ack.received", "submission.e2b.ack_received" et "submission.receipt.confirmed" sont publiés
    Et "submission.receipt.confirmed" porte hcOfficialReceiptAt

  @REQ-M6-022
  Plan du scénario: ACK E2B rejeté
    Étant donné un message E2B envoyé au simulateur de Canada Vigilance
    Quand le simulateur répond par un ACK E2B "<code>"
    Alors la transmission passe à "rejected"
    Et l'événement "submission.e2b.ack_received" porte le code "<code>"
    Et aucun événement "submission.receipt.confirmed" n'est publié

    Exemples:
      | code |
      | AE   |
      | AR   |
