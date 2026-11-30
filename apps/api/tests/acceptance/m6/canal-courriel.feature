# language: fr
# Tests d'acceptation M6 — canal courriel (lot M6-17).
# Implémentation : apps/api/test/m6/m6-17-email.test.ts, packages/gateway/test/email.test.ts.
Fonctionnalité: Canal courriel sans envoi réel par défaut

  @REQ-M6-028
  Scénario: Courriel préparé sans envoi réel
    Étant donné le flag "m6.email.enabled" non approuvé et aucune adresse configurée
    Quand une demande de licence au BSC est mise en file par courriel
    Alors la transmission passe à "manual_pending" avec un .eml conservé en WORM et son Message-ID
    Et aucun courriel n'est envoyé

  @REQ-M6-028
  Scénario: Réponse automatique rapprochée
    Étant donné un courriel envoyé avec le Message-ID connu
    Quand la réponse automatique est importée
    Alors elle est rapprochée de la transmission par In-Reply-To

  @REQ-M6-024
  Scénario: Courriel refusé pour Canada Vigilance
    Quand M1 demande un envoi par courriel à l'autorité "HC_CV"
    Alors la demande est refusée avec "CHANNEL_NOT_ALLOWED"
