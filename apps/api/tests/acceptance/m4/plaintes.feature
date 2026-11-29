# language: fr
# Scénarios de la spec M4 §13 (plaintes qualité) et compléments du lot M4-05 ; exécutables :
# plaintes.acceptance.test.ts. Données 100 % synthétiques.
Fonctionnalité: Plaintes qualité

  @REQ-M4-019
  Scénario: Une plainte avec un effet indésirable crée un cas M1 avec le même jour 0
    Étant donné une plainte reçue le "2027-02-01T09:00:00-05:00"
    Quand elle est triée avec "hasAdverseEvent" à vrai
    Alors l'événement "supply.complaint.adverse_event_detected" est publié avec receivedAt "2027-02-01T09:00:00-05:00"
    Et l'événement ne contient aucun champ PII

  @REQ-M4-016 @REQ-M4-017 @REQ-M4-070
  Scénario: Dossier de plainte, PII chiffrée et masquée, clôture signée par le responsable AQ
    Étant donné une plainte reçue avec le nom et le téléphone d'un plaignant fictif
    Alors le dossier est numéroté "BIO-PQ-2027-000001" et les champs PII sont masqués sans permission
    Et les échéances "M4_COMPLAINT_TRIAGE_1BD" et "M4_COMPLAINT_INVESTIGATION_30D" sont programmées
    Quand l'enquête, la réponse du concédant et la CAPA sont consignées
    Et le responsable AQ clôt la plainte avec une signature "approved"
    Alors la plainte est "closed" et l'événement "supply.complaint.closed" est publié

  @REQ-M4-017
  Scénario: Clôture refusée avant la CAPA
    Étant donné une plainte triée
    Quand le responsable AQ tente de la clore
    Alors la réponse est 409 "M4_INVALID_TRANSITION"

  @REQ-M4-019
  Scénario: Problème de qualité signalé par M1 (INT-05)
    Étant donné l'événement "icsr.case.quality_issue_flagged" d'un cas M1 fictif
    Alors une plainte "received" liée au cas est créée
    Et le même événement relivré ne crée pas de doublon
