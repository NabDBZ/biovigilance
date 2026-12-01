# language: fr
@M1 @M1-30
Fonctionnalité: Exports CIOMS I et listes linéaires (REQ-M1-022, REQ-M1-029, REQ-M1-030)

  @REQ-M1-022
  Scénario: CIOMS I en PDF/A ou DOCX, en français et en anglais, PII masquée
    Étant donné un cas grave avec hospitalisation
    Quand le spécialiste exporte le CIOMS I en "fr" puis en "en"
    Alors le document porte les 24 champs et la case « hospitalisation » cochée
    Et le fichier DOCX est valide et le PDF/A est conforme (soffice et contrôle pdf-lib)
    Et chaque export est audité avec l'empreinte du fichier

  @REQ-M1-029 @REQ-M1-030
  Scénario: Liste linéaire filtrée pour une extraction (rapport de synthèse, sommaire annuel)
    Étant donné trois cas de périodes et de gravités différentes
    Quand l'extraction est demandée avec une période et le filtre « grave »
    Alors seuls les cas voulus sont listés, sans PII, avec leurs codes MedDRA
    Et le CSV neutralise les formules de tableur

  @REQ-M1-022
  Scénario: Un export exige la permission et un moteur de rendu
    Étant donné un utilisateur sans la permission d'export
    Quand il exporte
    Alors l'export est refusé
