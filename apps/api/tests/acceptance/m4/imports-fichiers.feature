# language: fr
# Lot M4-28 : dépôt de fichiers, lignes en attente en WORM, matérialisation des prévisions du
# concédant, des commandes en souffrance et des inventaires ; exécutable :
# imports-fichiers.acceptance.test.ts. Données 100 % synthétiques.
Fonctionnalité: Imports de fichiers et matérialisation

  @REQ-M4-014 @REQ-M4-054
  Scénario: Fichier CSV avec manifeste, lignes en WORM, acceptation après redémarrage
    Étant donné un fichier CSV de mouvements de stock et son manifeste
    Quand il est déposé
    Alors les lignes validées et le fichier source sont conservés en WORM
    Quand le processus redémarre puis que l'AQ accepte le lot
    Alors les mouvements sont écrits à partir de l'objet WORM

  @REQ-M4-014
  Scénario: Fichier refusé si son empreinte ou son nombre de lignes diffère du manifeste
    Étant donné un manifeste dont l'empreinte ne correspond pas au fichier
    Alors le lot est rejeté en entier

  @REQ-M4-021
  Scénario: Prévisions du concédant, commandes en souffrance et inventaires matérialisés
    Étant donné des fichiers licensor_supply, backorders et inventory_snapshot acceptés
    Alors les prévisions, commandes en souffrance et l'inventaire importé sont écrits
    Et un code de concédant inconnu rejette le lot
