# language: fr
# Tests d'acceptation M8 (spec §13) — statistiques et tableaux de bord consolidés (lot M8-15).
# Exécutables : m8.acceptance.test.ts (titres identiques). Données 100 % synthétiques.
Fonctionnalité: Statistiques et tableaux de bord consolidés

  @REQ-M8-001
  Scénario: Aucune donnée personnelle dans M8
    Quand le canari PII parcourt les réponses de /api/v1/m8 et les dimensions des agrégats
    Alors aucun champ PII n'est trouvé

  @REQ-M8-001
  Scénario: M8 est en lecture seule sur les autres modules
    Quand on examine les permissions du compte de service de M8
    Alors il ne possède que des permissions de lecture d'agrégats, de commande et de documents de M8

  @REQ-M8-002
  Scénario: Une cellule sous le seuil est masquée dans un export externe
    Étant donné le seuil de petits nombres à 5
    Et 3 cas graves en janvier
    Quand j'exporte en CSV pour une audience externe
    Alors la cellule affiche "< 5"
    Et une cellule complémentaire de la même ligne est aussi masquée

  @REQ-M8-002
  Scénario: Le seuil et le périmètre sont paramétrables
    Étant donné le seuil de petits nombres à 3
    Quand j'exporte en CSV pour une audience externe
    Alors les cellules de 1 à 2 sont masquées et celles de 3 ou plus ne le sont pas

  @REQ-M8-003 @REQ-M8-004
  Scénario: Chaque indicateur a une définition approuvée et un test sur le jeu fixe
    Étant donné le jeu de données fixe M8
    Quand je calcule KPI-M8-050 pour M1_HC_SERIOUS_DOMESTIC_ADR_15D en janvier
    Alors la valeur égale la valeur attendue écrite dans la définition
    Et la définition affiche la formule, la source, la période et les exclusions

  @REQ-M8-003
  Scénario: Une définition non approuvée ne peut pas être figée
    Étant donné une définition « proposée »
    Quand je fige un instantané qui l'utilise
    Alors l'action est refusée

  @REQ-M8-005
  Scénario: Un instantané signé est immuable
    Étant donné un instantané figé et signé par la QA
    Quand quelqu'un tente de modifier ses valeurs
    Alors la modification est refusée et la tentative est auditée

  @REQ-M8-006
  Scénario: Le passage au détail respecte les droits du module source
    Étant donné un utilisateur executive_reader
    Quand il demande le passage au détail d'une tuile
    Alors aucun lien de détail n'est proposé

  @REQ-M8-007
  Scénario: Le respect des délais n'utilise que les statuts met et missed
    Étant donné des échéances ouvertes, levées et remplacées
    Quand je calcule le respect des délais par règle
    Alors seules les échéances met et missed entrent dans le calcul, les règles internes à part

  @REQ-M8-008
  Scénario: L'exécution de la veille est comparée à la fréquence de la stratégie
    Étant donné deux stratégies actives (7 j et 14 j) et une stratégie retirée
    Quand je calcule KPI-M8-043 pour février
    Alors 5 exécutions sont réalisées sur 6 attendues

  @REQ-M8-009
  Scénario: Rapport mensuel généré et approuvé
    Étant donné le 1er février
    Quand le rapport de janvier est généré, revu et approuvé
    Alors l'échéance M8_EXEC_MONTHLY_REPORT est marquée met et la version approuvée est visible par executive_reader

  @REQ-M8-010
  Scénario: Les exports, instantanés, signatures et diffusions sont audités
    Quand j'exporte, je fige, je signe et je diffuse
    Alors chaque action figure à la piste d'audit

  @REQ-M8-011
  Scénario: Un taux sans exposition validée est « non disponible »
    Étant donné aucun jeu d'exposition validé
    Quand je calcule le taux pour 1 000 patients-années
    Alors la valeur est non disponible et jamais estimée

  @REQ-M8-012
  Scénario: Le même asOf donne la même valeur
    Étant donné un indicateur calculé à un asOf
    Quand de nouvelles données arrivent après cet asOf
    Alors le recalcul au même asOf donne la même valeur

  @REQ-M8-012
  Scénario: Le rejeu des événements redonne le même état
    Quand les mêmes événements sont rejoués dans un autre ordre avec des doublons
    Alors la projection est identique
