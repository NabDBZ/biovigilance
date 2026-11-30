# language: fr
# Tests d'acceptation M6 — contrôles PDF (lot M6-09).
# Implémentation : apps/api/test/m6/m6-09-pdf.test.ts, packages/gateway/test/pdf.test.ts.
Fonctionnalité: Contrôles PDF avant envoi

  @REQ-M6-017
  Scénario: PDF protégé par mot de passe
    Étant donné un paquet contenant un PDF protégé
    Quand la validation s'exécute
    Alors le constat "BV-PDF-ENCRYPTED" est de gravité "error"
    Et le paquet passe à "validation_failed"

  @REQ-M6-017
  Scénario: PDF de plus de 10 pages sans signets
    Étant donné un PDF de 11 pages sans signets
    Alors le constat "BV-PDF-BOOKMARKS" est un avertissement à justifier
