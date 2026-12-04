---
'@biovigil/contracts': minor
---

[IA L7] Sous-chemin `./ai` : relecture et QA des sections rédigées par l'assistant (`review-api.ts`) — permissions `m2.ai_draft.review` et `m2.ai_draft.qa`, statuts `ai_draft` → `in_review` → `reviewed` → `qa_done` et transitions, liste de contrôle QA (`m2.ai.review.qa_checklist`, contrôles automatiques `figures`, `to_justify`, `citations_opened`), corps `aiReviewStatusBodySchema` et `aiCitationOpenedBodySchema`, vues `aiReviewViewSchema` (sections, barrière, mention IA), `aiDraftSourcePreviewSchema`, routes `AI_REVIEW_ROUTES` ; types d'entité `ai_review_event` et `ai_citation_open` au manifeste de M2 (demande `2026-12-04-ia-l7-relecture`).
