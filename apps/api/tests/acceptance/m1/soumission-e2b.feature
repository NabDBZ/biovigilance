# language: fr
# Lot M1-27 — Génération, envoi, ACK, rapprochement (spec M1 §3.1 étapes 12-14, §3.4, §13).
# Bac à sable : simulateur M6 local, aucune transmission réelle, données 100 % synthétiques.
Fonctionnalité: Génération E2B, envoi par M6, ACK et rapprochement

  Contexte:
    Étant donné un cas grave canadien approuvé et verrouillé (hospitalisation)
    Et une échéance "M1_HC_SERIOUS_DOMESTIC_ADR_15D" ouverte

  @REQ-M1-002 @REQ-M1-019 @REQ-M1-037 @REQ-M1-039
  Scénario: ACK AA — échéance respectée à la réception officielle
    Quand le système génère et valide le message E2B (XSD de test et règles Santé Canada)
    Et la cheffe PV signe "submitted" avec une réauthentification OIDC fraîche
    Alors M1 demande la soumission par "POST /api/v1/m6/submissions" avec son compte de service
    Et M6 transmet le message au simulateur Canada Vigilance par le canal CVP
    Quand le simulateur renvoie un ACK "AA" daté de la réception officielle
    Alors le message passe à "ack_accepted" et le cas à "acknowledged"
    Et l'échéance est "met" avec "metAt" égal à la réception officielle

  @REQ-M1-039
  Scénario: ACK AE ou AR — tâche critique et nouvel envoi
    Quand le simulateur renvoie un ACK "AE" ou "AR"
    Alors le message passe à "ack_error" ou "ack_rejected" et le cas à "submission_rejected"
    Et une tâche critique est créée pour la cheffe PV
    Et l'échéance d'origine reste ouverte, une échéance de nouvel envoi est programmée
    Et un nouveau message remplace l'ancien ("superseded")

  @REQ-M1-019
  Scénario: Message invalide — aucune soumission
    Quand les identifiants BGRPC ne sont pas configurés
    Alors le message passe à "validation_failed" sans XML et ne peut pas être signé
