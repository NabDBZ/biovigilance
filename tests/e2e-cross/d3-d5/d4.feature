# language: fr
# INT-03 — Démo D4. Scénario exécutable :
# apps/api/tests/acceptance/m4/d3-d5-pile-reelle.acceptance.test.ts (pile réelle, côté M4).
Fonctionnalité: Vol de stupéfiant signalé dans un cas d'EI

  @REQ-M4-040 @REQ-M4-041 @REQ-M4-048
  Scénario: D4 — incident RSD, police 24 h, ministre 72 h
    Étant donné un vol d'oxycodone signalé dans un cas M1 (jour 0 = réception de l'intake)
    Quand la personne qualifiée ouvre l'incident RSD
    Alors les échéances "M4_RSD_THEFT_POLICE_24H" et "M4_RSD_THEFT_MINISTER_72H" sont programmées
    Quand elle qualifie l'incident « vol » et consigne le rapport de police
    Alors l'échéance de 24 h est "met"
    Quand elle déclare l'incident au ministre par M6 (HC_OCS, courriel, paquet signé)
    Alors l'échéance de 72 h est "met" à l'envoi consigné

  # À brancher : création automatique de l'incident depuis le cas M1
  # (`icsr.case.special_situation_flagged`, INT-05) — émetteur absent dans M1.
