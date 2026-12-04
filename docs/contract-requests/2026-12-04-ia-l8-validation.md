# Demande de contrat — IA-01 L8 : exigences `REQ-IA-NNN` au registre de M7

- **Date** : 2026-12-04
- **Demandeur** : IA (lot IA-01 L8, `feat/ia-l8`), validation et documentation
- **Modules impactés** : M7 (outil de traçabilité, registre des REQ), M0 (contrats `m7`)
- **Contrat visé** : `@biovigil/contracts` (`m7/schemas.ts`, `events/m7/validation.ts` ; mineure ;
  ajout seulement) ; `tools/traceability` (outil de M7)

## Besoin

IA-01 §9 : « REQ nouvelles (préfixe `REQ-IA-`), chacune couverte par au moins un test
d'acceptation ; ajout à la matrice de traçabilité générée en CI ». L'outil n'admettait que
`REQ-M[0-8]-NNN` lus dans la §2 des specs de module ; IA-01 est une fonction transverse
(M0, M2, M3, M5, M7) dont la §2 décrit le gabarit du RSA.

## Proposition (implémentée sur `feat/ia-l8`)

1. **Spec** : exigences `REQ-IA-001` à `REQ-IA-018` dans une nouvelle section
   `## 13. Exigences de la fonction (REQ-IA)` d'IA-01 (tableau `REQ | Exigence | Base | Source |
   Statut`, statut « exigence interne » → `confirmed`, donc test exigé).
2. **Outil de traçabilité** : specs `docs/specs/ia/IA-NN_*.md` lues en plus des specs de module ;
   module `ia` (périmètre par défaut) ; section des exigences `## 2.` ou `## <n>. Exigences…` pour
   une spec IA seulement (les specs de module restent limitées à la §2) ; codes `REQ-IA-NNN`
   reconnus dans les titres de tests et les étiquettes Gherkin.
3. **Contrats M7** (ajout seulement) : `reqCodeSchema` et le code de
   `validation.requirement.changed` acceptent `REQ-IA-NNN` ; énumération `reqModuleRef` (M0 à M8
   et `ia`) pour la vue et le filtre des exigences ; `modules` de l'analyse d'impact accepte `ia`.
   Sans cela, `POST /api/v1/m7/tests/sync` refuserait les cas de test étiquetés `REQ-IA`.
   `moduleRef` (sessions d'inspection) est inchangé.

4. **Contrat IA (correctif)** : la route `POST /api/v1/m2/reports/{reportId}/ai-review/sections/{sectionId}/status`
   (`aiSetReviewSectionStatus`) exigeait `m2.ai_draft.review` à l'entrée, alors que la transition
   « QA faite » exige `m2.ai_draft.qa`, que le rôle `qa` détient **sans** `m2.ai_draft.review` :
   l'AQ ne pouvait donc pas faire la QA (REQ-IA-010), relevé pendant les captures du guide. Accès
   de la route ramené à `m2.ai_draft.read` ; la permission de chaque transition
   (`AI_REVIEW_TRANSITIONS`) reste vérifiée par le service. Élargissement d'accès à la route
   seulement, sans élargissement des actions permises.

## Points à trancher par M0 / M7

- Confirmer la convention : spec transverse `docs/specs/ia/IA-NN_*.md`, code `REQ-IA-NNN`,
  module `ia` au registre (et non rattachement à `REQ-M2-…`, la fonction touchant cinq modules).
- `moduleRef` des contrats M7 n'inclut pas `m8` (écart antérieur, non corrigé ici).

## Compatibilité

Ajouts seulement : les codes et modules existants sont inchangés ; la matrice gagne 18 REQ (module
`ia`), toutes couvertes.

## Décision (rempli par l'arbitre M0)

- **Décision** :
- **Version publiée** :
