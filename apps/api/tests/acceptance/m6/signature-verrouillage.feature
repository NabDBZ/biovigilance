# language: fr
# Tests d'acceptation M6 — signature et verrouillage du paquet (lot M6-11).
# Implémentation : apps/api/test/m6/m6-11-sign-lock.test.ts, packages/gateway/test/lock.test.ts.
Fonctionnalité: Signature et verrouillage

  @REQ-M6-017
  Scénario: Avertissement non justifié
    Étant donné un paquet "validated" avec un avertissement non accepté
    Quand regulatory_affairs demande la signature
    Alors la signature est refusée avec le motif "WARNINGS_NOT_ACCEPTED"

  @REQ-M6-037 @REQ-M6-036
  Scénario: Paquet signé immuable
    Étant donné un paquet signé "submitted"
    Quand un utilisateur tente de le modifier, de le réassembler ou de le revalider
    Alors l'opération est refusée avec "PACKAGE_LOCKED"
