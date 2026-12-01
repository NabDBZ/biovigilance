# Écarts, déviations et risques résiduels de M6

> Entrée du rapport de validation (gabarit `TPL-M7-VSR.fr.json` : résultats, écarts et déviations,
> risques résiduels, fréquence de revue de la piste d'audit, décision). Rédigé par le lot M6-29 ;
> le VSR lui-même est produit et approuvé dans M7-08.

## Résultats (état de la livraison)

- Exigences confirmées couvertes par un test : 32 / 32 (REQ-M6-019, 023 et 030 : « à confirmer »).
- Aucune transmission réelle n'a été exécutée ni n'est possible par défaut.

## Écarts et déviations

| # | Écart | Effet | Décision attendue |
|---|---|---|---|
| E1 | Export PDF du journal et rapport PDF/A : doublure texte non PDF/A (`JournalRenderer`) | Export PDF non conforme PDF/A tant que le moteur de M0 n'est pas branché | Brancher le rendu PDF/A de M0 (Gotenberg) |
| E2 | `unmatched_acknowledgement` : `transmissionId` porte l'identifiant de l'accusé | Lecture ambiguë dans le rapport de rapprochement | Demande de contrat : champ `acknowledgementId` |
| E3 | `M6_REP_VERSION_WATCH` non planifiée par le moteur de M0 | Cadence assurée par le travailleur (lundi HE) | Planifier la règle dans M0 |
| E4 | Travailleur M6 non branché dans `WORKER_MODULES` | Repli, rapprochement et veille ne tournent pas encore en production | Fournir un compte de service et un port HTTP vers l'API |
| E5 | Retour de signature d'un écran de M6 absent de la liste blanche (`RETURN_TO_PREFIXES`) | La signature depuis les écrans M6 n'aboutit pas | Demande `2026-11-30-m6-esign-retour-module` |
| E6 | Preuve de `M6_PORTAL_PROOF` : l'identifiant du fichier de preuve sert de `documentId` | À valider avec M0 (document ou fichier) | Confirmer la clé attendue |
| E7 | Transport courriel (Graph ou SMTP) et fournisseur de télécopie non choisis (QO-52, démarche 12) | Envois manuels assistés seulement | Choix, EFVP et ententes écrites |
| E8 | Règles eCTD et mappage PDF de Santé Canada à confirmer (QO-27) | Avertissements au lieu d'erreurs | Confirmer, puis approuver les drapeaux |
| E9 | Tableau de bord : taux à 0 sans donnée (le contrat n'admet pas `null`) | Taux sans donnée indiscernable de 0 % | Contrat : valeurs nulles admises |
| E10 | Format de la page des versions REP inconnu (`parseRepVersions`) | Tâche manuelle si la page n'est pas reconnue | Confirmer le format (QO M6) |

## Risques résiduels

Voir `analyse-risques-m6.md` : R3 (échéance et jour réputé) reste « élevé » tant que les jours fériés
retenus ne sont pas confirmés (liste `CA_FED` + `ON` à confirmer) ; les autres risques sont ramenés à
« faible » ou « moyen » par les contrôles listés.

## Fréquence de revue de la piste d'audit

Revue quotidienne des anomalies de rapprochement (signée par `qa`) ; revue périodique du journal des
transmissions (export CSV/PDF audité) selon la fréquence fixée par M7.

## Décision de mise en production

Mode `package` seulement. Le mode `direct` exige : OQ manuels (cas `OQ-AS2-M1`, `OQ-CVP-M1`, `OQ-EML-M1`,
`OQ-FAX-M1`) exécutés et revus, démarches externes en production, certificat actif, qualification par M7,
double approbation RA + QA et drapeau `m6.direct_mode.enabled` approuvé.
