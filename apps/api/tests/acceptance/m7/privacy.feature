# language: fr
# Tests d'acceptation M7 (spec §13) — Loi 25 : EFVP, communications hors Québec, incidents (lots M7-24, M7-25).
# Exécutables : privacy.acceptance.test.ts (titres identiques). Données synthétiques.
Fonctionnalité: Loi 25

  @REQ-M7-040 @REQ-M7-036
  Scénario: Communication hors Québec sans EFVP
    Étant donné le fournisseur "Rusan Pharma" avec dataOutsideQuebec=true
    Et aucune EFVP approuvée ni entente écrite liée
    Quand pv_head active l'échange de données SDEA
    Alors l'activation est refusée avec "m7.errors.art17_efvp_required"

  @REQ-M7-036 @REQ-M7-040 @REQ-M7-035 @REQ-M7-041
  Scénario: Une EFVP hors Québec approuvée par le responsable permet le flux
    Étant donné une EFVP "outside_quebec" sans évaluation du régime juridique
    Quand le responsable tente de l'approuver
    Alors l'action est refusée
    Quand le régime juridique est évalué et la conclusion adéquate
    Alors le responsable l'approuve par signature, la revue est planifiée à 24 mois
    Et le flux vers l'Inde lié à une entente signée est actif

  @REQ-M7-037 @REQ-M7-039 @REQ-M7-038 @REQ-M7-034
  Scénario: Incident de confidentialité à risque sérieux
    Étant donné un incident signalé : un courriel contenant des initiales de patient envoyé au mauvais destinataire
    Quand privacy_officer conclut à un risque de préjudice sérieux
    Alors les gabarits d'avis à la CAI et aux personnes sont générés
    Et le registre contient les 8 éléments requis
    Et retentionUntil est au moins 5 ans après awareAt

  @REQ-M7-039 @REQ-M7-037
  Scénario: Le registre exporté est complet et les textes restent masqués dans les vues
    Étant donné un incident à faible risque, évalué et clos
    Quand le responsable exporte le registre
    Alors l'export CSV contient l'incident en clair et l'export est audité
    Et la vue de l'incident masque les textes libres
