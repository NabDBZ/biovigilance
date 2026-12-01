# language: fr
# Spec M4 §13 et lot M4-16 (destructions, registres) ; exécutable : rsd-destructions.acceptance.test.ts.
# Données 100 % synthétiques.
Fonctionnalité: Destructions et registres RSD

  @REQ-M4-055 @REQ-M4-056
  Scénario: Destruction sur place avec témoins qualifiés
    Étant donné une destruction autorisée par SC
    Quand l'exécution est saisie avec deux témoins dont aucun n'est RP, RQ ou RQS
    Alors la réponse est 422 "M4_WITNESS_NOT_QUALIFIED"

  @REQ-M4-055
  Scénario: Destruction exécutée sans autorisation refusée
    Étant donné une destruction dont la demande a été transmise mais non autorisée
    Quand l'exécution est saisie
    Alors la réponse est 409 "M4_DESTRUCTION_NOT_AUTHORIZED"

  @REQ-M4-055 @REQ-M4-056 @REQ-M4-057 @REQ-M4-058 @REQ-M4-054
  Scénario: Parcours complet : demande signée par le RQ, autorisation, exécution, déclaration commune, registre
    Étant donné une destruction planifiée de 40 unités
    Quand la demande est signée par le RQ et transmise par M6 à destructions@hc-sc.gc.ca
    Et Santé Canada l'autorise
    Et elle est exécutée devant un RQ et un second témoin
    Et la déclaration commune est signée avec la signature manuscrite numérisée (QO-33)
    Alors la destruction est consignée, "supply.destruction.recorded" est publié et le registre l'exporte avec son SHA-256
