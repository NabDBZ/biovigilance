# language: fr
Fonctionnalité: Conservation, destruction et export vers un partenaire

  @REQ-M0-042 @REQ-M0-048
  Scénario: Destruction refusée avant l'échéance
    Étant donné un document de classe "PV_RECORDS_25Y" créé le "2027-03-01"
    Quand une demande de destruction le vise le "2040-01-01"
    Alors la demande est refusée pour cause de période de conservation non échue

  @REQ-M0-061 @REQ-M0-048
  Scénario: Destruction contrôlée avec effacement cryptographique
    Étant donné un document admissible, sans gel juridique
    Quand le propriétaire et l'AQ approuvent la destruction par signature
    Alors les fichiers sont supprimés et la clé de données est détruite
    Et une fiche résiduelle et un certificat de destruction subsistent
    Et les événements d'audit restent vérifiables, avec les PII illisibles

  @REQ-M0-048
  Scénario: Un gel juridique bloque la destruction
    Étant donné un document admissible placé sous gel juridique
    Quand une demande de destruction le vise
    Alors la demande est refusée tant que le gel n'est pas levé

  @REQ-M0-058
  Scénario: Paquet contenant des PII vers un partenaire hors Québec
    Étant donné une organisation partenaire située en Inde, sans autorisation de transfert
    Quand un utilisateur génère un paquet ZIP qui contient un document "restricted_pii" pour ce partenaire
    Alors la réponse est "TRANSFER_NOT_AUTHORIZED"
    Quand une autorisation de transfert valide (EFVP + entente) est enregistrée
    Alors le paquet est généré et l'export est audité avec la destination
