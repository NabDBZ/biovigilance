# language: fr
# Tests d'acceptation M7 — personnel, fournisseurs, ententes et audits (lots M7-18, M7-19).
# Exécutables : personnel-suppliers-audits.acceptance.test.ts (titres identiques). Données synthétiques.
Fonctionnalité: Personnel, fournisseurs et audits

  @REQ-M7-028 @REQ-M7-003
  Scénario: Le dossier du personnel désigne la personne responsable de la PV, son suppléant et les QHCP
    Étant donné un dossier du personnel sans désignation
    Alors les désignations "pv_responsible", "pv_alternate" et "qhcp" sont signalées manquantes
    Quand la personne responsable, un suppléant distinct et un QHCP sont désignés
    Alors aucune désignation ne manque
    Et une seconde personne responsable en même temps est refusée
    Et la personne responsable ne peut pas être son propre suppléant

  @REQ-M7-004 @REQ-M7-029 @REQ-M7-040
  Scénario: Un fournisseur n'est qualifié qu'avec une entente écrite et, hors Québec, une EFVP approuvée
    Étant donné le fournisseur de PV "Rusan Pharma" avec dataOutsideQuebec=true
    Quand l'AQ tente de le qualifier sans entente écrite
    Alors l'action est refusée
    Quand l'entente est jointe mais qu'aucune EFVP approuvée n'appuie un flux actif
    Alors l'action est refusée avec "m7.errors.art17_efvp_required"
    Quand un flux actif repose sur une EFVP approuvée
    Alors le fournisseur est qualifié, sa revue et celle de l'entente de PV sont planifiées

  @REQ-M7-030
  Scénario: Un audit interne de la PV est fait par une personne indépendante et chaque constat majeur a une CAPA
    Étant donné une personne qui détient le rôle pv_specialist
    Quand elle est désignée auditrice d'un audit interne
    Alors l'action est refusée avec "m7.errors.auditor_not_independent"
    Quand une auditrice indépendante consigne un constat majeur
    Alors une CAPA planifiée avec un échéancier est liée au constat
    Et la revue de direction est consignée
