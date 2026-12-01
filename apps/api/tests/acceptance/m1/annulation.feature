# language: fr
@M1 @M1-28
Fonctionnalité: Annulation et correction d'un cas (REQ-M1-015, REQ-M1-016, REQ-M1-040)

  @REQ-M1-016 @REQ-M1-040
  Scénario: Un doublon confirmé est annulé par une version nullification signée par pv_head
    Étant donné un cas accepté par Santé Canada et son cas principal
    Quand pv_head signe l'annulation avec le motif « duplicate »
    Alors une version nullification verrouillée est créée et le cas passe en nullification_pending
    Et le message E2B porte C.1.11.1 = 1 et, après l'ACK AA, le cas est annulé

  @REQ-M1-016
  Scénario: Annulation refusée sans signature valide ni cas principal
    Étant donné un cas accepté par Santé Canada
    Quand l'annulation d'un doublon est demandée sans cas principal ou par un autre rôle
    Alors elle est refusée et le cas reste acknowledged

  @REQ-M1-015 @REQ-M1-040
  Scénario: Une correction sans renseignement nouveau est un amendement sans nouveau jour 0
    Étant donné un cas accepté par Santé Canada
    Quand un amendement est créé
    Alors la version amendment n'a pas de jour 0
