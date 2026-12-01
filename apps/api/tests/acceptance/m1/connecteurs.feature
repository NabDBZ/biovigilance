# language: fr
@M1 @M1-16
Fonctionnalité: Connecteurs de réception : M4, partenaires, Canada Vigilance, sources Internet et hôpitaux

  @REQ-M1-041
  Scénario: Une plainte qualité avec effet indésirable de M4 crée un intake, une seule fois
    Étant donné l'événement "supply.complaint.adverse_event_detected"
    Quand il est livré deux fois
    Alors un seul intake "quality_complaint" existe avec la date de réception de la plainte

  @REQ-M1-017 @REQ-M1-013
  Scénario: Import d'un fichier E2B partenaire avec reprise sur erreur
    Étant donné un fichier E2B R3 synthétique contenant un ICSR
    Quand le fichier est importé deux fois
    Alors un intake "partner" est créé, et rejouer l'import n'en crée pas d'autre

  @REQ-M1-009
  Scénario: Un cas trouvé sur Internet ou les médias sociaux est évalué comme les autres
    Étant donné un signalement reçu par le canal "social_media"
    Quand le spécialiste contrôle la validité
    Alors les mêmes critères minimaux s'appliquent et le cas est non sollicité

  @REQ-M1-012
  Scénario: L'extrait Canada Vigilance est facultatif, jamais balayé ni soumis
    Étant donné le connecteur "regwatch.cv_extract.loaded" sans index configuré
    Quand l'extrait est chargé par M5
    Alors M1 ne fait rien et le trace
    Et avec l'index actif, les numéros AER servent aux doublons sans créer de cas

  @REQ-M1-036
  Scénario: Un cas reçu d'un hôpital est un cas spontané ordinaire
    Étant donné un signalement reçu par le canal "hospital"
    Quand il est validé
    Alors le jour 0 et le délai de 15 jours sont ceux de tout cas spontané
