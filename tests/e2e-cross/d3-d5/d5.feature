# language: fr
# INT-03 — Démo D5 (non exécutable à ce jour : voir docs/demos/D3-D5/README.md).
Fonctionnalité: Rapport de synthèse annuel compilé depuis M1 et M3

  # Exigence à étiqueter quand le scénario sera exécutable (M2 : RSA).
  Scénario: D5 — RSA compilé et signé par le PSQ
    Étant donné des cas M1 et une synthèse de période M3 pour la substance de référence
    Quand M2 compile le RSA de la période
    Alors la compilation lit l'API agrégée de M1 et la synthèse de M3 (jamais leurs bases)
    Quand le PSQ signe le RSA
    Alors M2 le soumet à M6 et marque son échéance "met" à l'envoi consigné

  # Bloqué : M1 ne sert pas `GET /api/v1/m1/aggregate/cases` (compilation refusée par M2).
