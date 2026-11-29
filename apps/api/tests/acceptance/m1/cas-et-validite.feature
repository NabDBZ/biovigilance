# language: fr
# Scénarios de la spec M1 §13 couverts par les lots M1-17 et M1-19 ; pas exécutables :
# cas-et-validite.acceptance.test.ts (titres identiques, mêmes étiquettes REQ). Données synthétiques.
Fonctionnalité: Jour 0 et échéance des cas graves canadiens

  @REQ-M1-006
  Scénario: Intake sans patient identifiable
    Étant donné un courriel qui décrit "des patients" sans aucun descripteur
    Quand le spécialiste vérifie la validité
    Alors l'intake passe à "incomplete"
    Et aucune échéance de 15 jours n'est créée
    Et une tâche de suivi est créée

  @REQ-M1-006
  Scénario: Descripteur présent seulement dans le récit
    Étant donné un intake dont l'âge du patient figure uniquement dans le texte libre
    Quand le spécialiste tente de marquer le critère "patient" comme rempli
    Alors le système exige un champ structuré (âge, sexe, initiales ou numéro)

Fonctionnalité: Triage et déclarabilité (contrôles du service des cas)

  @REQ-M1-007
  Scénario: Interdiction de déclasser la gravité du déclarant
    Étant donné une réaction que le déclarant a qualifiée de grave (hospitalisation)
    Quand le médecin évaluateur tente de décocher le critère de gravité
    Alors le système refuse
    Et invite à documenter l'opinion de Biomed dans H.4

  @REQ-M1-008
  Scénario: Cas sollicité d'un programme de soutien aux patients sans causalité
    Étant donné un cas grave venant d'un programme de soutien aux patients
    Quand l'approbation est demandée sans évaluation de causalité
    Alors la transition vers "approval" est refusée

Fonctionnalité: Suivis, amendements et immuabilité

  @REQ-M1-014
  Scénario: Suivi important qui relance l'horloge
    Étant donné un cas déjà soumis et accusé "AA/CA"
    Quand un suivi indiquant le décès du patient est reçu le "2027-05-10"
    Alors une version "followup" est créée avec le jour 0 "2027-05-10"

  @REQ-M1-015
  Scénario: Correction sans information nouvelle
    Étant donné un cas soumis contenant une faute de frappe dans le lot
    Quand le spécialiste crée une version "amendment"
    Alors la version n'a pas de jour 0

  @REQ-M1-031 @REQ-M1-032
  Scénario: Immuabilité d'une version verrouillée
    Étant donné une version approuvée et verrouillée
    Quand une modification directe de la réaction est tentée
    Alors la base refuse la modification
    Et la tentative est journalisée
