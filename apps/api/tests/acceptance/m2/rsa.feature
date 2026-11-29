# language: fr
# Scénarios de la spec M2 §13 (flux du RSA, lot M2-08) et parcours du jalon D5 ; exécutés par
# rsa.acceptance.test.ts.
Fonctionnalité: Calendrier des RSA

  @REQ-M2-005
  Scénario: Un RSA final n'est pas soumis sans demande
    Étant donné un RSA au statut "final" sans demande liée
    Quand un utilisateur "regulatory_affairs" tente de le soumettre
    Alors la réponse est "409 STATE_CONFLICT" avec le message i18n "m2.errors.asrRequiresRequest"

Fonctionnalité: Changement important

  @REQ-M2-003 @REQ-M2-004
  Scénario: Avis sans tarder, sans RSA joint
    Étant donné un RSA en rédaction
    Quand le PSQ conclut "significant_change" le "2027-07-02T14:00:00-04:00"
    Alors un avis "BIO-SCN" est créé avec une échéance "M2_HC_SIG_CHANGE_NOTIFY" au "2027-07-05T14:00:00-04:00"
    Et la soumission de l'avis refuse toute pièce jointe de type RSA

Fonctionnalité: Parcours du RSA (jalon D5)

  @REQ-M2-001 @REQ-M2-003 @REQ-M2-007 @REQ-M2-020 @REQ-M2-034
  Scénario: RSA compilé depuis M1 et M3, conclusion sur le changement important, signé PSQ
    Étant donné un calendrier approuvé, un jeu d'exposition validé et des cas synthétiques dans M1
    Et une synthèse de la littérature de la période dans M3
    Quand les données sont gelées à la DLP, le RSA compilé et rédigé à partir du gabarit
    Et la conclusion sur le changement important rendue
    Et le RSA signé par l'auteur, révisé par le medical_reviewer et approuvé par le pv_head
    Alors le RSA est "final", sa version est verrouillée et l'échéance de 70 jours est satisfaite
    Et l'instantané porte l'exposition en patients-années et la littérature de M3
