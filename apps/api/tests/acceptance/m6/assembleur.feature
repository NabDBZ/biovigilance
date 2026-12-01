# language: fr
# Tests d'acceptation M6 — assembleur de paquet (lot M6-07).
# Implémentation : apps/api/test/m6/m6-07-assembler.test.ts, packages/gateway/test/assembler-tree.test.ts.
Fonctionnalité: Assembleur de paquet

  @REQ-M6-013 @REQ-M6-015
  Scénario: Paquet non-eCTD avec XML RT
    Étant donné une soumission pour le dossier "p123456" sans XML RT
    Quand le paquet est assemblé
    Alors le constat "BV-REP-01" bloque le paquet
    Et après l'import du XML RT une nouvelle version contient "p123456/rt-p123456.xml"

  @REQ-M6-037
  Scénario: Paquet déterministe
    Étant donné les mêmes pièces
    Quand le paquet est assemblé deux fois
    Alors le manifeste et le condensé de l'archive sont identiques
