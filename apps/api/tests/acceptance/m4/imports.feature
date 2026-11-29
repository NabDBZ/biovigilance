# language: fr
# Spec M4 §13, §12-4 et lot M4-04 (pipeline d'import) ; exécutable : imports.acceptance.test.ts.
# Données 100 % synthétiques.
Fonctionnalité: Imports de stocks et de ventes

  @REQ-M4-061
  Scénario: Vente importée sans commande écrite signalée
    Étant donné un fichier stock_movements avec une vente de Bio-Oxycodone sans written_order_ref
    Quand le lot est validé
    Alors un avertissement "W_MISSING_WRITTEN_ORDER" est produit et apparaît au tableau de bord

  @REQ-M4-014 @REQ-M4-054
  Scénario: Intégrité des imports : rejet complet, hachage, idempotence, acceptation
    Étant donné un lot dont une ligne rend un solde négatif
    Alors le lot est rejeté en entier ("E_NEGATIVE_BALANCE")
    Et un lot dont le hachage ne correspond pas est rejeté ("E_HASH_MISMATCH")
    Quand un lot valide est déposé deux fois puis accepté
    Alors le second dépôt rend le même lot, les mouvements sont écrits et "supply.import.batch_accepted" est publié
