# language: fr
Fonctionnalité: Poste de travail PV (lot M1-20, écrans §9.2, §9.4 et §9.8)

  Scénario: La boîte de réception affiche le compte à rebours du jour 0 + 15 jours
    Étant donné une réception par courriel reçue le 4 mars 2027 à 14 h UTC
    Quand je liste la boîte de réception
    Alors la réception porte son échéance indicative calculée par le moteur d'échéances
    Et son texte libre reste masqué

  Scénario: La fiche du cas affiche l'état, l'échéance, le responsable et la prochaine action
    Étant donné un cas grave canadien en saisie
    Quand j'ouvre la fiche du cas
    Alors le bandeau indique l'état, l'échéance la plus proche, le rôle responsable et la prochaine action
    Et les PII du déclarant et du patient sont masquées

  Scénario: Le démasquage des PII exige un motif codé, une permission et laisse une trace d'audit
    Étant donné un cas grave canadien en saisie
    Quand je demande la fiche avec un motif libre
    Alors la demande est refusée
    Quand je demande la fiche avec le motif « medical_assessment »
    Alors les PII sont en clair et la consultation est auditée avec son motif

  Scénario: Le suivi des accusés liste les messages E2B
    Quand je liste les messages E2B
    Alors la réponse respecte le contrat de M1
