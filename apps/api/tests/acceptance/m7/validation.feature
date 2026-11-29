# language: fr
# Tests d'acceptation M7 (spec §13) — traçabilité et barrière de déploiement (lots M7-07, M7-10).
# Exécutables : validation.acceptance.test.ts (titres identiques). Données synthétiques.
Fonctionnalité: Traçabilité et barrière de déploiement

  @REQ-M7-007 @REQ-M7-005
  Scénario: Échec de la CI pour un REQ confirmé sans test
    Étant donné la spec M4 qui contient "REQ-M4-012" au statut "confirmé"
    Et aucun fichier .feature étiqueté "@REQ-M4-012"
    Quand la CI exécute la synchronisation des exigences et des tests
    Alors la barrière de traçabilité échoue avec "REQ-M4-012 non couvert"

  @REQ-M7-001 @REQ-M7-025
  Scénario: Déploiement refusé sans rapport de validation approuvé
    Étant donné la version "1.4.0" au statut "candidate"
    Et aucun VSR signé "approved"
    Quand le pipeline interroge la barrière de déploiement
    Alors la réponse est allowed=false avec la raison "vsr_not_approved"

  @REQ-M7-036 @REQ-M7-040
  Scénario: Déploiement refusé sans EFVP approuvée pour un système qui traite des renseignements personnels
    Étant donné la version "1.4.0" validée par un VSR signé "approved"
    Et le système "BioVigil" de l'inventaire avec personalInfo=true sans EFVP approuvée
    Quand le pipeline interroge la barrière de déploiement
    Alors la réponse est allowed=false avec la raison "efvp_not_approved"

  @REQ-M7-008 @REQ-M7-015
  Scénario: Qualification d'un connecteur M6 seulement par une signature de l'AQ
    Étant donné une exécution OQ réussie du canal "CVP_AS2" faite par un exécutant désigné
    Quand aucune personne de l'AQ ne signe la qualification
    Alors aucun événement "validation.connector.qualified" n'est publié
    Quand qa signe la qualification
    Alors l'événement "validation.connector.qualified" est publié une fois
