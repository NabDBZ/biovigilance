# language: fr
# INT-03 — Démo D3. Scénario exécutable :
# apps/api/tests/acceptance/m4/d3-d5-pile-reelle.acceptance.test.ts (pile réelle).
Fonctionnalité: Rappel de type I de bout en bout

  @REQ-M4-001 @REQ-M4-002 @REQ-M4-003 @REQ-M4-006 @REQ-M4-014
  Scénario: D3 — rappel de type I sur la pile réelle
    Étant donné des mouvements de stock importés et acceptés pour le DIN fictif 99000001
    Quand le responsable AQ signe la décision de l'ERS « rappel de type I »
    Alors le rappel est créé avec le jour 0 = instant de la signature
    Et les échéances "M4_RECALL_HC_INITIAL_24H" et "M4_RECALL_HC_STRATEGY_72H" sont programmées
    Quand l'AQ prépare le FRM-0356 initial
    Alors M4 appelle "POST /api/v1/m6/submissions" avec son compte de service
    Et M6 assemble un paquet sans dossier pour le courriel au ROEB
    Quand les affaires réglementaires signent "submitted" et consignent l'envoi avec preuve
    Alors l'échéance de 24 h est "met" avec "metAt" égal à l'envoi prouvé
    Et la stratégie suit le même parcours jusqu'à "met"
    Quand l'AQ signe le lancement sans copie des communications transmise
    Alors le lancement est refusé avec "M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY"
