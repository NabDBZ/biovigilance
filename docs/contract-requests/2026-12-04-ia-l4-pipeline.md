# Demande de contrat — IA-01 L4 : pipeline de génération (écarts et dette)

- **Date** : 2026-12-04
- **Demandeur** : IA-01 (lot L4, `feat/ia-l4`)
- **Modules impactés** : M0, M2, M3, M5
- **Contrat visé** : `@biovigil/contracts` (`src/ai/drafting-api.ts`, mineure ; ajout seulement)

## Déjà intégré par le lot

- `src/ai/drafting-api.ts` (sous-chemin `./ai`) : file `m2.ai_draft`, états, motifs de rejet,
  corps de requête, vues, bilan du travailleur, routes `AI_DRAFT_ROUTES` ; types d'entité audités
  `ai_draft_run` et `ai_draft_section` ajoutés au manifeste de M2 ; libellés et erreurs FR/EN.
- Migration `20261204120000_ia_l4_ai_drafts` (tables `ai_draft_run`, `ai_draft_section`).

## Écart 1 : `apps/api/src/app.module.ts`

`AiDraftingModule.forRoot({ db })` y est monté (avec ses routes), sur le modèle de L3, qui avait
l'accord de l'orchestrateur. **Demande** : confirmer.

## Écart 2 : `ai_draft_run` n'est pas strictement en ajout seulement

L'exécution porte un état (`queued → running → completed|failed`). Un déclencheur n'admet que ces
transitions, fige toutes les colonnes d'identité et interdit DELETE et TRUNCATE. Les sections sont
strictement en ajout seulement. **Demande** : accepter, ou préférer une table d'événements d'état.

## Écart 3 : régénération synchrone

`POST …/sections/{sectionId}/regenerate` s'exécute dans la requête : la consigne libre ne doit
jamais être stockée (seule son empreinte l'est), donc le travailleur ne pourrait pas la relire.
Durée bornée par le délai du fournisseur et `m2.ai.max_output_tokens`.

## Dette 4 : classement des articles M3 par rubrique

`M3ArticleOutcome` n'indique pas la rubrique du RSA (sécurité, efficacité, étude secondaire…).
L4 rattache les articles par résultat M3 confirmé (`valid_case`, `signal_candidate`,
`secondary_data_study`, `asr_relevant`) et les classe par mots-clés
(`config/drafting.config.ts`, `articleCategories`). **Demande M3** : un champ de catégorie de
rubrique RSA sur le résultat, ou un service public `listAsrRelevantArticles(substanceId, période)`.

## Dette 5 : dates des avis M5 et lectures directes

`readers.ts` lit `m5_recall.last_updated`, `m5_regulatory_item.published_at` et
`m3_article_outcome` en lecture seule (prolonge la dette 2 de `2026-12-04-ia-l3-sources.md`).
**Demande M5** : exposer la date de publication dans `getPublicNotice(ref)`.

## Faille du détecteur de PII (corrigée par L4, demande de l'orchestrateur)

`detectPiiKinds` ne repérait pas « la patiente de 45 ans ». Corrigé dans `packages/ai` : personne
au singulier avec ou sans article, « âgé(e) », sans accent, majuscules ; anglais « y.o. », « yr-old ».

## Décisions de l'orchestrateur (2026-12-04)

- Écarts 1 à 3 : acceptés.
- `core.document.edit` du compte de service : accepté sous condition, appliquée dans le code
  (contexte restreint à l'injection, rapport `compiled|drafting`, document lié au rapport,
  suggestions « Assistant IA » seulement, demandeur initiateur de l'audit).

## Limites connues

- Section 3 : pas de source de comparaison avec la RSI précédente ; section 9 : n'utilise pas le
  texte des sections déjà rédigées.
- Plafond mensuel de jetons calculé sur le mois UTC.

## Décision (rempli par l'arbitre M0)

- **Décision** :
- **Version publiée** :
