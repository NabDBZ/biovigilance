# Demande de contrat — IA L1 — format `hc_asr`, gabarit `TPL-M2-ASR-HC` et contrats `ai`

- **Date** : 2026-12-04
- **Demandeur** : IA (rédaction assistée du RSA, lot L1 de `docs/specs/ia/IA-01_redaction_assistee_RSA.md` §10)
- **Modules impactés** : M0 (contrats, éditeur, registre de configuration), M2 (rapports), M7 (validation)
- **Contrat visé** : `@biovigil/contracts` (`m2/enums.ts`, `m2/manifest.ts`, nouveau sous-chemin `./ai`) ; `packages/db/schema/m2.prisma` ; `@biovigil/documents` (éditeur, gabarits) — **mineure, ajout seulement**

## Besoin

IA-01 §2 exige un RSA au format Santé Canada de Biomed (sections 1 à 9, revue, annexes 1 à 7),
distinct du gabarit PBRER `TPL-M2-ASR-CA`, et des contrats communs aux lots L2 à L8 (paquet
d'entrée en liste blanche, sortie structurée par section, permissions, tâche, configuration).

## Proposition

1. **`M2ReportFormat` + `hc_asr`** (contrat `M2_REPORT_FORMATS` et énumération Prisma ; migration
   `20261204100000_ia_l1_m2_hc_asr_format`, `ALTER TYPE … ADD VALUE`). `allowedTemplates` :
   `hc_asr` → `TPL-M2-ASR-HC` seulement.
2. **Gabarit `TPL-M2-ASR-HC`** FR et EN (`packages/documents/templates/m2/asr/`), ajouté à
   `M2_REPORT_TEMPLATES`. Chaque titre (et le paragraphe d'en-tête) porte `attrs.sectionId`
   (`asr.header`, `asr.title`, `asr.1` … `asr.9`, `asr.6.1` … `asr.6.7`, `asr.7.1`, `asr.review`,
   `asr.appendix.1` … `asr.appendix.7`) ; liste fermée `ASR_HC_SECTIONS` de `@biovigil/contracts/ai`.
   L'éditeur de M0 gagne l'attribut global `sectionId` (`heading`, `paragraph` ; extension
   `SectionId`, rendu `data-section-id`) pour que l'identifiant survive à l'édition.
3. **Champs fusionnés nouveaux** : `company.name|address|logo`, `product.name|strengths|
   first_market_date|authorization_date` (résolus si `MergeSources.company` / `.product` sont
   fournis) ; `narrative.asr.<section>` (texte narratif, IA ou auteur) ; `rsi.changes`,
   `rsi.monograph`, `exposure.ddd_source`, `exposure.table`, `cases.canada_*`,
   `reporting_rates.table|chart`, `canada_vigilance.*`, `hc.advisories`, `case_histories.table`,
   `bibliography` (non résolus pour l'instant : mention d'absence à justifier, REQ-M2-007).
   `fillTemplate` honore `attrs.fallback` d'un champ (signatures « en attente », logo absent) au
   lieu de la mention d'absence.
4. **Sous-chemin `@biovigil/contracts/ai`** (`src/ai/`) :
   - permissions `m2.ai_draft.request` (pv_head, pv_specialist, medical_reviewer),
     `m2.ai_draft.review` (idem), `m2.ai_draft.qa` (pv_head, medical_reviewer, qa), déclarées au
     manifeste de M2 ; **rôles proposés, à confirmer** par le `pv_head` ;
   - type de tâche `m2.ai_draft_review` (pv_specialist), libellé `core.work.taskTypes.m2_ai_draft_review` ;
   - indicateur `ai.asr_drafting.enabled = false` (approbateur `qa`, QO-IA-02) et paramètres
     `ai.provider = disabled`, `ai.model_id = ""`, `ai.bedrock.region = ""`,
     `ai.bedrock.inference_profile = ""`, `ai.provider_organization_id = ""`,
     `ai.tokens.max_per_report = 0`, `ai.tokens.max_per_month = 0`,
     `ai.verifier.max_rejected_sentence_ratio = 0.2` ; aucun prix ni identifiant AWS ;
   - schémas zod : `aiDraftInputPackageSchema` (liste blanche `AI_INPUT_TYPES` du §5.1),
     `aiSectionOutputSchema` (§5.3 : `section`, `paragraphs`, `sentences`, `citations
     {passage, quote}`, `nothingToReport`, `gaps`).

## Points à trancher par M0

- **Préfixe `ai.`** : `FEATURE_FLAG_KEY_PATTERN` n'admet que `m<n>.` ; l'indicateur et les
  paramètres `ai.*` ne peuvent donc pas figurer au manifeste de M2. Options : (a) admettre le
  préfixe `ai.` avec `ownerModule = m2` dans le registre de configuration de M0 ; (b) les renommer
  `m2.ai.*`. En attendant, `@biovigil/ai` applique les valeurs prudentes de `AI_FEATURE_FLAGS` et
  `AI_SETTINGS` quand le registre ne connaît pas la clé.
- **Sous-chemin `./ai`** ajouté à `packages/contracts/package.json` (nécessaire au paquet
  `@biovigil/ai`) ; `src/index.ts` inchangé. Le lot L3 ajoute `src/ai/sources.ts` au même dossier :
  à réexporter par `src/ai/index.ts` à la fusion.
- **REQ-IA** : non créés (lot L8) ; l'outil de traçabilité n'admet que `REQ-M[0-8]-NNN`.

## Compatibilité

Ajouts seulement (valeur d'énumération, sous-chemin, permissions, tâche, attribut d'éditeur
facultatif). Un `switch` exhaustif sur `M2ReportFormat` doit traiter `hc_asr` (aucun dans le dépôt).

## Décision (rempli par l'arbitre M0)

- **Décision** : _à trancher._
- **Version publiée** : —
