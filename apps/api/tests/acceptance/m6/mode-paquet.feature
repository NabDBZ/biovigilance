# language: fr
# Tests d'acceptation M6 — mode « paquet à télécharger » (lot M6-15), parcours complet sans AS2.
# Implémentation : apps/api/test/m6/m6-15-package-mode-e2e.test.ts.
Fonctionnalité: Paquet à télécharger et consignation de l'envoi

  @REQ-M6-001 @REQ-M6-013 @REQ-M6-037
  Scénario: Parcours complet sans AS2
    Étant donné une demande de soumission de M2 pour le dossier "p123456"
    Quand regulatory_affairs assemble le paquet et signe le manifeste "submitted"
    Et télécharge l'archive ZIP
    Alors l'archive contient le dossier de premier niveau "p123456"
    Et le téléchargement est audité
    Quand regulatory_affairs met le paquet en file vers l'USP
    Alors la transmission est en mode "package" et passe à "manual_pending"
    Quand regulatory_affairs consigne l'envoi avec une preuve et les accusés de l'USP
    Alors la transmission passe à "hc_receipt_received"
    Et l'événement "submission.receipt.confirmed" est publié
