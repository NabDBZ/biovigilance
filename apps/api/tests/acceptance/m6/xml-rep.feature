# language: fr
# Tests d'acceptation M6 — import et contrôle du XML REP (lot M6-06).
# Implémentation : apps/api/test/m6/m6-06-rep-xml.test.ts, packages/gateway/test/rep.test.ts.
Fonctionnalité: XML REP

  @REQ-M6-017 @REQ-M6-015
  Scénario: Cohérence du XML REP et du dossier
    Étant donné le dossier "p123456"
    Et un XML RT dont le numéro de dossier est "p654321"
    Quand le XML RT est importé
    Alors le constat "NONECTD-I06" est de gravité "error"

  @REQ-M6-015
  Scénario: Version du modèle REP non acceptée
    Étant donné un XML RT dont la software_version n'est pas dans la liste paramétrée
    Quand le XML RT est importé
    Alors le constat "NONECTD-I11" est de gravité "error"
