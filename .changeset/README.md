# Changesets — versionnement de `@biovigil/contracts`

Les contrats partagés suivent le versionnement sémantique (`CLAUDE.md` §6, `03_plan_agents.md` §7) :

- **majeure** : retrait ou changement incompatible (valeur d'énumération retirée, champ obligatoire ajouté, champ retiré) ;
- **mineure** : ajout compatible (nouvelle valeur d'énumération, nouveau champ optionnel, nouvel événement) ;
- **correctif** : documentation, correction sans effet sur les types.

Chaque lot qui modifie `packages/contracts` ajoute un fichier `.changeset/<lot>-<sujet>.md` :

```md
---
'@biovigil/contracts': minor
---

[M0-NN] Description du changement.
```

Au moment de la publication (mardi et jeudi au plus, `03_plan_agents.md` §7), l'agent M0 consomme les
changesets (`changeset version`), ce qui met à jour `packages/contracts/CHANGELOG.md` et la version.
