# language: fr
Fonctionnalité: API agrégée des cas pour M2 et M8 (lot M1-32, DC-M2-03)

  Scénario: L'API agrégée ne sert que les versions verrouillées, sans PII, de façon reproductible
    Étant donné un cas grave canadien approuvé (version verrouillée)
    Et un second cas encore en saisie
    Quand M2 lit l'API agrégée sur la période de réception avec un instant de gel « asOf »
    Alors seul le cas verrouillé est servi, avec sa gravité, ses PT et ses produits suspects
    Et aucune PII n'apparaît dans la réponse
    Et une nouvelle lecture au même « asOf » donne le même résultat après une modification ultérieure

  Scénario: Les métriques du sommaire annuel comptent les cas par gravité, produit et PT
    Quand je demande les métriques du sommaire annuel sur 12 mois
    Alors les comptes reprennent les lignes de l'API agrégée

  Scénario: La recherche de cas de littérature par DOI ne renvoie aucune PII
    Étant donné un cas citant un article par son DOI
    Quand M3 cherche ce DOI
    Alors le cas est trouvé avec son numéro et l'index du patient
