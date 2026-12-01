# Décisions de l'orchestrateur (arbitre M0) — 2026-11-28

Légende : **A** acceptée · **AM** acceptée avec modification · **R** refusée · **D** différée. Les décisions acceptées sont implémentées par le lot **M0-59b « Contrats 0.2.0 »** (agent M0), publié avec les changesets en attente (M0-05, M1-01, M4-00, M6-02).

| Demande | Point | Décision | Motif / modification |
|---|---|---|---|
| m6-contrats | Exports `./m6`, événements `submission.*`, OpenAPI M6 | **A** (fait) | Appliqué au commit « exports du sous-chemin m6 » |
| m4 (consignation) | Exports `./m4`, événements `supply.*` | **A** (fait) | Appliqué à la fusion de M4-00 |
| m1-contrats §1 | Export `./m1`, collecte par `lint-registry.ts`, manifeste M1 réel dans les tests des outils | **A** (export fait) ; reste : manifestes réels dans `tools/contracts/test` | M0-59b |
| m1-contrats §2 | Champ `featureFlags` du manifeste (INT-15) | **A** | Clé `<module>.<flag>`, valeur par défaut prudente obligatoire, lien vers la QO |
| m1-contrats §3 | Métadonnée PII Zod dans le socle | **A** | Le `pii()` local de M1 remonte dans `packages/contracts/src/pii.ts` ; M1 le réexporte |
| m1-contrats §4 | `ScheduleInput.computationOverride` / `notAfter` | **AM** | `notAfter` accepté (plafond par une échéance d'origine) ; un délai propre à une entente passe par la forme `explicit` avec `dueAt` justifié et audité, pas par un override libre |
| m4-formes-echeance | `anchor` avec `atLocalTime` (QO-86) | **A** | `anchor` reçoit `atLocalTime: 'HH:MM'` (HE) ; défaut 23:59:59 ; M4 déclare ensuite `M4_RSD_MONTH_END_COUNT` |
| m4-formes-echeance | Relances 5 j et 10 j de `M4_RECALL_FOLLOWUP_NONRESPONDER` | **AM** | Rappels multiples par `reminders` (décalages) sur une seule règle ; pas de nouveaux codes |
| m6-registres | `M6_DOSSIER_ID_WINDOW`, `M6_CERT_EXPIRY` sont des `offset_before` | **A** | Correction du registre 04 §2 (forme) ; M6 retire le décalage de jour 0 provisoire |
| m6-registres | Classe de conservation 25 ans M6 absente | **A** | Ajout au registre (classe de conservation, INT-10) à rédiger par M6-01 |
| m1 (écarts) | `M1_HC_DOWNGRADE_STOP` = action, pas règle | **A** | Ligne marquée « action (pas de calcul) » au registre ; retirée du décompte des règles datées |
| m1 (écarts) | `M1_PARTNER_RECONCILIATION` en `months` | **A** | Correction du registre |
| m1 (écarts) | `icsr.config.flag_changed` remplacé (INT-15) | **A** | Ligne barrée au registre |
| m6-abonnements | Retrait de 10 abonnements annoncés vers M6 (INT-02 : une soumission ne naît pas d'un événement) | **A** | Colonne 4 corrigée au registre |
| m4-abonnements | 15 endpoints `GET` de lecture et approbation du seuil de perte | **A** | À ajouter au §7 de M4 ; contrats dans M4 (pas de changement socle) |
| QO-84 | « Heures ouvrables » | **D** | Heures d'horloge (prudent) jusqu'à réponse ; aucune nouvelle forme |
| m8-* | Préfixe `stats`, API d'agrégats | **D** | En attente de l'approbation de la spec M8 par Biomed ; M1 a proposé `m1.aggregate.read` pour le compte de service M8 : retenu comme modèle (`<m>.aggregate.read`) |

**Corrections du registre 04** : appliquées dans le même lot M0-59b, avec régénération de `rule-codes.ts` et `event-prefixes.ts` (le lint échoue sinon).
