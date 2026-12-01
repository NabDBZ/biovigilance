# language: fr
# Scénarios du lot M1-24 (récit) ; pas exécutables : recit.acceptance.test.ts.
# QO-08 : H.1 en anglais et H.5.r en français. Données synthétiques.
Fonctionnalité: Récit du cas

  @REQ-M1-037
  Scénario: Brouillon du récit en anglais (H.1) et en français (H.5.r) depuis le gabarit
    Étant donné une version brouillon d'un cas grave canadien codé dans la version MedDRA fictive "29.1"
    Quand le spécialiste PV demande le brouillon du récit
    Alors H.1 est rédigé en anglais et H.5.r en français selon le gabarit "m1-narrative@1.0.0"
    Et le brouillon ne contient aucune donnée personnelle du déclarant ni du patient
    Et le récit relu est enregistré dans la version, avec audit

  @REQ-M1-037 @REQ-M1-032
  Scénario: Récit contenant le nom du déclarant
    Étant donné une version brouillon dont le déclarant est connu
    Quand le spécialiste PV enregistre un récit qui cite le nom du déclarant
    Alors le système refuse le récit en indiquant la nature et la position de la donnée
    Et la valeur refusée n'apparaît ni dans l'erreur ni dans l'audit
