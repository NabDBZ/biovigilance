# language: fr
# Scénarios de la spec M2 §13 (compilation, lot M2-06) ; exécutés par compilation.acceptance.test.ts.
Fonctionnalité: Calendrier des RSA

  @REQ-M2-007 @REQ-M2-013
  Scénario: Compilation reproductible
    Étant donné un RSA gelé et 12 cas synthétiques dans M1 pour la période
    Quand je compile deux fois avec le même "asOf"
    Alors les deux instantanés ont le même hachage SHA-256
    Et l'instantané ne contient aucun champ PII

Fonctionnalité: Signaux

  @REQ-M2-017
  Scénario: Signaux de la période dans le RSA
    Étant donné 1 signal ouvert, 1 signal clos et 1 signal en cours à la DLP
    Quand je compile le RSA
    Alors la section 15 liste les 3 signaux avec leur statut à la DLP
