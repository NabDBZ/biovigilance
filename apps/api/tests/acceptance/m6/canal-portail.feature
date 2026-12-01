# language: fr
# Tests d'acceptation M6 — portail assisté (lot M6-18).
# Implémentation : apps/api/test/m6/m6-18-portal.test.ts, packages/gateway/test/portal.test.ts.
Fonctionnalité: Portail assisté sans saisie automatisée

  @REQ-M6-029
  Scénario: Déclaration au BSC par le portail
    Quand une déclaration de perte ou de vol est mise en file par le portail
    Alors la tâche assistée est confiée à "qp_rsd" avec une échéance d'un jour ouvrable
    Et la preuve est refusée sans numéro de confirmation valide

  @REQ-M6-032
  Scénario: Pénuries
    Quand un avis de pénurie est mis en file par le portail
    Alors la liste de contrôle rappelle l'âge du mot de passe (90 jours)
