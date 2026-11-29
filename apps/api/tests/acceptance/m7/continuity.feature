# language: fr
# Tests d'acceptation M7 (spec §13) — continuité (lot M7-26).
# Exécutables : continuity.acceptance.test.ts (titres identiques). Données synthétiques.
Fonctionnalité: Plan de continuité

  @REQ-M7-020 @REQ-M7-024
  Scénario: Retour après une panne et saisie rétrospective
    Étant donné une activation de continuité N3 close
    Et 3 cas saisis sur papier pendant la panne
    Quand ils sont saisis dans BioVigil
    Alors chacun est marqué "retro_entry" et exige la vérification d'une seconde personne
    Et le rapport de rapprochement ne peut être signé que lorsque les 3 sont vérifiés

  @REQ-M7-031 @REQ-M7-020
  Scénario: Le plan est activé une seule fois, la trousse hors ligne est datée et le test annuel est suivi
    Étant donné une activation N2 ouverte
    Alors une seconde activation est refusée
    Quand la trousse hors ligne est exportée
    Alors elle porte une version datée, une empreinte et les canaux de repli
    Quand un test complet du plan est consigné
    Alors l'échéance M7_CONTINUITY_TEST suivante est planifiée à 365 jours
