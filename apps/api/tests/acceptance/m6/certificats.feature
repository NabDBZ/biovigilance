# language: fr
# Tests d'acceptation M6 (spec §13) — certificats (lot M6-05).
# Implémentation : apps/api/test/m6/m6-05-certificates.test.ts.
Fonctionnalité: Certificats AS2

  @REQ-M6-005
  Scénario: Certificat près d'expirer
    Étant donné un certificat AS2 qui expire dans 7 jours
    Quand la règle M6_CERT_EXPIRY s'exécute
    Alors admin_system et regulatory_affairs reçoivent une alerte
    Et le mode "direct" du canal est suspendu
