# language: fr
@M1 @M1-31
Fonctionnalité: Tableau de bord de conformité (REQ-M1-035)

  @REQ-M1-035
  Scénario: Taux de respect des 15 jours par groupe, retards et causes
    Étant donné des déclarations à temps, en retard après un rejet d'ACK, et une échéance ouverte à J-2
    Quand les indicateurs sont calculés par mois
    Alors le taux, les retards par cause, le délai médian et les cas à J-5 et J-2 sont ceux attendus

  @REQ-M1-035
  Scénario: Indicateurs sur les cas réels d'une période, sans PII
    Étant donné un cas grave avec son échéance de 15 jours et un suivi ouvert
    Quand le tableau de bord est demandé pour la période
    Alors les indicateurs reflètent le cas, le volume par canal et les situations spéciales
    Et la permission « tableau de bord » est exigée

  @REQ-M1-018
  Scénario: L'inscription comme partenaire commercial de Canada Vigilance est un prérequis configuré
    Étant donné le profil Santé Canada de Biomed
    Quand l'identifiant d'expéditeur n'est pas configuré
    Alors l'envoi est signalé non configuré (« UNCONFIGURED ») et le tableau de bord l'indique
