# language: fr
# Lot M0-58 : dossier de preuves OQ pour M7 ; exécutable : dossier-oq.acceptance.test.ts.
Fonctionnalité: Dossier de preuves de qualification opérationnelle

  @REQ-M0-001 @REQ-M0-004 @REQ-M0-006 @REQ-M0-007 @REQ-M0-055 @REQ-M0-059
  Scénario: Preuves documentaires préalables à la mise en service (vérification par M7)
    Étant donné le dossier de qualification M0-58
    Alors il contient le rapport de validation, le calendrier d'évaluation périodique, l'entente d'hébergement signée, l'EFVP approuvée par le responsable de la protection des RP et l'inventaire des PII et des flux
    Et la mise en production est bloquée (flag "release.go_live_allowed") tant qu'une pièce manque
