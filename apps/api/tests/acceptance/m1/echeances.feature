# language: fr
# Scénarios de la spec M1 §13 couverts par le lot M1-26 ; pas exécutables : echeances.acceptance.test.ts.
Fonctionnalité: Jour 0 et échéance des cas graves canadiens

  @REQ-M1-002 @REQ-M1-005
  Scénario: Cas grave canadien reçu par le concédant avant Biomed
    Étant donné un produit "Bio-Oxycodone" sous licence du partenaire "Concédant-Synth"
    Et le partenaire a pris connaissance d'un cas complet le "2027-03-02T15:00:00-05:00"
    Et Biomed reçoit le cas du partenaire le "2027-03-04T10:00:00-05:00"
    Quand le spécialiste valide l'intake avec les 4 critères minimaux
    Alors le jour 0 est le "2027-03-02"
    Et une échéance "M1_HC_SERIOUS_DOMESTIC_ADR_15D" est due le "2027-03-17T23:59:59-04:00"
    Et l'indicateur de ponctualité du partenaire indique 2 jours

Fonctionnalité: Partenaires et conformité

  @REQ-M1-017
  Scénario: Échange sortant en retard vers le concédant
    Étant donné une entente fixant 2 jours civils pour les cas graves sortants
    Et un cas grave sur un produit sous licence avec un jour 0 le "2027-04-01"
    Quand aucun échange n'est enregistré le "2027-04-03T23:59:59-04:00"
    Alors l'échéance "M1_PARTNER_OUTBOUND_SERIOUS" passe à "missed"
