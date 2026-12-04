# IA-01 — Rédaction assistée par IA du rapport de synthèse annuel (RSA / ASR)

> Statut : **approuvé** · Version 0.4 · 2026-12-04 (QO-IA-07 et QO-IA-10 fermées) · Production : **modèle ouvert auto-hébergé en Azure Canada Est (options B/C, §4.2)** ; Bedrock (option A) possible mais non retenu
> Propriétaire fonctionnel : `pv_head` · Propriétaire du flag : `qa` · Modules touchés : M2, M3, M5, M0, M7
> Ce document est à la fois le **plan**, le **guide d'implémentation** et la **source des briefs d'agents** (§12).

---

## 0. En une page

**Ce qu'on veut.** Un assistant qui prépare un **brouillon** du rapport de synthèse annuel (RSA, *Annual Summary
Report*) de Santé Canada, en suivant **exactement** le gabarit Biomed (sections 1 à 9, Revue, annexes 1 à 7), à
partir de sources fiables et gratuites (PubMed, Santé Canada, monographie du produit, données internes déjà
compilées par M2). Chaque phrase rédigée par l'IA **cite sa source**, et un clic sur la citation ouvre la source dans
une visionneuse, **à la page et à la section exactes**, passage surligné. Un humain relit, corrige, fait la QA,
puis le rapport suit le circuit de signatures existant de M2 (rédigé → revu → approuvé).

**Les trois principes qui ne bougent pas.**

1. **L'IA propose, l'humain décide.** Le texte de l'IA arrive en *suggestions* (suivi des modifications) ; une
   suggestion non traitée bloque la mise en revue. L'IA ne signe jamais, ne change jamais un statut, ne transmet
   jamais rien.
2. **Pas de chiffre inventé.** Tous les nombres (exposition, tabulations, taux, nombre de cas, dates) viennent des
   calculs **déterministes** de M2 (instantané de compilation). L'IA n'écrit que du texte narratif et doit reprendre
   les chiffres fournis tels quels ; un contrôle automatique rejette tout chiffre qui n'est pas dans les données.
3. **Pas de citation, pas de phrase.** Chaque affirmation porte au moins une citation vers un **passage** précis
   d'une source enregistrée, avec un extrait **mot pour mot** vérifié par le serveur. Une phrase sans citation
   valide est rejetée ou marquée « à justifier ».

**Décisions à prendre avant de coder** (détail §4 et §11) :

| # | Décision | Recommandation |
|---|---|---|
| D1 | Où exécuter le modèle | **Décidé (2026-12-04) : options B/C pour la production**, modèle ouvert auto-hébergé en Azure Canada Est par l'ingénieur de Biomed (§4.2, QO-IA-11), derrière un flag désactivé. L'option A (Bedrock, données publiques seulement) reste possible par configuration mais n'est pas retenue |
| D2 | Texte intégral des articles | **Résumés PubMed + PMC en libre accès** seulement au départ ; PDF sous licence après avis juridique (M3 §3.5) |
| D3 | Source de la monographie | PDF versionné déjà enregistré comme RSI (M1), pas de téléchargement automatique au départ |
| D4 | Langue de rédaction du RSA | Langue du rapport (`M2PeriodicReport.language`) ; le modèle du PDF fourni est en anglais |

---

## 1. Le parcours, vu par l'utilisateur

1. **Préparer.** Le spécialiste PV ouvre le RSA (déjà créé par M2 à la date de gel des données, statut
   `compiled`). Un bouton **« Préparer un brouillon avec l'assistant »** apparaît si le flag est actif et si
   l'utilisateur a la permission `m2.ai_draft.request`.
2. **Vérifier les sources.** Un écran liste ce que l'assistant va lire : articles retenus par la veille (M3,
   niveau 2), avis de Santé Canada de la période (M5), version de la monographie en vigueur (RSI), extrait Canada
   Vigilance (M5), instantané de compilation (M2). L'utilisateur peut décocher une source. Rien d'autre n'est envoyé.
3. **Générer.** La génération tourne en arrière-plan (file BullMQ). Une barre d'avancement par section.
   Durée indicative : quelques minutes.
4. **Relire.** Le rapport s'ouvre dans l'éditeur, en mode *suggestions*. Chaque bloc de l'IA est surligné et marqué
   « Assistant IA ». À droite, le **panneau Sources** : chaque citation `[1]`, `[PM §Mises en garde]`… est
   cliquable et ouvre la **visionneuse** sur le passage exact (page, section, surlignage).
5. **Corriger.** Le relecteur accepte, refuse ou modifie chaque suggestion. Il peut demander « Régénérer cette
   section » avec une consigne (« plus court », « ajouter le cas de… »), ce qui crée de nouvelles suggestions.
6. **Contrôle qualité.** Une liste de contrôle par section (QA) : chiffres conformes à l'instantané, citations
   vérifiées, sections vides justifiées (« [À JUSTIFIER] »), conclusion sur le changement important présente.
7. **Approuver.** Circuit M2 inchangé : signature `authored` (spécialiste PV), `reviewed` (réviseur médical, PSQ),
   `approved` (responsable PV, PSQ), par `@biovigil/esign`. Version verrouillée (WORM). Soumission à Santé Canada
   **sur demande seulement** et **aucune transmission réelle** avant la fin de M6 §11.1 et M7.

---

## 2. Le gabarit RSA Biomed (référence : RSA fourni, 96 pages)

Le gabarit actuel `TPL-M2-ASR-CA` suit le **PBRER ICH E2C(R2)** (sections 1 à 20). Il faut un **nouveau gabarit**
`TPL-M2-ASR-HC` qui reproduit le format Biomed ci-dessous, et une nouvelle valeur `hc_asr` dans `M2ReportFormat`
(demande de contrat, §10 lot L1).

En-tête de page (chaque page) : raison sociale et adresse (champ fusionné depuis le profil d'entreprise M6), logo,
« Annual Summary Report », nom et teneurs du produit, période couverte. Page de titre : produit, teneurs, date de
première commercialisation, période, numéro du rapport, adresse.

| Section | Contenu attendu (d'après le modèle) | Qui écrit | Données d'entrée |
|---|---|---|---|
| **1. Introduction & Executive Summary** | Produit et teneurs, date d'autorisation, période, n° du rapport, classe pharmacologique, mécanisme, indications ; mention du document d'orientation de Santé Canada appliqué | **IA** (narratif) + champs fusionnés (dates, n°) | Monographie : *Indications*, *Action et pharmacologie clinique* ; profil produit (référentiel) |
| **2. Update on regulatory or MAH actions taken for safety reasons** | Avis publiés par Santé Canada (MedEffect / Rappels et avis) sur la période ; liste à puces des 7 énoncés « aucune autorisation retirée… » | **IA** pour la phrase sur les avis ; **liste à puces = gabarit**, cochée par l'humain | M5 : `recalls`, `hc_announcements` ; registre des mesures |
| **3. Changes to the MAH's product safety information** | Modifications de la monographie pendant la période ; renvoi à l'annexe 2 | **Déterministe** (versions RSI dans la période) + IA pour résumer les changements s'il y en a | Versions RSI (M1) et leur comparaison (`documents/diff`) |
| **4. Patient Exposure** | Formule (quantité vendue / DDD), source de la DDD, **Tableau I** | **Déterministe uniquement** | Jeu d'exposition M2 (`M2ExposureDataset`) ; DDD = registre (voir QO-82) |
| **5. Presentation of individual case histories** | Nombre de cas canadiens spontanés/sollicités et de cas canadiens dans la littérature | **Déterministe** + phrase gabarit | Instantané M2 (tabulations) |
| **6. Other Information** 6.1 Manque d'efficacité · 6.2 Interactions · 6.3 Surdosage · 6.4 Abus/mésusage/hors indication · 6.5 Populations particulières · 6.6 Grossesse et allaitement · 6.7 Usage à long terme | Pour chaque rubrique : « aucun cas » **ou** liste numérotée des articles : titre en italique, pays, date d'epub, résumé de 5-10 lignes, renvoi `(n)` à l'annexe 7 | **IA** pour les résumés d'articles ; phrase « aucun cas » = gabarit si l'instantané et M3 sont vides | M3 : articles retenus et leur classement (`M3ArticleOutcome`, situations particulières) ; instantané `specialSituations` |
| **7. Overall Safety Information** + 7.1 Comparative analysis of reporting rates | Résumé des événements au Canada ; nombre d'ICSR ; taux de déclaration ; **Tableau II** et **Graphique I** (taux par RSA successif) | **Déterministe** (tableau, graphique, taux) + IA pour la phrase de synthèse | Instantané M2, exposition, RSA précédents |
| **8. Critical Analysis & Signal Detection** | Réactions graves inattendues ; nouveaux enjeux par rubrique (interactions, surdosage, abus, grossesse, populations particulières, long terme) ; renvoi aux articles ; données Canada Vigilance (nb graves / non graves, avec la note sur les mois non publiés) ; recommandation sur l'info de référence ; signaux | **IA** (brouillon d'analyse) — **à relire avec la plus grande attention** ; chiffres Canada Vigilance déterministes | M2 signaux (`M2Signal`), M3, M5 `cv_extract`, RSI (pour le caractère attendu) |
| **9. Conclusions** | Rappel de la période et des cas ; rapport bénéfice/risque ; engagement de suivi | **IA** (brouillon) ; la conclusion sur le **changement important** reste une décision humaine (`concludeSignificantChange`) | Sections précédentes validées |
| **Report Review** | Préparé par / Revu par, dates, signatures | **Signatures `@biovigil/esign`** — jamais l'IA | Circuit M2 |
| **Annexe 1** Safety advisories posted by Health Canada | Liste ou « NOT APPLICABLE » | Déterministe (M5) | M5 |
| **Annexe 2** Product Monograph | PDF de la monographie en vigueur | Déterministe (pièce jointe RSI) | RSI |
| **Annexe 3** Presentation of individual case histories | Tableau source × type de cas (S/NS, E/U) | Déterministe | Instantané |
| **Annexe 4** Line listing | Réf., SOC, DIN, pays, produit, source (L/S), initiales, âge/sexe, EI, classification | Déterministe (`TPL-M2-LINELIST`) — **PII : jamais envoyé à l'IA** | M1 / instantané |
| **Annexe 5** Summary tabulation | Tableau SOC × grave/non grave × attendu/inattendu × Canada/étranger | Déterministe | `tabulate.ts` |
| **Annexe 6** Reports retrieved from Canada Vigilance | Période, nb graves, nb non graves, note sur les mois non publiés | Déterministe | M5 `cv_extract` |
| **Annexe 7** Bibliography | Références au format Vancouver, numérotées dans l'ordre de citation | **Généré à partir des citations** (pas par l'IA) | Métadonnées PubMed (M3) |

**Règle :** l'IA ne rédige **que** les cellules marquées « IA ». Les autres sont produites par le code existant
(champs fusionnés, `tabulate.ts`, `TPL-M2-LINELIST`) — ce qui limite le risque d'erreur aux parties narratives,
celles où l'humain relit de toute façon.

---

## 3. Sources : fiables, gratuites, déjà connues du système

| Source | Usage dans le RSA | Accès | Dans BioVigil aujourd'hui | Remarques |
|---|---|---|---|---|
| **PubMed** (NCBI E-utilities) | Sections 6, 8 ; annexe 7 | API gratuite ; clé API facultative (débit plus élevé) | **Connecteur M3 existant**, désactivé par défaut (`M3_PUBMED_ENABLED`, `M3_PUBMED_EMAIL`) | Mention NCBI obligatoire à l'écran (REQ-M3-020). Titres + résumés seulement |
| **PubMed Central — sous-ensemble en libre accès** | Texte intégral citable (sections, paragraphes) | Gratuit pour les articles sous licence ouverte | Option prévue (M3 l.679), non implémentée | Vérifier la licence **article par article** (CC BY, etc.) avant de stocker le texte |
| **Monographie du produit** (Biomed) | Sections 1, 3, 8 ; annexe 2 ; caractère attendu | Document interne déjà versionné | **RSI M1** (`IcsrReferenceSafetyInfo`, `DocumentVersion`) | Source la plus importante pour « d'où vient l'info » : citer la **section de la monographie** (ex. *Mises en garde et précautions › Hépatotoxicité*, p. 9) |
| **Base de données sur les produits pharmaceutiques (BDPP / DPD)** | Identité du produit, DIN, statut | API gratuite de Santé Canada | **Connecteur M5 `dpd_api`** | Ne fournit pas le PDF de la monographie dans le connecteur actuel (QO-IA-04) |
| **Rappels et avis de sécurité / MedEffect** | Section 2, annexe 1 | Flux publics de Santé Canada | **Connecteurs M5 `recalls`, `hc_announcements`** | |
| **Base Canada Vigilance** | Section 8, annexe 6 | Extrait public téléchargeable | **Connecteur M5 `cv_extract`** | Chiffres **déterministes** seulement ; noter le délai de publication |
| **Instantané de compilation M2** | Sections 4, 5, 7 ; annexes 3-5 | Interne | `M2CompilationSnapshot` (haché) | Seuls les agrégats sans PII sont fournis à l'IA |
| **Sources québécoises** (INESSS, etc.) | Contexte, si pertinent | À confirmer | — | **QO-IA-05** : quelles sources québécoises sont attendues dans le RSA ? Aucune n'apparaît dans le modèle fourni |

**Sources exclues :**

- **Embase** : la licence réserve les droits, y compris l'usage par l'IA (REQ-M3-021). Ne jamais envoyer de contenu
  Embase au modèle.
- **PDF d'articles sous licence** (achats, abonnements) : pas avant la décision juridique sur l'extraction et
  l'indexation (M3 §3.5, flag `m3.fulltext.indexing=false`).
- **Cas individuels internes** (ICSR M1), line listing, initiales, âges : **PII**, jamais envoyés au modèle.

---

## 4. Le modèle : Amazon Ergo

### 4.1 Ce qu'on sait (vérifié le 2026-12-04, sources de presse et fiche Bedrock)

- Annoncé le **1er décembre 2026** à re:Invent. Modèle « open-weights » : ~1,1 billion de paramètres au total,
  ~55 milliards actifs (architecture à experts), fenêtre de contexte annoncée de **1 M de jetons**.
- **Les poids sont gratuits** (licence *Amazon Ergo Open-Weights License*, usage commercial permis sous réserve de
  la politique d'usage d'AWS) et téléchargeables sur Hugging Face (dépôt annoncé : `Amazon-FMR/Ergo`).
- **Le faire tourner n'est pas gratuit** : soit on paie à l'usage sur **Amazon Bedrock** (environ 1 $ US / M de
  jetons en entrée et 3 $ US / M en sortie selon les tarifs publiés), soit on paie les serveurs GPU pour
  l'auto-héberger.
- Sur Bedrock, seuls des profils d'inférence **États-Unis** (`us.amazon.ergo-1.0`) et **mondial**
  (`global.amazon.ergo-1.0`) ont été trouvés. **Aucune région canadienne n'a été confirmée.**
- Les capacités d'appel d'outils et de sortie structurée ne sont pas documentées clairement dans ce qu'on a pu lire.

> Les pages officielles d'AWS n'étaient pas accessibles depuis l'environnement de rédaction : **toutes ces valeurs
> sont à reconfirmer** sur la fiche Bedrock et la licence avant le lot L2 (QO-IA-01). Aucune de ces valeurs ne doit
> être codée en dur : elles vont dans le registre de configuration.

### 4.2 Le problème : la résidence des données

BioVigil est hébergé en **Azure Canada Est (Québec)** et la règle est « hébergement au Canada, région principale au
Québec » (`01_architecture.md` §8). Un appel à Bedrock **sort du Québec et du Canada**. Ce n'est acceptable que si
**aucune donnée personnelle ni confidentielle** n'est envoyée — et il faut pouvoir le **prouver**.

| Option | Conformité | Coût | Délai | Verdict |
|---|---|---|---|---|
| **A. Bedrock (profil US ou mondial), entrées publiques seulement** | OK **si** liste blanche stricte des types d'entrée (résumés PubMed, monographie publiée, avis publics, agrégats sans PII) + `TransferGuard` + EFVP/entente sur le fournisseur si M7 l'exige | Faible, à l'usage | Court | Possible (adaptateur livré, désactivé) mais **non retenu** |
| **B. Auto-hébergement des poids en Azure Canada Est** | Totale (données au Québec) | Élevé : un modèle de cette taille demande plusieurs GPU haut de gamme (ordre de grandeur : plus de 1 To de mémoire GPU en précision 8 bits) ; disponibilité de ces GPU en Canada Est à vérifier | Long | **Retenu pour la production** (avec C) |
| **C. Modèle ouvert plus petit auto-hébergé** | Totale | Moyen | Moyen | **Retenu pour la production** (avec B) ; qualité à mesurer |

**Décision de l'utilisateur (2026-12-04) : options B/C pour la production.** Un ingénieur de Biomed
héberge lui-même un **modèle ouvert** dans l'infrastructure du Québec (Azure Canada Est, réseau
privé, point de terminaison interne sans exposition publique). Il choisit le modèle (Ergo ou un
modèle plus petit, selon les critères et la méthode d'évaluation du guide) et le serveur
d'inférence (vLLM, llama.cpp, Ollama, TGI…), qui expose une API HTTP de type « chat completions ».
BioVigil s'y branche par `SelfHostedProvider` (`m2.ai.provider = self_hosted`, clés
`m2.ai.self_hosted.*`). Le fournisseur est **interne** : `TransferGuard` n'est pas sollicité, mais
la liste blanche des types d'entrée et la détection des PII restent actives (aucune PII envoyée,
même en interne). Guide de déploiement : `docs/runbooks/ia-deploiement-modele.md`. Bedrock reste
possible par configuration, sans être retenu (QO-IA-01 et QO-IA-02 ne bloquent plus la
production auto-hébergée ; QO-IA-11 la remplace pour le modèle choisi).

**Point clé de conception :** le code ne dépend **pas** d'Ergo. Il dépend d'une interface `LlmProvider` ; Ergo sur
Bedrock, Ergo auto-hébergé et un faux fournisseur pour les tests en sont trois implémentations. Changer d'option =
changer la configuration, pas le code.

---

## 5. Architecture

```mermaid
flowchart LR
  subgraph Sources
    PM[PubMed / PMC OA<br/>M3]
    RSI[Monographie<br/>RSI M1]
    HC[Avis Santé Canada<br/>Canada Vigilance M5]
    SNAP[Instantané M2<br/>agrégats sans PII]
  end
  PM & RSI & HC --> ING[Ingestion<br/>découpe en passages<br/>page + section + hachage]
  ING --> STORE[(ai_source_passage)]
  SNAP --> PACK
  STORE --> RET[Sélection des passages<br/>par section du RSA]
  RET --> PACK[Paquet d'entrée<br/>liste blanche + TransferGuard]
  PACK --> LLM[LlmProvider<br/>Ergo Bedrock / auto-hébergé / faux]
  LLM --> VAL[Vérificateur<br/>citations mot pour mot<br/>chiffres = instantané<br/>schéma JSON]
  VAL --> INJ[Injection dans le document<br/>suggestions + marques citation]
  INJ --> ED[Éditeur M2<br/>+ panneau Sources<br/>+ visionneuse]
  ED --> SIG[Signatures esign<br/>authored → reviewed → approved]
  VAL -. rejet .-> RET
  LLM -. audit .-> AUD[(Piste d'audit)]
  ED -. audit .-> AUD
```

### 5.1 Nouveau paquet `packages/ai`

- `LlmProvider` : `generate({ system, messages, schema, maxOutputTokens }) → { output, usage, modelId, latencyMs }`.
  Implémentations : `BedrockErgoProvider`, `SelfHostedProvider` (point de terminaison HTTP dans le réseau privé),
  `FakeProvider` (déterministe, pour la CI et les démos). Choix par configuration (`m2.ai.provider`), désactivé par
  défaut.
- `OutboundGuard` : **liste blanche de types d'entrée** (`pubmed_abstract`, `pmc_oa_passage`, `monograph_passage`,
  `hc_public_notice`, `snapshot_aggregate`) — tout autre type est refusé **avant** tout appel ; puis
  `TransferGuard.containsPii` ; puis journalisation sans PII (`packages/security/log.ts`). Inspiré du
  `GuardedHttpClient` de M5 (hôtes autorisés, client désactivé par défaut, client de fixtures pour la CI).
- Secrets (clés AWS, point de terminaison) par `packages/config` et le coffre de l'environnement — **jamais** dans
  le code.

### 5.2 Sources et passages (nouvelles tables, `packages/db/schema/ai.prisma`)

- `AiSourceDocument` : type, référence d'origine (PMID, DOI, `documentVersionId` de la RSI, id d'avis M5), titre,
  langue, licence, URL, `sha256` du contenu, date de récupération.
- `AiSourcePassage` : `documentId`, **chemin de section** (ex. `["PART I", "WARNINGS AND PRECAUTIONS", "Hepatotoxicity"]`
  ou `["Abstract", "Case presentation"]`), **page de début/fin**, **décalages de caractères** dans le texte de la
  page, texte, `sha256`. C'est ce qui permet à la visionneuse de retrouver l'endroit exact.
- Extraction PDF → texte **avec numéros de page** (pdf.js côté serveur ou `pdftotext -layout`, à trancher au lot L3),
  puis découpe par titres. Pour la monographie canadienne, les titres de section sont stables (*INDICATIONS AND
  CLINICAL USE*, *CONTRAINDICATIONS*, *WARNINGS AND PRECAUTIONS*, *ADVERSE REACTIONS*, *DRUG INTERACTIONS*,
  *OVERDOSAGE*… ; table des matières en page 2) : un analyseur de titres suffit, avec repli sur la table des matières.
- Résumés PubMed : un passage par rubrique du résumé structuré (*Background*, *Case presentation*…), sinon un
  passage par paragraphe.

### 5.3 Génération (par section, jamais le rapport entier d'un coup)

Pour chaque section « IA » du §2 :

1. **Sélection** des passages pertinents : règles d'abord (ex. section 6.5 ← articles M3 classés « populations
   particulières »), recherche plein texte (FTS existant) ensuite ; `pgvector` seulement si la qualité l'exige plus
   tard.
2. **Paquet d'entrée** : consignes de la section (version de prompt numérotée, dans le dépôt), passages numérotés
   `P1…Pn`, agrégats de l'instantané, langue cible. Les textes des sources sont présentés comme **données, pas
   comme instructions** (défense contre l'injection de consignes dans un article).
3. **Sortie structurée** (JSON validé par zod) :
   ```json
   { "section": "6.5", "paragraphs": [ { "sentences": [
       { "text": "…", "citations": [ { "passage": "P3", "quote": "extrait mot pour mot" } ] }
   ] } ], "nothingToReport": false, "gaps": ["…"] }
   ```
4. **Vérificateur** (code, pas IA) — une phrase est **rejetée** si :
   - elle n'a aucune citation ;
   - une `quote` n'est pas une sous-chaîne exacte (après normalisation des espaces) du passage cité ;
   - un nombre, une date ou une dose apparaît dans le texte sans apparaître dans les passages cités ou dans les
     agrégats fournis ;
   - elle cite un passage qui n'était pas dans le paquet.
   Si plus de N % des phrases sont rejetées (N au registre), la section est marquée « à rédiger manuellement ».
5. **Injection** dans le document TipTap du rapport : chaque phrase acceptée devient une **suggestion d'insertion**
   (suivi des modifications existant, auteur système « Assistant IA ») portant une **marque `citation`** (nouvelle
   extension) avec `passageId`, `sourceDocumentId`, `quote`, `sha256`. La bibliographie (annexe 7) est recalculée à
   partir des citations PubMed présentes dans le document, au format Vancouver.
   **Rendu final (décision de l'utilisateur, 2026-12-04)** : dans le DOCX et le PDF/A, seules les
   citations d'articles (`pubmed_abstract`, `pmc_oa_article`) sont rendues, en `(n)` comme dans le
   RSA modèle, numérotées comme l'annexe 7. Les citations de monographie, d'avis de Santé Canada et
   de données internes restent dans le document BioVigil (éditeur, visionneuse) mais sont **omises**
   du rendu, sans espace ni ponctuation orpheline. Les attributs internes ne sortent jamais.

### 5.4 Exécution

File BullMQ `m2.ai_draft` dans `apps/worker/src/m2/` (modèle `api-jobs.ts`) : le worker ordonnance, l'API exécute
avec un compte de service. Une tâche `m2.ai_draft_review` est créée pour le spécialiste PV quand le brouillon est
prêt.

---

## 6. La visionneuse de sources (« d'où vient cette phrase ? »)

Elle **n'existe pas encore** (aucun lecteur PDF dans l'application web). À construire :

- **Panneau Sources** à droite de l'éditeur du RSA : liste des sources citées, regroupées (Littérature,
  Monographie, Santé Canada, Données internes), avec le nombre de citations par source.
- **Clic sur une citation** dans le texte → la visionneuse s'ouvre sur :
  - **PDF** (monographie, article en libre accès, copie filigranée M3 via `/copies/:id/view`) : rendu pdf.js
    (bibliothèque sous licence Apache 2.0), **page exacte**, **passage surligné** grâce aux décalages enregistrés ;
  - **résumé PubMed** : texte du résumé, rubrique surlignée, lien vers PubMed, mention NCBI ;
  - **avis de Santé Canada** : texte de l'avis, lien d'origine, date ;
  - **donnée interne** : nom de l'agrégat de l'instantané et sa valeur, avec le hachage de l'instantané.
- **Fil de section** au-dessus du passage : `Monographie Bio-XXX (rév. 2021-10-18) › Part I › Warnings and
  Precautions › Hepatotoxicity · p. 9` — c'est la réponse à « de quelle section exacte vient l'information ».
- **Contrôle d'intégrité** visible : « extrait vérifié ✓ » si le hachage du passage correspond toujours à la source
  enregistrée ; sinon avertissement « source modifiée depuis la rédaction ».
- **Clavier et accessibilité** : citations atteignables au clavier, visionneuse en dialogue modal accessible,
  surlignage non dépendant de la couleur seule (WCAG 2.1 AA), FR/EN.

---

## 7. Revue humaine, QA et approbation

- **Statut par section** (affiché dans la marge) : *Brouillon IA* → *En relecture* → *Relue* → *QA faite*. Le
  rapport ne peut passer `in_review` (M2) que si **toutes** les suggestions IA sont acceptées ou refusées (règle déjà
  appliquée par le suivi des modifications) **et** toutes les sections sont *QA faite*.
- **Liste de contrôle QA** par section (configurable au registre) : chiffres identiques à l'instantané ; chaque
  citation ouverte au moins une fois par le relecteur (journalisé) ; pas de « [À JUSTIFIER] » restant ; cohérence
  avec la monographie (caractère attendu) ; langue et terminologie. Liste acceptée telle quelle par le
  propriétaire du produit le 2026-12-04 (QO-IA-10 fermée).
- **Régénérer une section** : action tracée ; les anciennes suggestions non acceptées sont retirées, les parties
  déjà acceptées restent.
- **Signatures** : inchangées (`authored` / `reviewed` / `approved` par `@biovigil/esign`). Le manifeste de
  signature mentionne « Rédaction assistée par IA : oui, version du modèle X, version des consignes Y ».
- **Mention IA hors du rapport remis** (décision du propriétaire du produit, 2026-12-04, QO-IA-07 fermée) : la
  mention reste **dans BioVigil seulement** : enregistrement de signature (raison de la signature, lien
  indissociable), piste d'audit et écrans internes (encadré « Mention aux signatures »). Elle ne figure **pas**
  dans le rapport vérifié, corrigé et validé remis à Santé Canada : ni sur la page de signatures du DOCX et du
  PDF/A, ni dans les propriétés, en-têtes, pieds ou annexes. Mécanisme : la raison est enregistrée avec la marque
  structurée `reasonRecordOnly` (`SignInput`, `SignatureView`, colonne `signatures.reason_record_only`) ; la page
  de signatures n'imprime jamais une raison ainsi marquée (aucune détection par le texte). Les autres raisons de
  signature restent imprimées. Demande de contrat : `docs/contract-requests/2026-12-04-ia-qo07.md`.
- **Piste d'audit** (`audit.record`, dans la même transaction) pour : demande de génération, paquet envoyé (types,
  identifiants et hachages des passages — **pas le texte**), modèle et version, version des consignes, jetons,
  durée, phrases rejetées par le vérificateur et motif, chaque acceptation / refus / modification humaine.
  Aucune suppression physique.

---

## 8. Garde-fous (récapitulatif)

| Risque | Garde-fou |
|---|---|
| Fuite de PII hors Québec | Liste blanche de types d'entrée + `TransferGuard` + aucun accès du module IA aux tables M1 ; test automatique « paquet contenant une initiale/un âge → refus » |
| Chiffre inventé | Chiffres déterministes uniquement ; vérificateur de nombres |
| Citation inventée ou déformée | Extrait mot pour mot vérifié ; hachage du passage |
| Injection de consignes dans un article | Sources présentées comme données ; sortie JSON stricte ; aucune action possible par le modèle (pas d'outils) |
| Confiance excessive du relecteur | Suggestions bloquantes ; citations à ouvrir ; QA par section ; mention IA dans le manifeste (enregistrement de signature, hors du rapport remis, QO-IA-07) |
| Licence (Embase, PDF payants) | Types d'entrée exclus de la liste blanche |
| Modèle qui change | Version du modèle et des consignes figée dans la configuration ; requalification M7 à chaque changement |
| Coût | Plafond de jetons par rapport et par mois au registre ; alerte |
| Indisponibilité | Le RSA se rédige toujours à la main : l'assistant est facultatif |

---

## 9. Validation (M7)

- **REQ** nouvelles (préfixe `REQ-IA-`), chacune couverte par au moins un test d'acceptation ; ajout à la matrice
  de traçabilité générée en CI.
- **Jeu d'évaluation synthétique** : 3 à 5 produits fictifs, monographies fictives, résumés d'articles fictifs, RSA
  « attendus » rédigés à la main. **Aucune donnée réelle** dans le dépôt (le RSA fourni sert de modèle de *forme*,
  pas de jeu de données ; il ne doit pas être versé dans le dépôt).
- **Mesures** : 100 % des citations vérifiées mot pour mot (bloquant) ; 0 chiffre hors instantané (bloquant) ;
  couverture des sections ; taux de modification par les relecteurs (suivi, non bloquant).
- **OQ/PQ** du fournisseur LLM sur le modèle de `validation.connector.qualified` (M6) ; EFVP du fournisseur si
  l'option A est retenue et que M7 l'exige.

---

## 10. Lots de travail (ordre et dépendances)

| Lot | Contenu | Dépend de | Fichiers principaux |
|---|---|---|---|
| **L0** | Décisions D1-D4, réponses aux QO-IA, flag `m2.ai.asr_drafting.enabled=false` (propriétaire `qa`) | — | `QUESTIONS_OUVERTES.md`, manifestes |
| **L1** | Contrats : format `hc_asr`, gabarit `TPL-M2-ASR-HC` FR/EN (structure du §2), permissions `m2.ai_draft.*`, types de tâche, schémas zod de sortie IA | L0 | `packages/contracts`, `packages/documents/templates/m2/asr/` |
| **L2** | `packages/ai` : `LlmProvider`, `FakeProvider`, `BedrockErgoProvider`, `OutboundGuard`, configuration | L1 | `packages/ai/**` |
| **L3** | Ingestion : `AiSourceDocument` / `AiSourcePassage`, extraction PDF avec pages et sections (monographie), découpe des résumés PubMed, import des avis M5 | L1 | `packages/db/schema/ai.prisma`, `apps/api/src/ai/sources/` |
| **L4** | Pipeline de génération par section, consignes versionnées, vérificateur, file BullMQ, audit | L2, L3 | `apps/api/src/ai/drafting/`, `apps/worker/src/m2/` |
| **L5** | Éditeur : marque `citation`, injection en suggestions, annexe 7 générée, rendu DOCX/PDF des citations | L1, L4 | `packages/documents/src/editor/**`, `render/**` |
| **L6** | Visionneuse de sources et panneau Sources (pdf.js, surlignage, fil de section, intégrité) | L3, L5 | `apps/web/app/[locale]/(safety)/m2/**`, `packages/ui` |
| **L7** | Statuts de section, liste de contrôle QA, régénération, tâches, intégration au circuit de signatures | L5, L6 | `apps/api/src/m2-safety/reports/**`, écrans M2 |
| **L8** | Validation : REQ-IA, tests d'acceptation, jeu synthétique, e2e Playwright, guide utilisateur (FR/EN, captures) | tous | `docs/validation/ia/`, `apps/web/e2e/` |
| **L9** | Fournisseur auto-hébergé (options B/C) : `SelfHostedProvider` (API chat completions, `fetch` injecté, liste blanche d'hôtes, HTTPS sauf hôte interne permis, jeton par l'environnement, `response_format` `json_schema` avec repli, reprises bornées, `invalid_output` → section `manual_required`), clés `m2.ai.self_hosted.*`, `pnpm ai:smoke`, guide de l'ingénieur | L2, L4 | `packages/ai/src/self-hosted/**`, `packages/contracts/src/ai/config.ts`, `tools/dev/src/ai-smoke.ts`, `docs/runbooks/ia-deploiement-modele.md` |

L2 et L3 peuvent avancer en parallèle après L1. Tant que D1 n'est pas tranchée, **tout se construit et se teste avec
`FakeProvider`** : aucun appel réel n'est nécessaire pour livrer L1 à L8.

---

## 11. Questions ouvertes

| Id | Question | Valeur prudente en attendant |
|---|---|---|
| QO-IA-01 | Confirmer sur les pages officielles AWS : régions Bedrock d'Ergo (Canada ?), licence exacte, sortie structurée, prix | Flag désactivé ; `FakeProvider` |
| QO-IA-02 | Option A (Bedrock, public seulement) acceptable pour la conformité / Loi 25 ? EFVP requise même sans PII ? | Pas d'appel réel |
| QO-IA-03 | Les résumés de cas publiés (âge, sexe d'un patient dans un article) sont-ils traités comme PII ? | Traités comme PII : seuls titre + résumé, aucun autre champ |
| QO-IA-04 | Monographie : uniquement la RSI interne, ou aussi téléchargement depuis la BDPP ? | RSI interne seulement |
| QO-IA-05 | Sources québécoises attendues dans le RSA ? | Aucune |
| QO-IA-06 | Seuil de phrases rejetées avant « rédaction manuelle » | 20 % (registre) |
| QO-IA-07 | Mention « assistance IA » : seulement dans le manifeste de signature, ou aussi dans le rapport remis à Santé Canada ? | **Fermée le 2026-12-04** (propriétaire du produit) : enregistrement de signature, piste d'audit et écrans internes seulement ; jamais dans le DOCX ni le PDF/A du rapport remis (§7, REQ-IA-012) |
| QO-IA-08 | Plafond de coût mensuel | 0 (aucun appel réel) |
| QO-IA-09 | DDD (OMS) : utilisation de l'index ATC/DDD permise et source officielle ? (lié à QO-82) | Valeur saisie par l'utilisateur avec source |
| QO-IA-10 | Liste de contrôle QA définitive par section (items, contrôles automatiques) à valider par l'AQ | **Fermée le 2026-12-04** (propriétaire du produit) : les cinq items du §7 (`m2.ai.review.qa_checklist`), dont trois vérifiés automatiquement, acceptés tels quels |
| QO-IA-11 | Modèle ouvert auto-hébergé (options B/C) : modèle et révision des poids, licence vérifiée, serveur d'inférence et version, point de terminaison interne, mode de sortie structurée, plafonds ; EFVP si un tiers héberge ou administre | Fournisseur `disabled` ; `m2.ai.self_hosted.*` vides, HTTPS et jeton exigés, taille de sortie 0 ; guide `docs/runbooks/ia-deploiement-modele.md` |

---

## 12. Brief type pour les agents (à copier par lot)

> Tu travailles sur le monodépôt BioVigil, arbre `/home/user/biovigil/.claude/worktrees/<lot>`, branche
> `feat/ia-<lot>`. Lis CLAUDE.md, BRIEF_AGENTS.md et **docs/specs/ia/IA-01_redaction_assistee_RSA.md** (ce
> document) ; ton périmètre est le lot **L<n>** du §10, et seulement ses fichiers. Règles non négociables : aucune
> PII vers le modèle (liste blanche + `TransferGuard`) ; aucun chiffre produit par l'IA ; chaque phrase IA citée
> et vérifiée mot pour mot ; l'IA ne signe ni ne change de statut ; flag désactivé par défaut ; **aucun appel réel
> à un fournisseur** (utilise `FakeProvider`) ; aucune valeur réglementaire ou prix codé en dur hors des
> registres ; FR/EN sans texte en dur ; WCAG 2.1 AA ; piste d'audit sur chaque action ; données synthétiques
> seulement. Vérifie : `pnpm format:check`, `pnpm turbo run lint typecheck --concurrency=1`, tests des paquets
> touchés. Commits `[IA]`. Rapport final court : fait, fichiers, tests, ce qui reste, questions.

---

## 13. Exigences de la fonction (REQ-IA)

Exigences de validation de la fonction (lot L8). Elles reprennent les §1 à §9 sous forme vérifiable. La
matrice de traçabilité (`pnpm --filter @biovigil/tools-traceability generate`) les lit dans **cette
section** (fonction transverse : module `ia`) ; chaque code est couvert par au moins un test
d'acceptation ou exécutable étiqueté `REQ-IA-NNN` (scénarios Gherkin :
`apps/api/tests/acceptance/ia/redaction-assistee.feature`). Dossier de validation : `docs/validation/ia/`.

| REQ | Exigence | Base | Source | Statut |
|---|---|---|---|---|
| REQ-IA-001 | L'assistant est **désactivé par défaut** : indicateur `m2.ai.asr_drafting.enabled = false` (approbateur `qa`), fournisseur `disabled`, plafonds de jetons à 0, interrupteur d'environnement `AI_DRAFTING_KILL_SWITCH`. Indicateur éteint ou fournisseur désactivé : aucun bouton, aucune génération, aucun appel au modèle ; une valeur illisible du registre est ramenée à sa valeur prudente. | CLAUDE.md §7 ; QO-IA-02, QO-IA-08 | IA-01 §0, §5.1, §10 (L0) | exigence interne |
| REQ-IA-002 | L'accès est contrôlé par permission : `m2.ai_draft.request` (demander, régénérer), `m2.ai_draft.review` (relire, ouvrir les citations), `m2.ai_draft.qa` (QA), `m2.ai_draft.read` (lire), `m2.ai_draft.ingest` (enregistrer une source), avec les rôles du manifeste de M2. | Annexe 11 §12 ; Partie 11 §11.10(d) | IA-01 §1, §10 (L1) | exigence interne |
| REQ-IA-003 | Seuls les **types d'entrée de la liste blanche** (`pubmed_abstract`, `pmc_oa_passage`, `monograph_passage`, `hc_public_notice`, `snapshot_aggregate`) sont envoyés au modèle ; tout autre type (cas individuel, line listing, Embase, PDF sous licence) est refusé **avant** tout appel. Le code de la fonction ne lit aucune table de M1. Les sources sont présentées au modèle comme données, jamais comme consignes ; le modèle n'a aucun outil. | Loi 25 art. 17 ; licences (REQ-M3-021) | IA-01 §3, §5.1, §8 | exigence interne |
| REQ-IA-004 | Tout paquet, passage ou consigne de régénération qui contient une **PII présumée** (âge, initiales, date de naissance, NAM, coordonnées d'un patient) est refusé avant l'appel, pour tout fournisseur, interne compris ; le refus ne journalise que des chemins, jamais le texte. | Loi 25 ; LPRPDE ; QO-IA-03 | IA-01 §5.1, §8 | exigence interne |
| REQ-IA-005 | L'utilisateur voit la liste des sources candidates avant la génération et peut en **décocher** ; une source décochée n'est jamais envoyée au modèle. | Loi 25 (minimisation) | IA-01 §1 étape 2 | exigence interne |
| REQ-IA-006 | **Aucun chiffre produit par l'IA** : une phrase qui contient un nombre, une date ou une dose absent des passages cités et des agrégats de l'instantané est rejetée par le vérificateur ; les sections 4, 5, 7.1, la revue et les annexes ne sont jamais rédigées par l'IA ; la QA contrôle les chiffres du texte contre l'instantané. | GUI-0102 (fiabilité) ; Annexe 11 §6 | IA-01 §0 principe 2, §2, §5.3 | exigence interne |
| REQ-IA-007 | **Pas de citation, pas de phrase** : chaque phrase cite au moins un passage du paquet par un extrait **mot pour mot** (sous-chaîne exacte après normalisation des espaces) ; sinon elle est rejetée et le motif consigné. Au-delà du seuil de phrases rejetées (`m2.ai.verifier.max_rejected_sentence_ratio`, 20 %), la section est « à rédiger manuellement ». Le serveur refuse une marque `citation` vers un passage inconnu ou d'empreinte différente. | Annexe 11 §6 ; GUI-0102 | IA-01 §0 principe 3, §5.3 | exigence interne |
| REQ-IA-008 | Le texte de l'IA n'entre dans le rapport qu'en **suggestions** (auteur « Assistant IA ») ; une suggestion non acceptée ni refusée bloque la relecture de la section et la mise en revue. Le compte de service n'écrit que ces suggestions, dans un rapport `compiled` ou `drafting`. | Partie 11 §11.10(e) ; REQ-M0-025 | IA-01 §0 principe 1, §5.3, §7 | exigence interne |
| REQ-IA-009 | Chaque section IA suit les **statuts** *Brouillon IA* → *En relecture* → *Relue* → *QA faite*, en ajout seulement ; *QA faite* exige la liste de contrôle du registre (`m2.ai.review.qa_checklist`, cinq items du §7 acceptés le 2026-12-04) entièrement confirmée, contrôles automatiques compris (citations ouvertes, aucun « [À JUSTIFIER] », chiffres de l'instantané) ; une section modifiée après *Relue* doit être relue. | Annexe 11 §4 ; QO-IA-10 (fermée 2026-12-04) | IA-01 §7 | exigence interne |
| REQ-IA-010 | **Séparation des tâches** : la personne qui marque une section *Relue* ne peut pas la marquer *QA faite* ; la QA exige `m2.ai_draft.qa`. | BPV (double contrôle) ; Annexe 11 §12 | IA-01 §7 | exigence interne |
| REQ-IA-011 | **Barrière avant la revue** : le RSA ne passe pas `in_review` (défi de signature `authored` compris) tant qu'une section IA n'est pas *QA faite*, qu'une suggestion reste à traiter, que l'annexe 7 n'est pas à jour ou qu'une génération est en cours. | Partie 11 §11.10(f) | IA-01 §7 | exigence interne |
| REQ-IA-012 | L'IA **ne signe jamais** et ne change aucun statut ; les signatures `authored`, `reviewed` et `approved` restent humaines (`@biovigil/esign`) et portent la **mention « Rédaction assistée par IA »** (modèle, version des consignes, langue du rapport) au manifeste de signature, sans mention pour un rapport rédigé sans l'assistant. La mention est inscrite à l'enregistrement de signature (raison marquée `reasonRecordOnly`, figée avec la signature) et à la piste d'audit, visible dans les écrans internes, mais **n'est jamais rendue** dans le rapport remis à Santé Canada (page de signatures, propriétés, en-têtes, pieds et annexes du DOCX et du PDF/A). | Partie 11 §11.50 ; QO-IA-07 (fermée 2026-12-04) | IA-01 §7 | exigence interne |
| REQ-IA-013 | La **visionneuse** ouvre la source d'une citation à la **page exacte**, passage **surligné** (non dépendant de la couleur seule), sous un **fil de section** (source › section › sous-section · p. N) ; citations atteignables au clavier, dialogue modal accessible FR/EN (WCAG 2.1 AA) ; résumé PubMed avec mention NCBI, avis avec lien et date, agrégat avec empreinte de l'instantané. | WCAG 2.1 AA ; REQ-M3-020 | IA-01 §6 | exigence interne |
| REQ-IA-014 | **Intégrité** : la visionneuse recalcule l'empreinte du passage et affiche « Extrait vérifié » ou « Source modifiée depuis la rédaction » ; le PDF d'une source n'est servi que si son empreinte correspond à celle enregistrée. | Annexe 11 §7 ; Partie 11 §11.10(a) | IA-01 §5.2, §6 | exigence interne |
| REQ-IA-015 | **Piste d'audit** (`audit.record`, même transaction) de la demande, du paquet envoyé (types, identifiants et empreintes des passages, **jamais le texte**), du modèle et de sa version, de la version des consignes, des jetons, de la durée, des phrases rejetées et de leur motif, de chaque changement de statut, ouverture de citation et lecture de PDF ; aucun texte de requête ou de réponse dans les journaux. | CLAUDE.md §2 ; Partie 11 §11.10(e) | IA-01 §7 | exigence interne |
| REQ-IA-016 | **Rendu final** (DOCX, PDF/A) : seules les citations d'articles (`pubmed_abstract`, `pmc_oa_article`) sortent, en `(n)` numérotés comme l'annexe 7 (Vancouver, générée à partir des citations, pas par l'IA) ; les autres citations sont omises sans espace ni ponctuation orpheline ; aucun attribut interne ne sort ; aucune autre trace de l'IA (auteur « Assistant IA » des suggestions, mention IA, identifiant du modèle ou des consignes). | Décision de l'utilisateur 2026-12-04 | IA-01 §2, §5.3 | exigence interne |
| REQ-IA-017 | **Fournisseur auto-hébergé** (options B/C) : interne, hôte en liste blanche, HTTPS sauf hôte interne explicitement permis, aucune redirection, jeton porteur lu dans l'environnement (jamais au registre), reprises bornées ; sortie invalide → `invalid_output` et section « à rédiger manuellement » ; `pnpm ai:smoke` refuse sans configuration approuvée. Aucun appel réel en CI (`FakeProvider`). | Loi 25 art. 17 ; QO-IA-11 | IA-01 §4.2, §10 (L9) | exigence interne |
| REQ-IA-018 | **Régénérer une section** est une action tracée : la consigne libre est traitée comme donnée et contrôlée par la garde, seule son empreinte est conservée ; les suggestions IA non acceptées sont retirées, le texte accepté reste, et la section revient à *Brouillon IA*. | Annexe 11 §9 | IA-01 §1 étape 5, §7 | exigence interne |

---

## Sources consultées pour le §4

- Fiche Bedrock : <https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-ergo-1-0.html>
- Carte de service AWS : <https://docs.aws.amazon.com/ai/responsible-ai/amazon-ergo/overview.html>
- Tarifs et fournisseurs (tiers) : <https://models.dev/models/amazon/ergo-1.0/>, <https://openrouter.ai/models/amazon/ergo-1.0>
- Presse : <https://techcrunch.com/2026/12/01/amazon-releases-its-first-open-weight-model-ergo-to-protect-enterprise-exhaust/>
