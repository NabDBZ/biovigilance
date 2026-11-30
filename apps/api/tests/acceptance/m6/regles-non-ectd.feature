# language: fr
# Tests d'acceptation M6 — règles non-eCTD v5.3 (lot M6-08).
# Implémentation : apps/api/test/m6/m6-08-nonectd.test.ts, packages/gateway/test/nonectd.test.ts.
Fonctionnalité: Validation non-eCTD avant envoi

  @REQ-M6-017
  Scénario: Rejet avant envoi d'un PDF trop volumineux et d'un nom trop long
    Étant donné un paquet non-eCTD contenant "rapport.pdf" de 210 Mo
    Et un fichier dont le nom compte 70 caractères
    Quand la validation s'exécute
    Alors les constats "NONECTD-A03b" et "NONECTD-C05" sont de gravité "error"
    Et le paquet passe à "validation_failed"

  @REQ-M6-017
  Scénario: Avertissement accepté avec justification
    Étant donné un paquet validé avec un avertissement
    Quand regulatory_affairs accepte l'avertissement avec une raison
    Alors l'avertissement n'est plus en attente et l'acceptation est auditée
