# language: fr
# Tests d'acceptation M6 — séquence eCTD importée (lot M6-10).
# Implémentation : apps/api/test/m6/m6-10-ectd.test.ts, packages/gateway/test/ectd.test.ts.
Fonctionnalité: Séquence eCTD produite par un outil externe

  @REQ-M6-013 @REQ-M6-018
  Scénario: Séquence conforme
    Étant donné le dossier "e123456" dont la dernière séquence reçue est "0002"
    Quand regulatory_affairs importe le ZIP de la séquence "0003" avec index.xml et index-md5.txt
    Alors le paquet est "validated" et la séquence est reprise telle quelle

  @REQ-M6-010 @REQ-M6-018
  Scénario: Séquence inattendue et règles eCTD à confirmer
    Étant donné un dossier eCTD sans séquence reçue
    Quand une séquence "0001" sans index.xml est importée
    Alors le constat "BV-SEQ-01" est de gravité "error"
    Et le constat "ECTD-INDEX" est un avertissement tant que "m6.ectd.rules_confirmed" n'est pas approuvé
