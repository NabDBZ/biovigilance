# language: fr
# Tests d'acceptation M6 — exigences confirmées complémentaires (lot M6-28).
# Implémentation : apps/api/test/m6/m6-28-acceptance.test.ts.
Fonctionnalité: Exigences confirmées de M6 sans canal automatisé

  @REQ-M6-004
  Scénario: Lettre de non-répudiation
    Quand le mode direct du CESG est évalué avant la fin de la démarche FDA
    Alors "fda_lnr" est un préalable manquant et aucune lettre n'est suivie pour Santé Canada

  @REQ-M6-020
  Scénario: Lignes directrices fournies sur demande
    Quand la démarche "guidance_documents_received" passe à "production" sans preuve
    Alors elle est refusée ; aucun courriel n'est envoyé automatiquement

  @REQ-M6-026 @REQ-M6-027
  Scénario: ASR et avis de changement important par le CESG
    Quand M2 demande une soumission à "HC_PDD" ou "HC_MHPD"
    Alors le canal par défaut est le CESG en mode paquet et le courriel est refusé pour "HC_MHPD"

  @REQ-M6-031
  Scénario: Rappel au ROEB
    Quand M4 demande l'envoi du formulaire FRM-0356 à "HC_ROEB" par courriel
    Alors le courriel est préparé sans destinataire préréglé

  @REQ-M6-033
  Scénario: INESSS par le portail
    Quand M5 demande un dépôt à "INESSS" par le portail
    Alors une tâche assistée est créée sans URL préréglée

  @REQ-M6-034 @REQ-M6-035
  Scénario: RAMQ et APP par courriel
    Quand M5 demande un envoi à "RAMQ" ou à "pCPA" par courriel
    Alors le courriel est préparé sans envoi réel
