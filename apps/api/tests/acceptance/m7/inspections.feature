# language: fr
# Tests d'acceptation M7 (spec §13) — inspections, mode inspecteur, tableau GUI-0063 (lots M7-21 à M7-23).
# Exécutables : inspections.acceptance.test.ts (titres identiques). Données synthétiques.
Fonctionnalité: Inspections BPV

  @REQ-M7-032 @REQ-M7-033
  Scénario: Demande d'un inspecteur suivie sur 72 heures
    Étant donné une inspection BPV en cours
    Quand pv_head consigne une demande à 10 h HE le lundi
    Alors l'échéance est fixée à 10 h HE le jeudi
    Et un rappel est envoyé à +4 h et à +24 h si la demande n'est pas servie

  @REQ-M7-032
  Scénario: Chaque observation reçoit une CAPA et l'inspection ne se clôt qu'une fois les CAPA closes
    Étant donné une inspection dont l'avis de fin est reçu sans délai de réponse dans la lettre
    Alors l'échéance de réponse est fixée à 15 jours par défaut
    Quand une observation de risque 1 est consignée
    Alors une CAPA de risque 1 lui est liée et "inspection.observation.recorded" est publié
    Et l'inspection ne peut pas être close tant que la CAPA est ouverte

  @REQ-M7-017 @REQ-M7-022 @REQ-M7-013 @REQ-M7-023
  Scénario: Le mode inspecteur est limité et tracé
    Étant donné une session inspecteur limitée au module M1 et valide jusqu'à 17 h
    Quand l'inspecteur ouvre un cas ICSR
    Alors la consultation est inscrite à la piste d'audit
    Quand il tente d'ouvrir le module M4
    Alors l'accès est refusé
    Quand une copie conforme lui est remise
    Alors elle porte les métadonnées, l'historique et le filigrane « Copie pour inspection »
    Quand il est 17 h 01
    Alors la session est expirée

  @REQ-M7-032 @REQ-M7-012
  Scénario: Le tableau GUI-0063 signale les écarts avec un risque indicatif
    Étant donné aucune PNF de PV en vigueur et aucun test de restauration
    Quand pv_head consulte le tableau de préparation à l'inspection
    Alors l'indicateur « Procédures » est en alerte avec un risque potentiel 2
    Et l'indicateur « systèmes informatisés » est en alerte
