# language: fr
# Scénario de la spec M1 §13 couvert par le lot M1-14 ; pas exécutable :
# meddra-upversion.acceptance.test.ts. Jeu SYNTHETIC — NOT MedDRA (codes 19999xxx).
Fonctionnalité: Partenaires et conformité

  @REQ-M1-020
  Scénario: Changement de version MedDRA
    Étant donné la version "29.1" active et la version "30.0" chargée
    Quand le responsable PV active "30.0" avec une signature électronique
    Alors les nouveaux codages utilisent "30.0"
    Et les versions verrouillées conservent "29.1"
    Et un rapport liste les LLT devenus non courants dans les cas ouverts
