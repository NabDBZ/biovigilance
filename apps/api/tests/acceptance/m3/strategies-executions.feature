# language: fr
# Scénarios de la spec M3 §13 (lot M3-16) ; exécutables : strategies-executions.acceptance.test.ts.
# Données 100 % synthétiques ; réponses PubMed simulées (fichiers fixes, aucun appel réseau).
Fonctionnalité: Stratégies et exécutions

  @REQ-M3-001 @REQ-M3-019
  Scénario: Fréquence de plus de 14 jours refusée sans justification
    Étant donné une stratégie en brouillon pour "oxycodone"
    Quand je fixe la fréquence à 21 jours sans justification
    Alors la réponse est "422 VALIDATION"
    Quand j'ajoute une justification fondée sur le risque
    Alors la stratégie peut être soumise à l'approbation

  @REQ-M3-003 @REQ-M3-004
  Scénario: Termes obligatoires par catégorie
    Étant donné une stratégie sans terme de catégorie "drug_class"
    Quand je la soumets
    Alors la soumission est refusée avec le message i18n "m3.errors.missingTermCategory"

  @REQ-M3-001
  Scénario: Échéance du cycle de recherche
    Étant donné une exécution PubMed terminée sur la fenêtre "2027-01-01 → 2027-01-14" avec une fréquence de 14 jours
    Alors l'échéance "M3_LIT_SEARCH_CYCLE" suivante est le "2027-01-28"

  @REQ-M3-008
  Scénario: Fenêtres contiguës sans écart
    Étant donné une exécution terminée jusqu'au "2027-01-14"
    Et une exécution en échec le "2027-01-21" puis relancée avec succès le "2027-01-23"
    Quand je consulte la couverture du "2027-01-01" au "2027-01-22"
    Alors la liste des écarts est vide

  @REQ-M3-008 @REQ-M3-005
  Scénario: Exécution sans résultat consignée
    Étant donné que PubMed renvoie "Count=0" pour la fenêtre
    Quand l'exécution se termine
    Alors un "SearchRecord" est créé avec "results_count=0"
    Et l'exécution a le statut "completed"

  @REQ-M3-020
  Scénario: Plus de 10 000 notices
    Étant donné que PubMed renvoie "Count=15000" pour la fenêtre "2027-01-01 → 2027-01-31"
    Quand l'exécution démarre
    Alors la fenêtre est divisée en sous-fenêtres de moins de 10 000 notices chacune
    Et l'union des sous-fenêtres couvre exactement la fenêtre d'origine

  @REQ-M3-020
  Scénario: Respect des limites du NCBI
    Étant donné une clé API configurée
    Quand 500 lots EFetch sont demandés
    Alors aucun intervalle d'une seconde ne compte plus de 8 requêtes
    Et chaque requête contient les paramètres "tool", "email" et "api_key"

  @REQ-M3-021 @REQ-M3-008
  Scénario: Import manuel Embase avec preuve
    Étant donné une exécution Embase au statut "manual_pending"
    Quand je téléverse un fichier RIS de 42 notices sans capture d'écran
    Alors l'import est refusé
    Quand je fournis la capture, la date et l'heure d'exécution et le nombre affiché "42"
    Alors l'exécution passe à "completed" et un "SearchRecord" est créé

  @REQ-M3-002 @REQ-M3-022
  Scénario: Revue d'une source locale sans résultat
    Étant donné la revue locale non indexée "Québec Pharmacie"
    Quand je consigne le numéro "vol. 74 n° 1" sans article trouvé
    Alors un "SearchRecord" est créé avec "results_count=0"
    Et la prochaine revue est planifiée
    Et seule PubMed est interrogée par API (aucun site Web externe balayé)
