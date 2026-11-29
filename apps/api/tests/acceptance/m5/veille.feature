# language: fr
# Spec M5 §13 — veille concurrentielle et réglementaire (lots M5-07, M5-26, M5-27).
# Les exécutions proviennent du moteur des connecteurs du travailleur (jeux figés synthétiques,
# aucun appel réseau, QO-57) ; elles sont appliquées par l'API de M5.
Fonctionnalité: Veille concurrentielle et réglementaire du module M5

  @REQ-M5-001 @REQ-M5-027
  Scénario: Nouveau générique concurrent dans la BDPP
    Soit « lisdexamfetamine » dans la liste de veille avec le rôle « our_molecule »
    Quand le connecteur S01 trouve un drug_code inconnu dont le statut est « Marketed »
    Alors une alerte « new_din » de gravité « high » est créée une seule fois
    Et un SearchRecord est créé pour l'exécution, avec la réponse brute hachée

  @REQ-M5-002
  Scénario: Mise à jour des étiquettes du titulaire
    Soit le DIN 02513889 du concédant suivi dans la liste de veille avec le rôle « licensor »
    Quand le connecteur S01 détecte un changement de « last_update_date »
    Et que l'alerte « label_update » est triée « actionable » le 2028-09-01
    Alors une échéance « M5_LABEL_SYNC_LICENSOR_30D » est créée pour le 2028-10-01

  @REQ-M5-024 @REQ-M5-027
  Scénario: Rappel de type I sur une de nos molécules
    Soit le fichier SCRSAMDonneesOuvertes.json qui contient un rappel « Type I » visant « hydromorphone »
    Quand le connecteur S09 s'exécute
    Alors une alerte « recall » de gravité « critical » est créée
    Et l'événement « regwatch.recall.detected » est publié pour M4

  @REQ-M5-027
  Scénario: Échec d'un connecteur et mode dégradé
    Soit le connecteur S05 en échec 2 fois de suite
    Alors une alerte « connector_failure » est créée
    Quand un utilisateur « regulatory_affairs » téléverse le fichier de la source
    Alors l'exécution est enregistrée avec le statut « manual » et un SearchRecord attribué à cet utilisateur

  @REQ-M5-026
  Scénario: Classement d'un projet de règlement
    Soit un avis de la Partie I qui modifie le RSD, avec une date limite de commentaires dans 25 jours
    Quand le connecteur S11 le détecte
    Alors l'élément reçoit un score de 2 + 2 + 1 = 5 si sa portée vaut 2, et l'impact « high »
    Et une échéance « M5_REGCHANGE_COMMENT » est créée 7 jours avant la date limite

  @REQ-M5-027
  Scénario: Disparition d'une entrée de la GSUR
    Soit une entrée « Semaglutide — SYNTH Pharmacare Canada Inc. — 2026-09 » chargée depuis la liste au 2026-09-30
    Quand la liste suivante ne contient plus cette entrée
    Alors l'entrée reçoit une date « removedFromListAsOf »
    Et une alerte « gsur_removed » est créée

  @REQ-M5-004 @REQ-M5-028
  Scénario: Changement de frais détecté
    Soit la page des frais d'examen modifiée avec un nouveau montant pour la présentation administrative
    Quand le connecteur S14 la détecte
    Alors une version « proposed » du frais HC_FEE_ADMIN_SUB est créée
    Et elle n'est pas utilisée dans les calculs tant qu'une 2e personne ne l'a pas vérifiée
