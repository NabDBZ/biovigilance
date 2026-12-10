# language: fr
# Spec M4 §13 (pénuries et cessations) et lot M4-13 ; exécutable : penuries.acceptance.test.ts.
# Données 100 % synthétiques.
Fonctionnalité: Pénuries et cessations

  @REQ-M4-021 @REQ-M4-022
  Scénario: Choix de la règle selon l'horizon de la pénurie prévue
    Étant donné un signal du "2027-01-15" avec une rupture projetée le "2027-09-01"
    Quand la pénurie est confirmée
    Alors la règle "M4_SHORTAGE_ANTICIPATED_GT6M" s'applique avec due_at le "2027-03-01"
    Mais si la rupture projetée est le "2027-06-01", la règle "M4_SHORTAGE_ANTICIPATED_LE6M_5D" s'applique avec due_at le "2027-01-20"

  @REQ-M4-024 @REQ-M4-025 @REQ-M4-020 @REQ-M4-031 @REQ-M4-032
  Scénario: Mises à jour et fin dans les 2 jours
    Étant donné une pénurie affichée
    Quand un changement de date de fin est constaté le "2027-05-03"
    Alors une échéance "M4_SHORTAGE_UPDATE_2D" est créée pour le "2027-05-05"
    Et sa preuve d'affichage la respecte

  @REQ-M4-023 @REQ-M4-025
  Scénario: Preuve d’affichage HPS rattachée en pièce jointe, puis fin de la pénurie
    Étant donné une pénurie réelle confirmée
    Quand l'affichage est consigné avec un identifiant de fichier inconnu
    Alors il est refusé par une erreur typée (jamais un 500) et la pénurie reste confirmée
    Quand l'affichage est consigné avec la capture téléversée
    Alors la pénurie est « posted_actual » et la preuve est une pièce jointe de la pénurie
    Et la création de la pièce jointe est auditée
    Et l'échéance d'affichage est respectée
    Quand la fin est constatée puis affichée
    Alors la pénurie est « resolved » et l'échéance de fin est respectée

  @REQ-M4-027 @REQ-M4-028
  Scénario: Cessation décidée moins de 12 mois à l'avance
    Étant donné une décision de cessation le "2027-02-10" pour le "2027-08-31"
    Alors l'échéance "M4_DISCONTINUATION_LE12M_5D" est le "2027-02-15"
    Et l'échéance "M4_DISCONTINUATION_MINISTER_30D" est le "2027-09-30"

  @REQ-M4-029
  Scénario: Absence de vente pendant 12 mois
    Étant donné un DIN dont la dernière vente importée est le "2026-12-15"
    Alors une alerte préventive est créée le "2027-10-15"
    Et l'échéance "M4_NO_SALE_12M_MINISTER_30D" est le "2028-01-14"

  @REQ-M4-033
  Scénario: Demande de la RAMQ sur les stocks : réponse en 24 h
    Étant donné une demande du ministre (A-29.01, art. 60.0.6) reçue le "2027-03-01T15:00:00Z"
    Alors l'échéance "M4_RAMQ_STOCK_INFO_24H" est le "2027-03-02T15:00:00Z"
