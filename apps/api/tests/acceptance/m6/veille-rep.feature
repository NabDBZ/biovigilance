# language: fr
# Tests d'acceptation M6 — veille des versions REP (lot M6-27).
# Implémentation : apps/api/test/m6/m6-27-rep-watch.test.ts, apps/worker/test/m6-watch.test.ts.
Fonctionnalité: Veille hebdomadaire des versions des modèles REP

  @REQ-M6-015
  Scénario: Aucune lecture réseau par défaut
    Étant donné le flag "m6.rep_watch.fetch_enabled" non approuvé et aucune adresse configurée
    Quand la veille du lundi s'exécute
    Alors seule une tâche de vérification manuelle est créée

  @REQ-M6-015
  Scénario: Changement de version simulé
    Étant donné la version "2.1" du modèle RT déjà consignée
    Quand la page indique la version "2.2"
    Alors une observation "changed" est ajoutée et une tâche de revue est créée pour regulatory_affairs
    Et la version n'est pas acceptée automatiquement
