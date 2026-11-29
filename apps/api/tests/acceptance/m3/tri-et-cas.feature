# language: fr
# Scénarios de la spec M3 §13 (lot M3-16) ; exécutables : tri-et-cas.acceptance.test.ts.
Fonctionnalité: Dédoublonnage

  @REQ-M3-006
  Scénario: Même PMID dans deux exécutions
    Étant donné l'article PMID "99000001" déjà trié au niveau 1
    Quand une nouvelle exécution le récupère de nouveau sans modification
    Alors la notice est marquée "duplicate_prior" et n'entre pas dans la file L1

  @REQ-M3-006
  Scénario: Cas déjà présent dans M1
    Étant donné un cas M1 dont la référence de littérature a le DOI "10.9999/synthetic.001"
    Quand une issue "valid_case" est proposée pour cet article et ce patient
    Alors le système propose de lier le cas existant au lieu d'en créer un nouveau

Fonctionnalité: Jour 0 et validité des cas

  @REQ-M3-010
  Scénario: Jour 0 à la récupération de la notice
    Étant donné une notice récupérée le "2027-02-03T07:00:00Z" dont le résumé réunit les 4 critères
    Quand le PSQ confirme l'issue "valid_case"
    Alors le jour 0 est le "2027-02-03" avec la base "notice_retrieval"
    Et M1 reçoit ce jour 0, ce qui donne une échéance de 15 jours au "2027-02-18"

  @REQ-M3-010 @REQ-M3-017
  Scénario: Jour 0 à la réception par un tiers
    Étant donné un article transmis par le fournisseur de veille, reçu par lui le "2027-03-01"
    Et saisi dans BioVigil le "2027-03-04"
    Alors le jour 0 proposé est le "2027-03-01" avec la base "contractor_receipt"

  @REQ-M3-009
  Scénario: Un cas par patient identifiable
    Étant donné un article qui décrit 3 patients identifiables ayant eu une réaction au tapentadol
    Quand je confirme les issues
    Alors 3 issues "valid_case" (patients 1, 2 et 3) sont créées et transmises à M1

  @REQ-M3-009
  Scénario: Critère manquant
    Étant donné un article qui mentionne « quelques patients » sans détails
    Quand je propose "invalid_case" sans critère manquant
    Alors la réponse est "422 VALIDATION"

  @REQ-M3-011
  Scénario: Cas étranger, marque non identifiée, hors du pays de commercialisation
    Étant donné un cas survenu en Allemagne, méthylphénidate, sans marque
    Et des DIN Biomed commercialisés seulement au Canada
    Quand l'assistant d'attribution s'exécute
    Alors il propose "excluded_not_own_product" avec le critère "country_of_marketing"

  @REQ-M3-011 @REQ-M3-012
  Scénario: Cas canadien, marque non identifiée
    Étant donné un cas survenu au Canada, méthadone, sans marque
    Quand l'assistant d'attribution s'exécute
    Alors il propose "valid_case" avec "presumedOwnProduct" à vrai
    Et la charge utile envoyée à M1 contient la mention « marque non identifiée »

  @REQ-M3-012
  Scénario: Produit d'un autre titulaire suspecté par l'auteur
    Étant donné un article où l'auteur suspecte un autre médicament que l'oxycodone
    Alors l'issue proposée est "other_mah_product_suspected" et aucun cas M1 n'est créé

  @REQ-M3-014 @REQ-M3-015
  Scénario: Étude sur données secondaires
    Étant donné une étude de cohorte sur base de données administratives
    Quand je choisis l'issue "secondary_data_study"
    Alors aucun cas M1 n'est créé
    Et l'événement "literature.asr_finding.recorded" est émis

  @REQ-M3-015
  Scénario: Signal potentiel transmis à M2
    Étant donné une série de cas publiée qui suggère une nouvelle association avec la lisdexamfétamine
    Quand le PSQ confirme l'issue "signal_candidate"
    Alors l'événement "literature.signal_candidate.raised" est émis avec la citation

  @REQ-M3-007 @REQ-M3-018
  Scénario: Situation particulière et traduction transmises
    Étant donné un article en allemand sur une surdose pendant la grossesse avec une traduction exacte jointe
    Quand le PSQ confirme l'issue "valid_case"
    Alors M1 reçoit la traduction jointe et la copie de l'article
