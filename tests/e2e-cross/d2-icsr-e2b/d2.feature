# language: fr
# INT-02 — Démo D2 (03_plan_agents.md §11). Scénario exécutable :
# apps/api/tests/acceptance/m1/d2-bout-en-bout.acceptance.test.ts (API HTTP, simulateur M6).
Fonctionnalité: Premier cas grave déclaré en E2B de bout en bout (bac à sable)

  @REQ-M1-002 @REQ-M1-005 @REQ-M1-037 @REQ-M1-039 @REQ-M6-008 @REQ-M6-025
  Scénario: D2 de bout en bout
    Étant donné un employé qui remplit le formulaire d'effet indésirable
    Quand la spécialiste PV confirme les 4 critères minimaux
    Alors l'intake est valide avec le jour 0 = date de connaissance par Biomed
    Quand elle crée le cas
    Alors le cas reçoit un numéro BIO-ICSR et un C.1.1 CA-BIOMED
    Quand elle code la réaction dans MedDRA (fichiers fictifs, codes 19999xxx)
    Et le médecin évaluateur confirme le triage « grave, canadien »
    Alors l'échéance "M1_HC_SERIOUS_DOMESTIC_ADR_15D" est programmée (15 jours civils, fin de journée HE)
    Quand le médecin signe la revue et la cheffe PV l'approbation (OIDC frais)
    Et le système génère un XML E2B valide (XSD de test et règles)
    Et la cheffe PV signe "submitted"
    Alors M1 appelle "POST /api/v1/m6/submissions" avec son compte de service
    Et M6 transmet le message au simulateur Canada Vigilance par le canal CVP (AS2)
    Quand le simulateur renvoie un ACK "AA"
    Alors l'échéance est "met" avec "metAt" égal à la réception officielle
