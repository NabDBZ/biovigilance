# language: fr
# Scénarios de la spec M1 §13 couverts par le lot M1-21 ; pas exécutables : triage.acceptance.test.ts.
Fonctionnalité: Triage et déclarabilité

  @REQ-M1-003 @REQ-M1-004
  Scénario: Cas étranger grave mais prévu
    Étant donné un cas survenu aux "US" avec une réaction grave dont le PT figure dans la monographie canadienne en vigueur
    Quand le médecin évaluateur confirme le triage
    Alors aucune échéance Santé Canada n'est créée
    Et la décision "non déclarable" est enregistrée avec sa justification

  @REQ-M1-003 @REQ-M1-011
  Scénario: Cas étranger d'une autorité étrangère, marque non identifiable
    Étant donné un cas grave et imprévu provenant d'une base étrangère, avec l'ingrédient "méthylphénidate" et une marque inconnue
    Quand le médecin évaluateur ne peut pas exclure le produit Biomed
    Alors le cas est déclarable selon "M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D"
    Et le récit mentionne que la marque n'a pas pu être identifiée

  @REQ-M1-025
  Scénario: Manque d'efficacité inhabituel au Canada
    Étant donné un cas canadien non grave avec l'indicateur "lack_of_efficacy" jugé inhabituel
    Quand le triage est confirmé
    Alors une échéance "M1_HC_DOMESTIC_UNUSUAL_LOE_15D" est créée
