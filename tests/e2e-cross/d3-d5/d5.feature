# language: fr
# INT-03 — Démo D5 sur la pile réelle : apps/api/tests/acceptance/m4/d3-d5-pile-reelle.
Fonctionnalité: Rapport de synthèse annuel compilé depuis M1 et M3

  @REQ-M2-001 @REQ-M2-007 @REQ-M2-020
  Scénario: D5 — RSA compilé et signé par le PSQ
    Étant donné un calendrier approuvé dont la DLP est passée et le MedDRA activé par M1
    Quand M2 compile le RSA de la période
    Alors la compilation lit l'API agrégée de M1 par HTTP et la synthèse de M3 (jamais leurs bases)
    Quand l'auteur, puis les PSQ medical_reviewer et pv_head signent le RSA
    Alors le PDF/A signé fait passer le RSA à "final" et l'échéance de 70 jours est "met"
