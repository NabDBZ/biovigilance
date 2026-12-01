# language: fr
# Scénarios du lot M1-13 (MedDRA : chargement et recherche) ; pas exécutables :
# meddra.acceptance.test.ts. Jeu de fichiers SYNTHETIC — NOT MedDRA (codes 19999xxx).
Fonctionnalité: MedDRA, chargement et recherche

  @REQ-M1-020
  Scénario: Chargement d'une version MedDRA depuis les fichiers ASCII au format MSSO
    Étant donné les archives ZIP anglaise et française de la version fictive "29.1"
    Quand l'administrateur système charge la version
    Alors la version "29.1" est enregistrée sans être active
    Et les sommes SHA-256 des 18 fichiers et les comptes de termes par niveau sont tracés dans l'audit

  @REQ-M1-020 @REQ-M1-021
  Scénario: Recherche d'un LLT en français et codage dans la version active
    Étant donné la version fictive "29.1" active
    Quand le spécialiste PV cherche "cephalee" en français
    Alors le LLT est proposé avec son PT et son SOC primaire en français
    Et le codage enregistre la version "29.1", le LLT, le PT et le SOC primaire
    Et un LLT non courant est refusé pour un nouveau codage

  @REQ-M1-043
  Scénario: Aucun fichier MedDRA réel dans le dépôt
    Étant donné l'absence de licence MedDRA pour le développement
    Quand on inspecte les fichiers ASCII du dépôt
    Alors seuls les fichiers du jeu "SYNTHETIC — NOT MedDRA" sont présents
    Et tous leurs codes sont dans la plage fictive 19999xxx
