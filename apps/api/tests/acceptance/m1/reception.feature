# language: fr
# Scénarios du lot M1-15 (réception : formulaire, courriel, téléphone) ; pas exécutables :
# reception.acceptance.test.ts. Données synthétiques.
Fonctionnalité: Réception des signalements

  @REQ-M1-034
  Scénario: Un employé déclare un effet indésirable par le formulaire interne
    Étant donné un employé de Biomed sans rôle de pharmacovigilance
    Quand il remplit le formulaire interne avec la date et l'heure de connaissance
    Alors il reçoit un accusé avec le numéro d'intake
    Et l'intake est transmis à la boîte de réception PV avec l'événement "icsr.intake.received"
    Et l'employé ne peut consulter ni l'intake ni le cas ensuite

  @REQ-M1-005 @REQ-M1-032
  Scénario: Les trois canaux créent un intake audité, avec la date de réception du canal
    Étant donné un formulaire interne, un courriel de la boîte PV et un appel saisi a posteriori
    Quand les trois signalements sont reçus
    Alors trois intakes sont créés avec les canaux "web_form", "email" et "phone"
    Et la date de réception est celle de la connaissance, du courriel et de l'appel
    Et chaque création est auditée sans aucune donnée personnelle en clair
