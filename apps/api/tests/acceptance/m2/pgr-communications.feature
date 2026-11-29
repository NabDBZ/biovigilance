# language: fr
# Scénarios de la spec M2 §13 « PGR et communications » et compléments (lots M2-15 à M2-20, M2-22) ;
# exécutés par pgr-communications.acceptance.test.ts. Données synthétiques.
Fonctionnalité: PGR, veille étrangère et communications

  @REQ-M2-030
  Scénario: Échéance de 90 jours du CSO-tRMP
    Étant donné un PGR "cso_trmp" pour la méthadone avec une lettre de conditions datée du "2027-09-01"
    Alors l'échéance "M2_HC_CSO_TRMP_90D" est le "2027-11-30"
    Et les échéances à 24, 30 et 48 mois sont créées pour les engagements d'études

  @REQ-M2-032
  Scénario: Rapport de diffusion de la CRPS à 14 jours
    Étant donné une CRPS diffusée le "2027-05-10"
    Alors l'échéance "M2_HC_HPRC_DISTRIBUTION_14D" est le "2027-05-24"
    Et le gabarit CRPS est refusé pour une communication non approuvée

  @REQ-M2-027 @REQ-M2-036
  Scénario: PGR d'une présentation administrative, préoccupations ICH E2E et soumission via M6
    Étant donné un PGR de référence avec addenda canadien pour une présentation administrative
    Et une préoccupation « risque identifié important » liée à un signal
    Quand les documents sont signés, le PGR approuvé par le pv_head et soumis
    Alors la soumission M6 porte les versions signées des documents
    Et une demande de clarification reçoit une échéance de 15 jours
    Et la nouvelle version reprend les préoccupations du PGR antérieur

  @REQ-M2-028
  Scénario: Mesures d'un PGR accepté suivies selon leur échéancier
    Étant donné un engagement d'atténuation avec une échéance
    Quand l'échéance est dépassée
    Alors l'engagement passe en retard et une alerte est publiée
    Et il n'est terminé qu'avec une preuve

  @REQ-M2-029
  Scénario: PGR accepté avant le 1er avril 2027 marqué « PGR existant »
    Étant donné un PGR accepté le "2027-03-15"
    Alors il est marqué « PGR existant » au sens des dispositions agiles
    Et un PGR accepté le "2027-04-02" ne l'est pas

  @REQ-M2-035
  Scénario: Sous-traitance : Biomed reste responsable des délais
    Étant donné une mesure étrangère connue d'abord par un partenaire mandaté
    Alors l'échéance de 72 h court depuis la connaissance par le partenaire
    Et un engagement délégué à un partenaire d'un plan conjoint garde un propriétaire Biomed et son échéance

  @REQ-M2-022
  Scénario: Chaque cycle de veille laisse une preuve, même vide
    Étant donné l'autorité "TGA" avec une veille toutes les 24 h
    Quand le connecteur s'exécute sans résultat
    Alors un "M2ForeignWatchRun" et un "SearchRecord" sont créés avec 0 résultat

  @REQ-M2-033
  Scénario: Mise à jour de l'étiquette suivie jusqu'à sa mise en œuvre
    Étant donné un signal évalué dont la décision crée une action « mise à jour de l'étiquette » liée à M5
    Alors la décision est publiée pour M5 avec l'action
    Et le signal ne peut être clos tant que l'action n'est pas terminée
