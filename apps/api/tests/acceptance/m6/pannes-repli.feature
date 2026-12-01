# language: fr
# Tests d'acceptation M6 — pannes et repli (lot M6-20).
# Implémentation : apps/api/test/m6/m6-20-outages.test.ts, apps/worker/test/m6-fallback.test.ts.
Fonctionnalité: Pannes de canal et repli

  @REQ-M6-011
  Scénario: Échéance amont menacée par une panne
    Étant donné une soumission par courriel dont l'échéance amont tombe dans 10 heures
    Quand une panne du canal "email" est déclarée
    Alors une tâche de repli "M6_FALLBACK_SWITCH" est créée immédiatement, une seule fois

  @REQ-M6-011
  Scénario: Aucun renvoi après le MDN
    Étant donné une transmission en état "mdn_received"
    Quand un repli est demandé
    Alors il est refusé avec "RESEND_NOT_ALLOWED"

  @REQ-M6-024
  Scénario: Repli lié à la transmission d'origine
    Quand un repli par télécopieur est lancé pendant une panne du courriel
    Alors la nouvelle transmission porte "fallbackOfId" et "outageId"
