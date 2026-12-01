# language: fr
# Scénarios du lot M1-23 (causalité) ; pas exécutables : causalite.acceptance.test.ts.
# Données synthétiques.
Fonctionnalité: Causalité

  @REQ-M1-008
  Scénario: Cas sollicité évalué avant l'approbation
    Étant donné un cas grave venant d'un programme de soutien aux patients, en revue médicale
    Quand le médecin évaluateur enregistre l'évaluation OMS-UMC "possible" pour chaque couple produit suspect × réaction
    Alors la possibilité raisonnable de lien causal est retenue
    Et la revue médicale signée fait passer le cas à "approval"

  @REQ-M1-008
  Scénario: Opinion du déclarant respectée
    Étant donné un cas sollicité que Biomed juge "unlikely" selon OMS-UMC
    Et un déclarant qui considère l'effet lié au produit
    Quand le médecin évaluateur enregistre les deux évaluations
    Alors la possibilité raisonnable de lien causal est retenue pour la déclarabilité
    Et Biomed ne peut pas enregistrer « non » pour une catégorie OMS-UMC qui laisse une possibilité raisonnable
