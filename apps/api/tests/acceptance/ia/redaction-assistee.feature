# language: fr
# Scénarios d'acceptation de la rédaction assistée du RSA (IA-01 §13, lot L8) ; exécutés par
# redaction-assistee.acceptance.test.ts. FakeProvider seulement (aucun appel réel), données
# synthétiques (produit fictif « Velquorastat »).
Fonctionnalité: Assistant de rédaction IA du RSA

  @REQ-IA-001 @REQ-IA-002
  Scénario: L'assistant est désactivé par défaut et réservé aux personnes autorisées
    Étant donné un RSA "hc_asr" compilé et l'indicateur "m2.ai.asr_drafting.enabled" à sa valeur prudente
    Quand le spécialiste PV demande un brouillon
    Alors la demande est refusée et aucune exécution n'est créée
    Et une personne sans "m2.ai_draft.request" est refusée même avec l'indicateur actif

  @REQ-IA-003 @REQ-IA-004 @REQ-IA-005 @REQ-IA-015
  Scénario: Seules les sources cochées, publiques et sans PII partent vers le modèle
    Étant donné l'indicateur actif et le fournisseur "fake"
    Quand le spécialiste PV décoche l'article pédiatrique et demande le brouillon des sections 1 et 6.5
    Alors aucun paquet envoyé ne contient l'article décoché ni le résumé de cas avec un âge de patient
    Et chaque élément envoyé est d'un type de la liste blanche
    Et l'audit garde les identifiants et empreintes des passages, jamais leur texte

  @REQ-IA-006 @REQ-IA-007 @REQ-IA-008
  Scénario: Le brouillon arrive en suggestions citées mot pour mot
    Quand le brouillon est prêt
    Alors chaque phrase de l'assistant est une suggestion « Assistant IA »
    Et chaque citation reprend mot pour mot un passage enregistré, avec son empreinte
    Et la section ne peut pas être marquée « Relue » tant qu'une suggestion reste à traiter

  @REQ-IA-009 @REQ-IA-010 @REQ-IA-011 @REQ-IA-012
  Scénario: Relue puis QA faite par deux personnes différentes, barrière levée, mention IA
    Étant donné un brouillon prêt et la barrière fermée
    Quand le relecteur accepte les suggestions, ouvre chaque citation et marque les sections « Relue »
    Et le relecteur tente la QA de sa propre section
    Alors la QA est refusée (séparation des tâches)
    Quand une autre personne confirme la liste de contrôle et marque « QA faite »
    Alors la barrière est levée et la mise en revue est permise
    Et la mention « Rédaction assistée par IA » cite le modèle et la version des consignes

  @REQ-IA-012 @REQ-IA-016
  Scénario: La mention IA reste dans BioVigil et n'est pas dans le rapport remis à Santé Canada
    Étant donné un RSA rédigé avec l'assistant, dont les sections sont « QA faite »
    Quand les signatures « rédigé », « revu » et « approuvé » sont apposées par des personnes
    Alors chaque enregistrement de signature porte la mention, réservée à l'enregistrement
    Et la piste d'audit la conserve avec chaque signature
    Quand le rapport final est rendu (contenu accepté + page de signatures, comme le PDF/A)
    Alors aucune partie du rapport (corps, page de signatures, en-têtes, pieds, propriétés) ne contient la mention, l'auteur « Assistant IA » ni le libellé d'une raison de signature

  @REQ-IA-018 @REQ-IA-015
  Scénario: Régénérer une section ramène au brouillon sans conserver la consigne
    Étant donné une section « QA faite »
    Quand le relecteur la régénère avec la consigne "Plus court."
    Alors la section revient à « Brouillon IA » et la consigne n'est conservée que par son empreinte

  @REQ-IA-016
  Scénario: Le rendu final ne garde que les citations d'articles, numérotées comme l'annexe 7
    Étant donné un brouillon dont les suggestions sont acceptées
    Quand le rapport est rendu en DOCX
    Alors les appels de monographie, d'avis et de données internes sont omis
    Et chaque article cité sort en "(n)", sans attribut interne

  @REQ-IA-017
  Scénario: Le fournisseur auto-hébergé refuse toute configuration non sûre et toute sortie invalide
    Étant donné le fournisseur "self_hosted" avec un point de terminaison interne simulé
    Quand l'hôte n'est pas dans la liste blanche, ou que le jeton exigé manque
    Alors le fournisseur est « non configuré » et aucun appel n'est fait
    Quand le serveur renvoie une sortie qui ne respecte pas le schéma
    Alors l'appel échoue en "invalid_output" sans le texte produit
