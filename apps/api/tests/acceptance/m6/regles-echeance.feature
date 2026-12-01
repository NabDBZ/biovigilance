# language: fr
# Tests d'acceptation M6 — règles d'échéance (lot M6-22).
# Implémentation : apps/api/test/m6/m6-22-deadlines.test.ts.
Fonctionnalité: Règles d'échéance techniques de M6

  @REQ-M6-009
  Scénario: Jour réputé de réception aux limites
    Quand une réception arrive à 16 h 59 HE, à 17 h 00 HE, un samedi ou la veille de jours fériés
    Alors le jour réputé est le jour même avant 17 h, sinon le prochain jour ouvrable CA_FED + ON

  @REQ-M6-009
  Scénario: Risque d'heure limite
    Étant donné une soumission dont l'échéance amont est le 4 décembre à 23 h HE
    Quand la demande est reçue
    Alors "M6_CUTOFF_RISK" est planifiée à 16 h HE le 4 décembre
    Et elle est respectée quand le jour réputé de réception est au plus le 4 décembre
    Et chaque rappel ou escalade de l'échéance amont crée une tâche d'alerte si le paquet n'est pas en file

  @REQ-M6-029
  Scénario: Preuve d'un envoi manuel
    Quand la preuve du portail est déposée
    Alors "M6_PORTAL_PROOF" est respectée

  @REQ-M6-032
  Scénario: Mot de passe des pénuries
    Quand la réinitialisation du mot de passe est consignée
    Alors "M6_SHORTAGES_PASSWORD" est replanifiée à 90 jours
