# language: fr
# Tests d'acceptation M6 — profil, contacts, dossiers (lot M6-03).
# Implémentation : apps/api/test/m6/m6-03-profile-dossiers.test.ts.
Fonctionnalité: Profil de l'entreprise et dossiers

  @REQ-M6-015
  Scénario: Profil et contacts réglementaires
    Étant donné le profil de Biomed avec le numéro de compagnie REP "123456"
    Quand regulatory_affairs ajoute un contact puis le supprime avec une raison
    Alors le contact est supprimé logiquement et la piste d'audit ne contient aucune coordonnée
    Et read_only_auditor voit les coordonnées masquées

  @REQ-M6-016
  Scénario: Demande de numéro de dossier dans la fenêtre de 8 semaines
    Étant donné un dépôt prévu dans plus de 8 semaines
    Quand regulatory_affairs demande un numéro de dossier
    Alors la demande est refusée avec le motif "DOSSIER_ID_REQUEST_TOO_EARLY"
    Et une demande dans la fenêtre crée la tâche et l'échéance "M6_DOSSIER_ID_WINDOW"
    Et l'attribution du numéro marque l'échéance respectée
