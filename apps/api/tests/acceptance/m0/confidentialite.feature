# language: fr
# Lot M0-53 : confidentialité et signaux Loi 25 ; exécutable : confidentialite.acceptance.test.ts.
# Données 100 % synthétiques.
Fonctionnalité: Confidentialité et signaux Loi 25

  @REQ-M0-053
  Scénario: Le responsable de la protection des RP est publié à partir d'un paramètre
    Étant donné le paramètre "privacy.officer"
    Alors la page Confidentialité affiche le titre et les coordonnées
    Et sans paramètre, elle indique que le responsable n'est pas désigné

  @REQ-M0-054
  Scénario: Règles de conservation versionnées et approuvées
    Quand l'AQ modifie la durée d'une classe de conservation
    Alors une demande de changement est requise, une nouvelle version de la classe est créée
    Et les règles en vigueur s'exportent

  @REQ-M0-055
  Scénario: Inventaire des PII et des flux
    Quand l'inventaire est construit à partir des manifestes
    Alors chaque entité à PII porte sa classe de conservation
    Et chaque flux hors Québec exige une EFVP

  @REQ-M0-056
  Scénario: Signal d'incident de confidentialité potentiel
    Quand un utilisateur démasque des PII sur plus de 20 enregistrements en 10 minutes
    Alors l'événement "core.security.privacy_incident_suspected" est publié vers M7
    Et le responsable de la protection des RP est notifié sans PII

  @REQ-M0-057
  Scénario: Classe de conservation du registre des incidents
    Alors la classe "PRIVACY_INCIDENT_REGISTER" existe avec une durée minimale de 5 ans et la base « RIC art. 8 »

  @REQ-M0-062
  Scénario: Recherche par index aveugle pour une demande d'accès
    Quand une personne est recherchée par courriel
    Alors seuls ses enregistrements sont retrouvés, sans valeur en clair
