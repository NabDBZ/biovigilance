# Demande de contrat — <sujet court>

- **Date** : AAAA-MM-JJ
- **Demandeur** : M<n> (lot M<n>-NN)
- **Modules impactés** : M0, M<n>
- **Contrat visé** : `@biovigil/contracts` (`<fichier>`, mineure | majeure ; ajout seulement | changement incompatible)

## Besoin

Ce qui manque ou bloque, avec la référence du REQ ou du lot.

## Proposition

Champ, endpoint ou événement proposé (forme exacte, schéma Zod). Aucune PII dans les charges utiles.

## Compatibilité

Ajout compatible (version mineure) ou changement incompatible (version **majeure**, plan de migration
des consommateurs). La CI « différence de contrats » bloque tout changement incompatible sans
incrément majeur.

## Décision (rempli par l'arbitre M0)

- **Décision** : A (acceptée) | AM (acceptée avec modification) | R (refusée) | D (différée)
- **Version publiée** : `@biovigil/contracts@x.y.z` (rempli à la publication ; émet `core.contracts.released`)
