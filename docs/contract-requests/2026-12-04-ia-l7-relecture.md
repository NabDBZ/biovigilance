# Demande de contrat — Relecture et QA du brouillon de l'assistant (IA-01 L7)

- **Date** : 2026-12-04
- **Demandeur** : IA (lot IA-01 L7)
- **Modules impactés** : M2 (rapports, workflow, écrans), M0 (registre de configuration, éditeur,
  rendu PDF de la page de signatures), IA L6 (visionneuse)
- **Contrat visé** : `@biovigil/contracts` (`ai/review-api.ts`, `ai/config.ts`, `m2/manifest.ts` ;
  mineure ; ajout seulement)

## Besoin

IA-01 §7 : chaque section rédigée par l'assistant suit Brouillon IA → En relecture → Relue → QA
faite ; la QA est faite par une autre personne que le relecteur ; une liste de contrôle QA par
section ; la mise en revue (`in_review`) est refusée tant que les sections ne sont pas *QA faite* ;
la mention « Rédaction assistée par IA » est inscrite au manifeste de signature. L'IA ne signe
jamais.

## Proposition (déjà implémentée sur `feat/ia-l7`)

1. **Routes** (`AI_REVIEW_ROUTES`, ajoutées à `apps/api/src/app.module.ts` à côté de
   `AI_DRAFT_ROUTES`) :
   - `GET /api/v1/m2/reports/{reportId}/ai-draft-sources` (`m2.ai_draft.request`, flag
     `m2.ai.asr_drafting.enabled`) : sources candidates de l'écran de confirmation ;
   - `GET /api/v1/m2/reports/{reportId}/ai-review` (`m2.ai_draft.read`) : statuts, liste de
     contrôle évaluée, barrière, mention IA ;
   - `POST /api/v1/m2/reports/{reportId}/ai-review/sections/{sectionId}/status`
     (`m2.ai_draft.review` ; `qa_done` : `m2.ai_draft.qa` et autre personne que le relecteur) ;
   - **`POST /api/v1/m2/reports/{reportId}/ai-review/citations/opened`** (`m2.ai_draft.review`,
     201) : journalise l'ouverture d'une citation (`passageId`, `sourceDocumentId`, `sourceType`,
     `sha256`, `sectionId?`). **Appelée par la visionneuse du lot L6** (`onViewed` de
     `useCitationOpener`, branché dans `ReportWorkspace`) ; alimente l'item « chaque citation
     ouverte par le relecteur » ;
   - `POST /api/v1/m2/reports/{reportId}/ai-review/bibliography` (`m2.ai_draft.review`) :
     réapplique `applyBibliography` (annexe 7).
2. **Registre de configuration** : `m2.ai.review.qa_checklist` (liste d'items `{code, auto?,
   label?}`, défaut : cinq items d'IA-01 §7 ; QO-IA-10).
3. **Types d'entité** (manifeste de M2) : `ai_review_event`, `ai_citation_open` (aucune PII).
4. **Base** : migration `20261204130000_ia_l7_ai_review` (tables en ajout seulement).
5. **Workflow de M2** : port facultatif `AiReviewGatePort` (`report-workflow.service.ts`) ;
   barrière au défi `authored` et à `toReview` ; mention passée en `reason` de `SignInput` de
   `@biovigil/esign` (signatures `authored`, `reviewed`, `approved` inchangées) et en
   `metadata.aiDisclosure` de l'audit.
6. **Éditeur (M0)** : prop facultative `citation?: { onOpen?, locale? }` de `DocumentEditor`,
   transmise à `Citation.configure` (ajout compatible).
7. `apps/api/package.json` : dépendance `@biovigil/i18n` (texte de la mention dans la langue du
   rapport, messages d'erreur).

## Demande à M0

- **Rendu de la raison de signature** : `packages/documents/src/render/pdf/signature-page.ts` ne
  rend pas `reason`. Demande : afficher la raison de chaque signature sous la ligne du signataire,
  pour que la mention « Rédaction assistée par IA : oui, modèle X, consignes Y » figure sur la page
  de signatures du PDF/A (QO-IA-07 : manifeste seulement).
- **Flags côté client** : `GET /api/v1/m0/me` renvoie `flags: {}`. La page de démonstration L6
  est protégée par `me.flags['m2.ai.asr_drafting.enabled']` : elle reste masquée tant que le
  registre des flags (lot M0-50) n'expose pas ce flag au client (valeur prudente).

## Pourquoi `core.second_person_check` n'est pas réutilisé

`core.second_person_check` crée une tâche de vérification d'une valeur de champ (`fieldPath` +
`valueHash`) par une seconde personne. La QA d'une section est un changement d'état bloquant,
contrôlé au moment de la transition (autre personne que l'auteur de l'événement *Relue* de la même
génération, empreinte de la section inchangée depuis la relecture). Le contrôle est donc fait
directement (`m2.errors.ai_segregation_of_duties`, FORBIDDEN), avec l'historique en ajout seulement.

## Compatibilité

Ajouts seulement (version mineure) : nouveaux schémas, routes, types d'entité, paramètre de
registre et prop facultative.

## Décision (rempli par l'arbitre M0)

- **Décision** : demandes à M0 intégrées sur `feat/ia-integ` (à confirmer à la fusion) :
  raison de signature rendue sous la ligne du signataire (libellé FR/EN selon la langue du
  document) ; `/me` publie les flags marqués `clientVisible` (liste blanche ;
  `m2.ai.asr_drafting.enabled`).
- **Version publiée** : changeset `ia-integ-m0` (mineure).
