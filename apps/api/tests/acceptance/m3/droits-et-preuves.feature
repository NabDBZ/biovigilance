# language: fr
# Scénarios de la spec M3 §13 (lot M3-16) ; exécutables : droits-et-preuves.acceptance.test.ts.
Fonctionnalité: Droits d'auteur et preuves

  @REQ-M3-023
  Scénario: Texte intégral sans voie d'obtention refusé
    Quand je téléverse un PDF sans "acquisitionChannel"
    Alors la réponse est "422 VALIDATION"

  @REQ-M3-013 @REQ-M3-016
  Scénario: Affichage avec filigrane et audit
    Étant donné une copie obtenue par abonnement
    Quand un "pv_specialist" l'affiche
    Alors chaque page porte le filigrane avec son nom et la date
    Et un événement d'audit "view" est enregistré

  @REQ-M3-015
  Scénario: Synthèse de période pour le RSA
    Étant donné l'événement "safety.report.data_locked" pour la période "2027-06-15 → 2028-06-14"
    Quand la couverture est complète
    Alors "literature.period_summary.ready" est émis avec "coverageOk" à vrai

  @REQ-M3-008 @REQ-M3-016
  Scénario: Paquet de preuves d'inspection
    Étant donné des exécutions terminées, dont une sans résultat
    Quand l'assurance qualité génère le paquet de preuves
    Alors l'archive contient l'index, le journal des exécutions et la liste des pièces
    Et la génération est auditée
