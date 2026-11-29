# language: fr
# Scénarios de la spec M2 §13 « Calendrier des RSA » ; exécutés par calendrier.acceptance.test.ts.
Fonctionnalité: Calendrier des RSA

  @REQ-M2-001 @REQ-M2-002
  Scénario: Première période depuis la première vente, puis périodes sans écart
    Étant donné la substance "méthylphénidate" avec une IBD au "1998-06-15"
    Et une première vente au Canada du DIN "99999901" le "2027-02-01"
    Quand je génère le calendrier sur 3 périodes
    Alors les périodes sont "2027-02-01 → 2027-06-14", "2027-06-15 → 2028-06-14", "2028-06-15 → 2029-06-14"
    Et aucune période ne dépasse 12 mois
    Et le contrôle d'écart ne signale aucun écart

  @REQ-M2-002
  Scénario: Calendrier refusé en cas d'écart
    Étant donné un calendrier existant dont la dernière période se termine le "2028-06-14"
    Quand je crée un nouveau calendrier commençant le "2028-07-01" pour la même substance
    Alors la création est refusée avec le code "GAP_DETECTED"

  @REQ-M2-002 @REQ-M2-015
  Scénario: Approbation signée du calendrier par le pv_head
    Étant donné un calendrier proposé pour la substance "méthylphénidate"
    Quand le "pv_head" l'approuve avec sa signature électronique
    Alors l'approbation est datée et liée à la signature
    Et un événement d'audit "sign" est enregistré
