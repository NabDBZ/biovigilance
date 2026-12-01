# language: fr
Fonctionnalité: Import de la documentation antérieure

  @REQ-M0-038 @REQ-M0-039 @REQ-M0-050
  Scénario: Import d'un lot avec procès-verbal de transfert
    Étant donné un lot de 3 PDF, 1 DOCX et 1 courriel avec 2 pièces jointes
    Quand le lot est ingéré
    Alors chaque original est conservé intact avec son SHA-256
    Et le courriel produit 2 items enfants
    Quand tous les items sont confirmés ou exclus avec motif et que le lot est clos
    Alors un procès-verbal de transfert listant les comptes et les hachages est généré pour signature par l'AQ

  @REQ-M0-036
  Scénario: Doublon détecté à l'import
    Étant donné un fichier déjà importé
    Quand le même fichier est déposé dans un nouveau lot
    Alors l'item est marqué "duplicate" et lié à l'item d'origine

  @REQ-M0-060
  Scénario: PII suspectées dans un document antérieur
    Étant donné un PDF synthétique qui contient une date de naissance et la mention "patient"
    Quand il est importé
    Alors l'item est marqué "PII suspectées" et proposé avec la confidentialité "restricted_pii"
    Et son texte n'est pas indexé avant confirmation

  @REQ-M0-038
  Scénario: PDF numérisé rendu consultable par OCR
    Étant donné un PDF numérisé synthétique sans couche texte
    Quand il est importé
    Alors son texte est reconnu avec un score de confiance et l'original reste intact
