# language: fr
# Tests d'acceptation M6 — télécopieur (lot M6-19).
# Implémentation : apps/api/test/m6/m6-19-fax.test.ts.
Fonctionnalité: Télécopieur sans transmission réelle par défaut

  @REQ-M6-024
  Scénario: Canada Vigilance par télécopieur
    Quand M1 demande un envoi par télécopieur à l'autorité "HC_CV"
    Alors la page de garde sans renseignement personnel est conservée en WORM
    Et aucun numéro n'est préréglé et aucune télécopie n'est envoyée

  @REQ-M6-024
  Scénario: Saisie manuelle consignée
    Quand l'utilisateur consigne l'envoi sans rapport de transmission
    Alors la consignation est refusée avec "FAX_REPORT_REQUIRED"
