# Écarts, déviations et risques résiduels de la rédaction assistée (IA-01)

> Entrée du rapport de validation (gabarit `TPL-M7-VSR.fr.json`). Rédigé par le lot IA-01 L8.

## Résultats (état de la livraison)

- Exigences REQ-IA confirmées couvertes par au moins un test : 18 / 18 (dont un scénario
  d'acceptation chacune, `apps/api/tests/acceptance/ia/redaction-assistee.feature`).
- Décisions du propriétaire du produit du 2026-12-04 appliquées : QO-IA-10 fermée (liste de contrôle
  QA du §7 acceptée telle quelle) ; QO-IA-07 fermée (mention « Rédaction assistée par IA » à
  l'enregistrement de signature, à la piste d'audit et dans les écrans internes seulement, jamais
  dans le rapport remis à Santé Canada ; demande `docs/contract-requests/2026-12-04-ia-qo07.md`).
- Aucun appel réel à un modèle n'a été fait ; tous les essais utilisent `FakeProvider` ou un serveur
  simulé. La qualification du modèle attend son déploiement (`protocoles-oq-pq-ia.md` §2 et §3).

## Écarts et déviations

| # | Écart | Effet | Décision attendue |
|---|---|---|---|
| E1 | Aucune action de signature d'un rapport M2 dans l'interface web (`/reports/{id}/sign-challenge` sans appelant) | La mention IA aux signatures (enregistrement seulement, absente du rapport rendu) est vérifiée par test d'API et affichée dans le panneau de revue, pas par un parcours d'écran jusqu'à la signature | Ajouter l'écran de signature du rapport (M2) puis étendre l'e2e |
| E2 | La barrière de revue IA n'est appliquée que par le flux de rapports M2 ; le chemin de revue générique des documents (M0) ne la consulte pas | Un document rédigé avec l'IA pourrait être mis en revue hors du flux M2 | Brancher `AiReviewGatePort` sur la revue générique ou interdire ce chemin aux documents de RSA |
| E3 | `rsiDocumentVersionId` n'est jamais renseigné sur un rapport | La monographie n'est pas proposée comme source dans l'application réelle (seulement en démonstration et en test) | Ajouter la liaison de la monographie (RSI) au rapport |
| E4 | Ingestion des sources IA sans route HTTP (service seulement) | Articles et avis ingérés par la démonstration ou par traitement, pas par l'interface | Route ou tâche d'ingestion |
| E5 | Modèle de production non choisi (QO-IA-11) | Fonction inutilisable en production | Choix, IQ, OQ du modèle, PQ, approbation AQ |
| E6 | Champs fusionnés du gabarit `TPL-M2-ASR-HC` : le nom de la substance n'est jamais fourni (`substanceName`), l'identifiant s'affiche à la place ; les champs sans donnée portent « [À JUSTIFIER] » | La liste de contrôle QA signale ces valeurs (chiffres non justifiés, « à justifier ») : le relecteur doit les corriger dans l'éditeur avant la QA | M2 : résoudre le nom de la substance et les champs du produit au remplissage du gabarit |
| E7 | **Corrigé au lot L8** : la route de statut des sections exigeait `m2.ai_draft.review`, que le rôle `qa` n'a pas | L'AQ ne pouvait pas faire la QA | Route en lecture, permission de la transition vérifiée par le service ; test `REQ-IA-010` ajouté ; demande `2026-12-04-ia-l8-validation` §4 |

## Risques résiduels

- Le vérificateur garantit des extraits mot pour mot et l'absence de chiffres hors instantané, mais
  pas la justesse clinique de la paraphrase : la relecture humaine (Relue puis QA par une autre
  personne) reste le contrôle principal.
- La performance (taux de rejet, temps) n'est connue qu'après le PQ sur le modèle déployé.
- Revue de la piste d'audit `ai_draft.*` : à chaque RSA rédigé avec l'IA, avant approbation.
