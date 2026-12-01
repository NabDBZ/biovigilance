# language: fr
@M1 @M1-37
Fonctionnalité: Mode dégradé (REQ-M1-022)

  @REQ-M1-022
  Scénario: Exercice simulé : saisie a posteriori avec la date réelle et envoi CIOMS consigné
    Étant donné un épisode d'exercice ouvert par le responsable PV
    Quand deux signalements papier sont saisis après la reprise avec leur date réelle de réception
    Et un envoi CIOMS I par télécopie est consigné
    Alors le jour 0 de chaque réception est la date réelle et non la date de saisie
    Et une tâche de rapprochement est ouverte et l'épisode se clôt avec son rapport

  @REQ-M1-022
  Scénario: Garde-fous de la saisie a posteriori
    Étant donné un épisode ouvert
    Quand une date de réception antérieure au début, ou un second épisode, est tenté
    Alors la saisie est refusée
