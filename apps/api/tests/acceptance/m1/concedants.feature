# language: fr
@M1 @M1-29
Fonctionnalité: Échanges avec les concédants et partenaires (REQ-M1-017)

  @REQ-M1-017
  Scénario: Conditions d'entente signées par le responsable PV
    Étant donné des conditions d'échange avec le concédant
    Quand pv_head signe avec une réauthentification fraîche
    Alors les conditions sont versionnées et les précédentes cessent à l'entrée en vigueur

  @REQ-M1-017
  Scénario: Échange entrant : retard calculé contre les délais de l'entente
    Étant donné un cas grave et des conditions entrantes de 2 jours
    Quand le partenaire transmet le cas 4 jours après sa connaissance
    Alors l'échéance est J+2 et le retard est de 2 jours (indicateur seulement)

  @REQ-M1-017
  Scénario: Aucune PII vers Rusan sans autorisation de transfert
    Étant donné un concédant situé hors du Québec sans autorisation de transfert
    Quand un échange sortant est demandé
    Alors il est refusé et rien n'est enregistré
    Et après une autorisation valide (EFVP et entente), l'échange est enregistré avec l'autorisation

  @REQ-M1-017
  Scénario: Réconciliation périodique et rapport signé
    Étant donné les échanges de la période et la liste du partenaire
    Quand la réconciliation est exécutée
    Alors les écarts sont listés sans PII et le rapport est signé par pv_head
