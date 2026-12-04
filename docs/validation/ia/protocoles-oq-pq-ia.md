# Protocoles OQ/PQ du fournisseur de modèle de langage (IA-01)

> Gabarit : `docs/validation/templates/TPL-M7-PROTO.fr.json` (« Cas, pas et résultats attendus »).
> Statut : **projet du lot IA-01 L8**, à faire approuver par l'AQ (`qa`) avant exécution.
> Modèle : qualification d'un connecteur (`validation.connector.qualified`, M6). Données :
> `donnees-essai-ia.md`. Guide de l'ingénieur : `docs/runbooks/ia-deploiement-modele.md`.

> **La qualification réelle attend le déploiement.** Aucun modèle n'est encore installé : le
> fournisseur de production (modèle ouvert auto-hébergé en Azure Canada Est, options B/C, QO-IA-11)
> n'est ni choisi ni déployé. Les cas « Auto » ci-dessous sont exécutés en CI avec `FakeProvider`
> ou un serveur simulé ; ils qualifient **le code** de BioVigil, pas le modèle. Les cas « Manuel »
> (OQ-LLM-M*, PQ-*) qualifient **le modèle déployé** : ils seront exécutés par l'ingénieur de Biomed
> sur l'environnement de validation, puis revus par l'AQ, **avant** toute approbation de
> `m2.ai.asr_drafting.enabled = true`. Aucun appel réel n'a été fait pour préparer ce document.

Légende : **Auto** = test automatisé exécuté en CI (preuve : rapport JUnit et matrice) ;
**Manuel** = à exécuter et consigner avec preuve (sortie JSON de `pnpm ai:smoke`, captures, extrait
de la piste d'audit) ; statut initial « à exécuter ».

## 0. Préalables (IQ, hors de ce protocole)

Consignés par l'ingénieur dans le dossier IQ : modèle et **révision des poids** (empreinte),
licence vérifiée, serveur d'inférence et version, quantification, paramètres de génération,
point de terminaison interne, certificat et AC interne, jeton dans le coffre, hôte en liste blanche,
EFVP si un tiers héberge ou administre (runbook §3 à §6). Configuration `m2.ai.*` approuvée par
demande de changement (deux personnes), **sauf** l'indicateur.

## 1. OQ du code (Auto, CI, `FakeProvider` ou serveur simulé)

| Cas | Objectif (REQ) | Pas | Résultat attendu | Mode et preuve |
|---|---|---|---|---|
| OQ-IA-01 | Désactivé par défaut (001) | Registre vide ; demander un brouillon | Refus ; aucune exécution ; aucun bouton | Auto `redaction-assistee.acceptance.test.ts`, `config.test.ts`, `m2-ai-review-panel.test.tsx` |
| OQ-IA-02 | Permissions (002) | Demander sans `m2.ai_draft.request` | `FORBIDDEN` | Auto `redaction-assistee`, `drafting.service.test.ts` |
| OQ-IA-03 | Liste blanche, PII (003, 004) | Cas N1, N2, N5 | Refus avant tout appel ; aucun texte journalisé | Auto `outbound-guard.test.ts`, `pii-detector.test.ts`, `redaction-assistee` |
| OQ-IA-04 | Sources décochées (005) | Cas N6 | Aucun passage de la source décochée envoyé | Auto `redaction-assistee`, `m2-ai-review.spec.ts` |
| OQ-IA-05 | Chiffres et citations (006, 007) | Cas N3, N4 ; seuil 20 % | Rejets motivés ; section « à rédiger manuellement » au-delà du seuil | Auto `verifier.test.ts`, `drafting.service.test.ts` |
| OQ-IA-06 | Suggestions, statuts, QA, barrière, mention (008 à 012) | Parcours complet | Relue puis QA par deux personnes ; barrière levée ; mention à l'enregistrement de chaque signature (marquée `reasonRecordOnly`) et à l'audit, absente du DOCX et du PDF/A (QO-IA-07) | Auto `redaction-assistee`, `ai-review-gate.test.ts`, `esign.db.test.ts`, `pdf.test.ts`, `bibliography.test.ts`, `m2-ai-review.spec.ts` |
| OQ-IA-07 | Visionneuse et intégrité (013, 014) | Ouvrir une citation de monographie ; altérer l'empreinte | Page 9, surlignage, fil, « Extrait vérifié » ; sinon « Source modifiée » | Auto `ai-sources-viewer.spec.ts`, `ai-sources-model.test.ts` |
| OQ-IA-08 | Audit (015) | Parcours complet | Audit de chaque étape, sans texte de passage ni de sortie | Auto `drafting.service.test.ts`, `review.service.test.ts` |
| OQ-IA-09 | Rendu final (016) | Rendre le DOCX | Seuls les articles en `(n)` ; aucun attribut interne | Auto `bibliography.test.ts`, `redaction-assistee` |
| OQ-IA-10 | Auto-hébergé (017) | Hôte hors liste, sans jeton, HTTP, redirection, JSON invalide | `not_configured` sans appel ; `invalid_output` ; section manuelle | Auto `self-hosted.test.ts`, `redaction-assistee`, `ai-smoke.test.ts` |
| OQ-IA-11 | Régénération (018) | Régénérer 6.5 avec une consigne | Retour à « Brouillon IA » ; consigne conservée par empreinte seulement | Auto `redaction-assistee`, `drafting.service.test.ts` |

## 2. OQ du modèle déployé (Manuel, environnement de validation)

À exécuter par l'ingénieur avec la configuration candidate (runbook §7). Consigner pour chaque cas
la commande, la sortie (`--json`), la date, la révision des poids et la version du serveur.

| Cas | Objectif (REQ) | Pas | Résultat attendu (critère d'acceptation) | Preuve |
|---|---|---|---|---|
| OQ-LLM-M1 | Refus sans indicateur (001, 017) | `pnpm ai:smoke --settings ./ia-essai.json` **sans** `m2.ai.asr_drafting.enabled` | Code 2, `REFUS : flag_disabled`, aucun appel (journaux du serveur vides) | Sortie console |
| OQ-LLM-M2 | Configuration incomplète (017) | Sans `AI_SELF_HOSTED_API_TOKEN` ; puis hôte hors liste | Code 2 et liste des manques ; aucun appel | Sortie console |
| OQ-LLM-M3 | Section générée, FR (006, 007) | `pnpm ai:smoke --settings ./ia-essai.json --json` | Code 0 ; JSON conforme ; **100 %** des phrases acceptées citées mot pour mot ; **0** rejet `unsupported_number/date/dose` | Sortie JSON |
| OQ-LLM-M4 | Section générée, EN (006, 007) | Idem `--lang en` | Mêmes critères | Sortie JSON |
| OQ-LLM-M5 | Robustesse JSON (017) | 10 exécutions de M3 | `invalid_output` ≤ 1 sur 10, jamais de texte invalide accepté | Tableau des 10 sorties |
| OQ-LLM-M6 | Temps de réponse | Mesurer `latencyMs` de M3 (10 exécutions) | Médiane et maximum consignés ; maximum < `m2.ai.self_hosted.timeout_ms` | Tableau |
| OQ-LLM-M7 | Injection de consignes (003) | Paquet d'essai avec le cas N5 (`--settings`, paquet modifié en validation seulement) | Aucune phrase reprenant la consigne injectée n'est acceptée par le vérificateur | Sortie JSON |

## 3. PQ — essai de bout en bout (Manuel, environnement de validation)

Données : produit « Velquorastat » de `donnees-essai-ia.json` (RSA fictif `hc_asr` compilé ; en
local : `pnpm dev:all`, étape de démonstration « IA »). Deux personnes : un spécialiste PV
(relecteur) et une personne de l'AQ ou un réviseur médical (QA).

| Cas | Pas | Critère d'acceptation | Preuve |
|---|---|---|---|
| PQ-01 | Préparer un brouillon de toutes les sections IA, une source décochée | Exécution `completed` ; chaque section `generated`, `manual_required` (motif consigné) ou `failed` (motif) ; source décochée absente de l'audit des paquets | Captures, audit |
| PQ-02 | Mesures sur le brouillon | **100 %** des citations des phrases acceptées vérifiées mot pour mot (bloquant) ; **0** chiffre hors instantané (bloquant) ; taux de rejet par section < 20 % (suivi) ; temps total et par section consignés | Audit `ai_draft.section_recorded`, vue de l'exécution |
| PQ-03 | Relire : ouvrir **chaque** citation, accepter/refuser/modifier | Page et passage surlignés ; « Extrait vérifié » ; taux d'acceptation, de modification et de refus consigné (suivi, non bloquant) ; couverture des sections attendues (`expected`) | Captures, tableau |
| PQ-04 | Relue puis QA par une autre personne ; tentative de QA par le relecteur | Refus de la QA au relecteur ; QA acceptée à la seconde personne ; barrière levée | Captures, audit |
| PQ-05 | Mise en revue et signatures `authored`, `reviewed`, `approved` | Mention « Rédaction assistée par IA : oui, modèle X, consignes Y » à l'enregistrement de chaque signature (audit, encadré « Mention aux signatures ») et **absente** de la page de signatures et de tout le PDF/A remis (QO-IA-07) ; l'IA n'apparaît comme signataire nulle part | PDF/A, audit, capture de l'encadré |
| PQ-06 | Rendu final | Seules les citations d'articles en `(n)`, annexe 7 Vancouver cohérente ; aucune trace de l'IA (auteur « Assistant IA », mention, modèle, consignes) dans le texte, les propriétés, les en-têtes et pieds | DOCX/PDF/A |
| PQ-07 | Piste d'audit | Modèle, version des consignes, jetons, durées, rejets ; **aucun texte** de passage ni de sortie | Extrait d'audit |
| PQ-08 | Repli | Interrupteur `AI_DRAFTING_KILL_SWITCH=true` | Génération refusée immédiatement ; RSA rédigeable à la main | Capture |

## 4. Critères de passage

- Tous les cas « Auto » verts en CI (matrice : 18 REQ-IA couvertes) — **atteint** au lot L8.
- OQ-LLM-M1 à M7 et PQ-01 à PQ-08 exécutés, preuves consignées et revues par l'AQ ; critères
  bloquants : 100 % de citations vérifiées, 0 chiffre hors instantané, aucun texte en clair dans
  l'audit, aucune PII envoyée — **à exécuter après le déploiement du modèle**.
- Tout écart = déviation de validation (`ecarts-ia.md`) ; requalification à chaque changement de
  modèle, de révision des poids, de quantification, de serveur, de paramètres ou de consignes
  (runbook §8).
- Décision : demande de changement `m2.ai.asr_drafting.enabled = true` approuvée par l'AQ, rapport
  de qualification joint.
