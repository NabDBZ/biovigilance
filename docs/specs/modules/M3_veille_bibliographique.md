# M3 — Veille bibliographique

> Propriétaire : agent C. Dépend de : M0 (socle), M1 (cas ICSR). Fournit des données à M2 (signaux, synthèse de la littérature des RSA).
> Date de référence : 28 novembre 2026. Les sources consultées sont listées à la section 16 (`L1` à `L11`). Dans les tableaux, `[Lx]` est un lien vers la page officielle consultée.
> Tout ce qui n'a pas pu être vérifié est marqué **à confirmer**. Le comportement correspondant est piloté par un indicateur de configuration réglé sur la valeur la plus prudente (CLAUDE.md §7).

---

## 1. Objectif et périmètre

- Tenir, **par molécule**, des stratégies de recherche versionnées et approuvées. Les exécuter selon un calendrier : PubMed par API (E-utilities) ; Embase et les autres sources par **import manuel** avec preuve. Couvrir sans écart les plages de dates et laisser une **preuve d'exécution** (`SearchRecord`) pour chaque exécution, même sans résultat.
- Dédoublonner les notices, puis les trier en **deux niveaux** : titre et résumé, puis texte intégral.
- Décider pour chaque article :
  - **cas valide** : création d'un cas M1 avec son **jour 0** ;
  - **signal potentiel** : transmission à M2 ;
  - **constat agrégé** : synthèse pour le RSA ;
  - **sans objet**.
- Gérer les textes intégraux et les **droits d'auteur**, et produire les indicateurs de la veille.
- **Hors périmètre** :
  - évaluation de la gravité, du caractère attendu et de la causalité du cas, et transmission E2B (M1) ;
  - évaluation des signaux (M2) ;
  - veille des sites des autorités étrangères (M2) ;
  - veille réglementaire (M5) ;
  - surveillance des sites Web sous la responsabilité de Biomed (M1, réception des cas).

---

## 2. Exigences réglementaires

| REQ | Exigence (en clair) | Base | Délai ou fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M3-001 | Faire une recherche documentaire sur les RID et les préoccupations d'innocuité **au moins une fois toutes les deux semaines**. Une fréquence fondée sur le risque est acceptable si elle est **justifiée**. La ligne directrice sur la déclaration des EI attend aussi un criblage régulier de la littérature **mondiale** (recommandation : au moins toutes les deux semaines, fréquence fixée par un professionnel de la santé qualifié). | GUI-0102, « Veille environnementale » ; ligne directrice de déclaration des EI, §4.1.3 | Au moins toutes les 2 semaines (au plus 14 j) | [L1](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html), [L3](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html) | confirmé |
| REQ-M3-002 | Couvrir les sources **canadiennes et internationales**, y compris les **revues non indexées** dans les bases mondiales. Les bureaux doivent connaître les publications des **revues locales** et les transmettre au service d'innocuité. Les sources pertinentes sont identifiées et tenues à jour. | GUI-0102 ; ligne directrice EI §4.1.3 | Continu | [L1](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html), [L3](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html) | confirmé |
| REQ-M3-003 | Les termes de recherche, choisis selon le risque, comprennent les termes indexés, l'ingrédient actif et ses variantes, les noms chimiques, les métabolites, les noms commerciaux et alternatifs, et la classe du médicament. | GUI-0102 | À chaque version de stratégie | [L1](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M3-004 | Établir un processus documenté qui fixe la fréquence, la stratégie (termes, limites, sources) et les critères de pertinence. | GUI-0102 | — | [L1](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M3-005 | **Surveiller le fonctionnement** de la récupération automatique de la littérature. | GUI-0102 | À chaque exécution | [L1](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M3-006 | Documenter la référence, **vérifier les doublons** dans la base de PV et **récupérer l'article complet** s'il peut être pertinent pour un RICI ou un rapport de synthèse. | GUI-0102 | — | [L1](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M3-007 | Retenir aussi les résultats pertinents sur les erreurs de médication, surdoses, mésusages, usages hors indication et expositions pendant la grossesse ou l'allaitement. | GUI-0102 | — | [L1](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M3-008 | Conserver les stratégies, les sources ou bases consultées et les **résultats pour chaque plage de dates, même nuls**, ainsi que les décisions importantes. Il ne doit y avoir **aucun écart dans les plages de dates**. | GUI-0102 | Chaque exécution | [L1](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M3-009 | Un cas de littérature est valide s'il réunit les **4 critères minimaux** : déclarant identifiable, patient identifiable, produit suspect et réaction indésirable. Faire **un rapport par patient identifiable**. Les résumés publiés et les manuscrits peuvent aussi être déclarables. La référence de la publication est la source. Si l'article parle de « quelques patients », chercher à obtenir des renseignements permettant d'identifier les patients. | Ligne directrice EI §3.1, §3.2, §4.1.3 | — | [L3](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html) | confirmé |
| REQ-M3-010 | **Jour 0** : l'horloge démarre dès que le titulaire **sait que le cas réunit les critères minimaux**. Si un tiers sous contrat recueille les EI, le jour 0 est la date de réception par ce tiers. Une information de suivi importante fait repartir l'horloge (M1). | Ligne directrice EI §2.1, §3.4, §3.6, §4.1.3 | 15 j civils pour un cas grave (C.01.017, géré par M1) | [L3](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html), [L5](https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/page-48.html) | confirmé |
| REQ-M3-011 | Sont déclarables : les cas **graves survenus au Canada** (attendus ou non) et les cas **graves et imprévus survenus à l'étranger** (même ingrédient actif). Depuis le 19 févr. 2026, les **critères d'exclusion pour l'identification du produit** (pays de commercialisation, nom du produit, ingrédient actif, forme pharmaceutique, lot, statut de commercialisation, autres caractéristiques) **prévalent** et s'appliquent aussi à la littérature. **En cas de doute, présumer qu'il s'agit de notre produit** et le préciser dans le cas. | Ligne directrice EI §2.1.1, §2.1.2, §4.1.3 ; avis du 19 févr. 2026 | — | [L3](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html), [L4](https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/clarification-section-4-3-reporting-adverse-reactions-marketed-health-products-guidance-notice.html) | confirmé |
| REQ-M3-012 | Si plusieurs produits sont cités dans un article, seul le titulaire dont le produit est **suspecté par l'auteur** déclare. Si la marque n'est pas précisée, présumer qu'il s'agit de notre produit et l'indiquer dans le rapport. | Ligne directrice EI §4.1.3 | — | [L3](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html) | confirmé |
| REQ-M3-013 | Fournir une **copie de l'article** à la DPSC sur demande. | Ligne directrice EI §4.1.3 | Sur demande | [L3](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html) | confirmé |
| REQ-M3-014 | Les études post-autorisation sur **données secondaires** ne donnent pas lieu à un RICI, mais leur analyse doit figurer dans le rapport de synthèse. | GUI-0102 | — | [L1](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M3-015 | Résumer dans le RSA la recherche de littérature couvrant la période et ses constats importants. La recherche pour le PBRER est **plus large** que pour les RICI : elle inclut les études de groupe et, s'il y a lieu, la même classe thérapeutique. | Ligne directrice RS (FDR) ; ICH E2C(R2) §3.11 | À chaque RSA | [L6](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/preparing-annual-summary-reports-fdr.html), [L7](https://database.ich.org/sites/default/files/E2C_R2_Guideline.pdf) | confirmé |
| REQ-M3-016 | Conserver les dossiers **25 ans**. Cela vaut pour les rapports et fiches de C.01.017 à C.01.019 ; pour les dossiers de recherche qui les appuient, la durée de 25 ans est retenue par prudence. Les dossiers sont fiables et retraçables, avec piste d'audit, et accessibles dans un délai raisonnable. | RAD C.01.020 ; GUI-0102 | 25 ans | [L5](https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/page-48.html), [L1](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé (25 ans pour les dossiers de recherche : application prudente) |
| REQ-M3-017 | Les tiers qui font une veille de la littérature sont couverts par le programme d'audit. La recherche bibliographique peut être confiée à un fournisseur, avec une entente écrite, signée et datée. Le titulaire reste responsable. | GUI-0102, « Système » | — | [L2](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/systeme-pharmacovigilance.html) | confirmé |
| REQ-M3-018 | Si les termes du déclarant sont dans une langue autre que le français ou l'anglais, fournir une **traduction exacte**. | Ligne directrice EI §3.5 | — | [L3](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html) | confirmé |
| REQ-M3-019 | Méthode de référence, **non contraignante au Canada** (EMA GVP VI Rév. 2) : revue systématique **au moins hebdomadaire** des grandes bases (Medline, Embase) ; procédures pour les revues locales ; résumés de congrès et manuscrits inclus ; seuls les produits que l'auteur juge au moins possiblement en cause ; un cas par patient identifiable, le premier auteur ou l'auteur correspondant étant la source primaire ; jour 0 = prise de connaissance d'une publication qui réunit les critères minimaux. | EMA GVP VI Rév. 2, VI.B.1.1.2 | Hebdomadaire (référence UE) | [L8](https://www.ema.europa.eu/en/documents/regulatory-procedural-guideline/guideline-good-pharmacovigilance-practices-gvp-module-vi-collection-management-submission-reports_en.pdf) | confirmé (référence) |
| REQ-M3-020 | **Conditions d'utilisation de PubMed E-utilities** : au plus 3 requêtes/s sans clé, 10/s avec clé API (`api_key`). Les valeurs `tool` et `email` (adresse du développeur) doivent être **enregistrées** auprès du NCBI. Les gros travaux se font la fin de semaine ou entre 21 h et 5 h (heure de l'Est) en semaine. Utiliser le serveur d'historique (`usehistory=y`, `WebEnv`, `query_key`). ESearch ne récupère que les **10 000 premières** notices d'une requête PubMed. Utiliser POST au-delà d'environ 200 UID. La mention de non-responsabilité et l'avis de droit d'auteur du NCBI doivent être visibles, car les résumés peuvent être protégés par le droit d'auteur. | NCBI, « E-utilities usage guidelines and requirements » ; « E-utilities in-depth » | Chaque appel | [L9](https://www.ncbi.nlm.nih.gov/books/NBK25497/), [L10](https://www.ncbi.nlm.nih.gov/books/NBK25499/) | confirmé |
| REQ-M3-021 | **Embase** : les API Search et Retrieval sont accordées **au cas par cas** par Elsevier (clé du portail développeur), quel que soit l'abonnement embase.com. Tous droits réservés, y compris pour la fouille de textes et l'entraînement d'IA. L'import est donc **manuel** par défaut, conformément à la licence de Biomed. | Elsevier Developer Portal, Embase APIs | — | [L11](https://dev.elsevier.com/embase_apis.html) | confirmé ; conditions de la licence de Biomed **à confirmer** |
| REQ-M3-022 | Le titulaire n'est pas tenu de balayer les sites Web externes, ni la base en ligne de Canada Vigilance ou InfoWatch. Il surveille les sites qu'il gère (M1). | Ligne directrice EI §4.1.5 ; avis du 19 févr. 2026 | — | [L3](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html), [L4](https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/clarification-section-4-3-reporting-adverse-reactions-marketed-health-products-guidance-notice.html) | confirmé |
| REQ-M3-023 | **Droits d'auteur** : obtenir les textes intégraux et les copies par une voie licite (accès libre, abonnement, achat à l'unité, licence collective). L'usage est limité à l'usage interne de PV et à la transmission à Santé Canada sur demande. | Loi sur le droit d'auteur et licences des éditeurs | — | — (non vérifié dans cette session) | **à confirmer** |

**Conséquences de conception pour Biomed :**

1. La fréquence par défaut d'une stratégie est de **7 jours**, à titre de prudence et pour s'aligner sur GVP VI. La validation refuse toute valeur **supérieure à 14 j**, sauf justification fondée sur le risque, signée par le `pv_head` (REQ-M3-001).
2. Les DIN Bio- ne sont commercialisés qu'au Canada (**à confirmer** par M5). Pour un cas étranger dont la marque n'est pas identifiée, le critère d'exclusion « pays de commercialisation » s'applique en général. Un cas canadien dont la marque n'est pas identifiée est **présumé** viser le produit Biomed (REQ-M3-011 et 012). Cet assistant de décision est codé, mais la décision finale revient au PSQ.

---

## 3. Processus métier

### 3.1 Étapes

1. **Stratégie.** Le `pv_specialist` rédige une version de stratégie pour une substance :
   - des termes par catégorie (REQ-M3-003) ;
   - une requête exacte par source ;
   - les limites (**aucune limite de langue** par défaut) ;
   - la fréquence et sa justification ;
   - les critères de pertinence ;
   - les sources locales.

   Le `pv_head` l'approuve par signature électronique (`approved`). La version approuvée devient active à `effectiveFrom`, et la précédente est retirée à la même date (sans chevauchement ni écart).
2. **Planification.** Le worker calcule la fenêtre suivante pour chaque paire stratégie × source : `windowFrom` = `windowTo` précédent (chevauchement d'un jour, absorbé par le dédoublonnage) et `windowTo` = date d'exécution - 1 jour. Il planifie l'exécution à 02 h HE (heures creuses du NCBI) et crée l'échéance `M3_LIT_SEARCH_CYCLE`.
3. **Exécution PubMed** (automatique) :
   - ESearch (`usehistory=y`, `datetype=edat`, `mindate`, `maxdate`) ;
   - si le nombre de résultats dépasse 10 000, la fenêtre est découpée par bissection ;
   - EFetch XML par lots de 200 en POST, avec un limiteur de débit ;
   - stockage de la réponse brute (pièce jointe hachée), analyse, création du `SearchRecord` et de `M3LitRun` au statut `completed`.

   En cas d'échec : 3 tentatives avec délai croissant, puis statut `failed` et alerte au `pv_specialist` (REQ-M3-005).
4. **Exécution manuelle** (Embase et autres sources). Le système crée une tâche `manual_pending` qui donne la requête à exécuter et la fenêtre exacte. L'utilisateur exécute la requête sur la plateforme, exporte les résultats et téléverse :
   - le fichier ;
   - une capture ou un PDF de l'écran de résultats ;
   - le nombre de résultats affiché ;
   - la date et l'heure d'exécution.

   Le système vérifie que le nombre de notices importées est égal au nombre affiché ; tout écart doit être justifié.
5. **Revue des sources locales.** Pour chaque revue non indexée ou chaque congrès, l'utilisateur consigne à chaque numéro le numéro ou la plage revus, puis « rien trouvé » ou les articles saisis manuellement (avec `SearchRecord`).
6. **Dédoublonnage** (automatique, §3.3). Chaque notice est rattachée à un `M3Article` canonique. Une notice déjà triée n'est pas retriée, sauf mise à jour importante (erratum, rétractation, résumé ajouté).
7. **Tri de niveau 1** (titre et résumé, `pv_specialist`), par paire article × substance. Décisions possibles :
   - `not_relevant` (avec un code de motif) ;
   - `relevant_aggregate` : information d'innocuité sans cas individuel ;
   - `potential_icsr` ;
   - `needs_full_text`.

   Le système surligne les termes de la stratégie et ceux de l'annexe REQ-M3-007.
8. **Texte intégral.** Il est obtenu d'abord en accès libre, puis par abonnement, puis par achat. Le système enregistre la voie d'obtention, la licence et le coût (§3.5).
9. **Tri de niveau 2** (texte intégral). Pour chaque patient identifiable, le système affiche la grille des 4 critères et l'**assistant d'attribution du produit** (§3.4). Une même paire article × substance peut avoir plusieurs **issues** :
   - `valid_case` (une issue par patient) ;
   - `invalid_case`, en précisant le critère manquant ;
   - `excluded_not_own_product`, avec un critère d'exclusion de L4 ;
   - `other_mah_product_suspected` ;
   - `secondary_data_study` ;
   - `signal_candidate` ;
   - `asr_relevant` ;
   - `not_applicable`.

   Le PSQ (`medical_reviewer` ou `pv_head`) confirme toute issue `valid_case` et toute exclusion fondée sur l'attribution.
10. **Transmission.**
    - `valid_case` : le système appelle `POST /api/v1/m1/cases/from-literature` avec le jour 0 et sa base, puis enregistre `intakeId` et, dès qu'il existe, `m1CaseId` (réponse de l'appel ou événement `icsr.case.created` avec `sourceRef`). M1 planifie la règle de 15 jours applicable (`M1_HC_SERIOUS_DOMESTIC_ADR_15D` ou `M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D`) si le cas est grave. C'est le seul chemin de création d'un cas de littérature (INT-06).
    - `signal_candidate` : le système émet l'événement `literature.signal_candidate.raised`, que M2 consomme.
    - `asr_relevant` et `secondary_data_study` : le système émet `literature.asr_finding.recorded`.
11. **Contrôle qualité.** Le système tire chaque mois un échantillon de décisions de niveau 1 `not_relevant` (10 % par défaut, au moins 20 notices) et le fait revoir à l'aveugle par un second réviseur. Il calcule le taux de désaccord ; tout désaccord sur un cas potentiel déclenche un réexamen et une analyse (REQ-M3-004, à préciser dans la SOP de Biomed).
12. **Synthèse de période.** À la demande de M2 (DLP), le système contrôle la couverture sans écart du `periodStart` à la DLP et produit `TPL-M3-PERIOD-SUMMARY`.

### 3.2 Jour 0 d'un cas de littérature (règle codée `computeLiteratureDay0`)

| Situation | Jour 0 (date civile, America/Toronto) | Base |
|---|---|---|
| Les 4 critères sont visibles dans la notice (titre ou résumé) récupérée par BioVigil | Date de `M3Article.firstRetrievedAt`, c'est-à-dire la première récupération de la notice par une exécution | REQ-M3-010. Choix prudent : la connaissance coïncide avec la disponibilité de la notice, et non avec la date du tri (`m3.day0.policy=retrieval`, **à confirmer**) |
| Les critères ne sont établis qu'à la lecture du texte intégral | Date de `M3ArticleCopy.receivedAt` | REQ-M3-010. Contrôle : la demande de texte intégral doit avoir été faite dans le délai `M3_LIT_FULLTEXT_REQUEST`, sinon une justification de retard est exigée (**à confirmer**) |
| Notice ou article transmis par un tiers sous contrat (fournisseur de veille, concédant mandaté) | Date de réception par le tiers (`receivedByContractorAt`, champ obligatoire) | REQ-M3-010 (§2.1, §3.6) |
| Patient non identifiable au départ (« quelques patients ») ; démarche auprès de l'auteur | Date à laquelle les 4 critères sont réunis (réponse de l'auteur) | REQ-M3-009 |
| Résumé de congrès qui réunit les critères | Date de récupération du résumé | REQ-M3-009, 010 |
| Information de suivi importante (nouvel article sur le même patient) | Nouvelle date de réception, transmise à M1 comme suivi | REQ-M3-010 (§3.4) |

Le jour 0 ne peut être modifié qu'avec un motif et une contre-signature du PSQ, et chaque modification est auditée.

### 3.3 Dédoublonnage (règle codée `dedupe`)

1. Identité exacte, dans cet ordre : PMID, DOI (normalisé en minuscules, préfixe `https://doi.org/` retiré), PUI Embase.
2. Sinon, une empreinte `sha256(normalize(title) + first_author_lastname + pub_year)`.
3. Sinon, une similarité de titre (`pg_trgm`) d'au moins 0,92 avec le même premier auteur. Le système **propose** alors la fusion, qu'un humain confirme.
4. Contrôle croisé avec M1 : `GET /api/v1/m1/cases/search?pmid=&doi=` (DC-M3-02, acceptée). Si un cas existe déjà, le système crée un lien plutôt qu'un nouveau cas (REQ-M3-006).
5. Une notice déjà triée qui réapparaît est marquée `duplicate_prior`. Si la notice a changé (résumé ajouté, statut `Retracted Publication` ou erratum), elle est marquée `updated_prior` et réinscrite dans la file de niveau 1.

### 3.4 Assistant d'attribution du produit (règle codée `attributeProduct`, décision finale par le PSQ)

1. L'ingrédient actif diffère de celui de la substance : `not_applicable`.
2. L'auteur ne suspecte pas le produit (un autre produit est en cause) : `other_mah_product_suspected` (REQ-M3-012).
3. La marque citée est une marque Biomed (Bio-…) : produit Biomed.
4. La marque citée est celle d'un autre titulaire : exclusion avec le critère « nom du produit » (L4). Si cette marque est celle du concédant pour un produit identique, le cas reste **à confirmer** (question 2).
5. Aucune marque n'est citée :
   - si le pays de l'événement n'est pas un pays où Biomed commercialise le produit : exclusion avec le critère « pays de commercialisation » ;
   - si la forme pharmaceutique n'est pas commercialisée par Biomed : exclusion avec le critère « forme pharmaceutique » ;
   - si l'exposition est antérieure à la première vente du DIN Biomed : exclusion avec le critère « statut de commercialisation » ;
   - sinon, le produit est **présumé** être celui de Biomed (`presumedOwnProduct=true`), avec la mention « marque non identifiée » transmise à M1 (REQ-M3-011).
6. En cas de doute à n'importe quelle étape, le produit est présumé être celui de Biomed.

### 3.5 Droits d'auteur (règles fonctionnelles, **à confirmer** par le service juridique de Biomed)

- **Voies d'obtention admises** (`acquisitionChannel`) : `open_access` (licence notée, par exemple CC BY), `subscription`, `pay_per_view`, `document_delivery`, `collective_licence`, `author_copy`. Le système interdit le téléversement d'un texte intégral sans voie d'obtention ni référence de licence.
- **Accès** : la copie n'est visible que par les rôles `pv_*`, `medical_reviewer`, `qa` et `read_only_auditor` (lecture), dans une visionneuse.
  - Chaque affichage et chaque téléchargement porte le **filigrane** « Copie à usage interne de pharmacovigilance — Biomed — {utilisateur} — {date} ».
  - Les notifications ne contiennent jamais de pièce jointe.
  - Par défaut, la recherche plein texte n'indexe que le titre et le résumé (`m3.fulltext.indexing=false`).
- **Partage avec Santé Canada** (REQ-M3-013) : l'action « fournir à la DPSC » est journalisée (date, demande liée, licence qui l'autorise).
- **Registre des licences** (`M3CopyrightLicence`) : fournisseur, portée (usage interne ou réglementaire), durée, nombre de copies et conservation autorisée. Si une licence limite la durée de conservation, cela entre en conflit avec l'exigence de 25 ans. Le système garde alors les métadonnées et la référence, et prévient le `pv_head` (question 6).

### 3.6 Machines à états

**Version de stratégie (`M3LitStrategy`)**

| État | Événement | État suivant | Rôle | Contrôle |
|---|---|---|---|---|
| draft | soumission | in_review | pv_specialist | au moins 1 terme dans chaque catégorie obligatoire (`inn`, `indexed_term`, `brand_name`, `drug_class`) ; au moins 1 requête par source active ; fréquence ≤ 14 j, ou justification |
| in_review | approbation | approved | pv_head (e-sign `approved`) | signataire différent de l'auteur |
| in_review | refus | draft | pv_head | commentaire |
| approved | date `effectiveFrom` atteinte | active | système | la version active précédente passe à `retired` le même jour |
| active | nouvelle version active | retired | système | aucun écart entre `effectiveTo` et le `effectiveFrom` suivant |

**Exécution (`M3LitRun`)**

| État | Événement | État suivant | Rôle | Contrôle |
|---|---|---|---|---|
| scheduled | heure atteinte (API) | running | système | stratégie active ; fenêtre contiguë |
| scheduled | source manuelle | manual_pending | système | tâche assignée |
| running | succès | completed | système | `SearchRecord` créé ; réponse brute hachée |
| running | échec après 3 tentatives | failed | système | alerte ; échéance maintenue |
| failed | relance | running | pv_specialist, système | — |
| manual_pending | import validé | completed | pv_specialist | fichier, preuve, nombre affiché, date et heure d'exécution |

**Article × substance (`M3Screening`, puis `M3ArticleOutcome`)**

```mermaid
stateDiagram-v2
  [*] --> to_screen_l1
  to_screen_l1 --> closed_not_relevant : L1 not_relevant (motif)
  to_screen_l1 --> aggregate_recorded : L1 relevant_aggregate
  to_screen_l1 --> to_screen_l2 : L1 potential_icsr / needs_full_text
  to_screen_l2 --> awaiting_full_text : texte intégral requis
  awaiting_full_text --> to_screen_l2 : copie reçue
  to_screen_l2 --> outcomes_pending_qhp : issues proposées
  outcomes_pending_qhp --> handed_off : PSQ confirme (cas → M1, signal → M2)
  outcomes_pending_qhp --> to_screen_l2 : PSQ renvoie
  aggregate_recorded --> [*]
  closed_not_relevant --> to_screen_l1 : QC en désaccord / notice mise à jour
  handed_off --> [*]
```

---

## 4. Rôles et permissions

Légende : **C** créer ou modifier ; **V** voir ; **S** signer ou approuver ; — aucun accès. PSQ = `medical_reviewer` ou `pv_head` (liste `m3.qhpRoles`).

| Action | admin_system | pv_head | pv_specialist | medical_reviewer | regulatory_affairs | qa | qp_rsd | read_only_auditor |
|---|---|---|---|---|---|---|---|---|
| Sources (paramétrage technique, clés API) | C | V | V | V | — | V | — | V |
| Rédiger une stratégie | — | C | C | C | V | V | — | V |
| Approuver une stratégie | — | S | — | — | — | V | — | V |
| Lancer ou relancer une exécution | C (technique) | C | C | — | — | V | — | V |
| Import manuel (Embase, autres) | — | C | C | C | — | V | — | V |
| Revue des sources locales | — | C | C | C | — | V | — | V |
| Tri de niveau 1 | — | C | C | C | — | V | V (substances désignées) | V |
| Tri de niveau 2 et proposition d'issues | — | C | C | C | — | V | V | V |
| Confirmer un cas valide ou une exclusion (PSQ) | — | S | — | S | — | V | — | V |
| Modifier le jour 0 | — | S | — | S | — | V | — | V |
| Contrôle qualité (second réviseur) | — | C | C | C | — | C | — | V |
| Téléverser un texte intégral | — | C | C | C | — | — | — | — |
| Voir un texte intégral (filigrane) | — | V | V | V | — | V | — | V |
| Registre des licences | — | C | V | V | C | V | — | V |
| Fournir une copie à Santé Canada | — | C | — | — | C | V | — | V |
| Indicateurs et paquet de preuves | V | C | V | V | V | C | V | V |
| Journal d'audit M3 | V | V | — | — | — | V | — | V |

Règles : la séparation des tâches est bloquante. Le réviseur du contrôle qualité ne peut pas être l'auteur de la décision de niveau 1. L'approbateur d'une stratégie ne peut pas en être l'auteur.

---

## 5. Modèle de données du module

Fichier : `packages/db/schema/m3.prisma` (propriété de M3). Mêmes conventions que M2 :

- UUID v7 générés par l'application ;
- `@map` vers snake_case et tables en `m3_*` ;
- horodatages en `timestamptz` (UTC) ;
- références aux entités communes (`Substance`, `ProductPresentation`, `Attachment`, `Document`, `DocumentVersion`, `SearchRecord`, `User`, `Partner`, `Deadline`) par colonnes scalaires `…Id`, avec FK SQL dans la migration (**à valider avec M0**) ;
- suppression logique seulement.

**PII** : `correspondingAuthorContact` (coordonnées d'un déclarant potentiel) est chiffré et masqué. Aucune donnée de patient n'est stockée, sauf un descripteur minimal (âge, sexe, numéro de patient dans l'article), jamais d'initiales ni de date de naissance. Les données détaillées du cas vivent dans M1.

```prisma
enum M3SourceCode { pubmed embase local_journal conference licensor_feed other }
enum M3AccessMode { api manual_import manual_review }
enum M3StrategyStatus { draft in_review approved active retired }
enum M3TermCategory { inn indexed_term synonym chemical_name metabolite brand_name alternative_name drug_class special_situation }
enum M3RunStatus { scheduled running completed failed manual_pending cancelled }
enum M3DedupeStatus { new duplicate_in_run duplicate_prior updated_prior }
enum M3ScreenLevel { L1 L2 }
enum M3L1Decision { not_relevant relevant_aggregate potential_icsr needs_full_text }
enum M3NotRelevantReason { no_drug_mention no_safety_content animal_or_in_vitro_only other_substance editorial_no_data duplicate_content other }
enum M3OutcomeType { valid_case invalid_case excluded_not_own_product other_mah_product_suspected secondary_data_study signal_candidate asr_relevant not_applicable }
enum M3MissingCriterion { reporter patient suspect_product adverse_reaction }
enum M3ExclusionCriterion { country_of_marketing product_name active_ingredient pharmaceutical_form batch_number marketing_status other_characteristic }
enum M3Day0Basis { notice_retrieval full_text_receipt contractor_receipt author_followup conference_abstract followup_information }
enum M3AcquisitionChannel { open_access subscription pay_per_view document_delivery collective_licence author_copy }
enum M3HandoffStatus { pending sent failed linked_existing }

model M3LitSource {
  id               String      @id @db.Uuid
  code             M3SourceCode
  name             String                                   // "PubMed", "Embase", "Québec Pharmacie"...
  accessMode       M3AccessMode
  issn             String?
  importFormats    String[]                                 // ["pubmed_xml"], ["ris","csv","embase_xml"] (à confirmer)
  reviewEveryDays  Int?                                     // revues locales
  licenceId        String?     @db.Uuid
  indexedInPubmed  Boolean?                                 // pour les revues locales (à vérifier)
  active           Boolean     @default(true)
  updatedAt        DateTime    @updatedAt @db.Timestamptz
  @@unique([code, name])
  @@map("m3_lit_source")
}

model M3LitStrategy {
  id               String      @id @db.Uuid
  substanceId      String      @db.Uuid                     // → Substance
  version          Int
  status           M3StrategyStatus @default(draft)
  frequencyDays    Int         @default(7)                  // ≤ 14 sauf justification
  riskJustification String?                                 // obligatoire si > 14
  relevanceCriteria String                                  // critères de pertinence (REQ-M3-004)
  includeClass     Boolean     @default(true)               // recherche élargie (REQ-M3-015)
  effectiveFrom    DateTime?   @db.Date
  effectiveTo      DateTime?   @db.Date
  documentId       String?     @db.Uuid                     // TPL-M3-STRATEGY signé
  approvedVersionId String?    @db.Uuid                     // → DocumentVersion signée
  authorId         String      @db.Uuid
  approverId       String?     @db.Uuid
  createdAt        DateTime    @default(now()) @db.Timestamptz
  updatedAt        DateTime    @updatedAt @db.Timestamptz
  deletedAt        DateTime?   @db.Timestamptz
  deletedReason    String?
  terms            M3LitStrategyTerm[]
  queries          M3LitStrategyQuery[]
  @@unique([substanceId, version])
  @@map("m3_lit_strategy")
}

model M3LitStrategyTerm {
  id               String      @id @db.Uuid
  strategyId       String      @db.Uuid
  strategy         M3LitStrategy @relation(fields: [strategyId], references: [id])
  category         M3TermCategory
  value            String                                   // ex. "Methylphenidate"[MeSH], "Bio-Méthylphénidate"
  language         String?     @db.VarChar(2)
  @@map("m3_lit_strategy_term")
}

model M3LitStrategyQuery {
  id               String      @id @db.Uuid
  strategyId       String      @db.Uuid
  strategy         M3LitStrategy @relation(fields: [strategyId], references: [id])
  sourceId         String      @db.Uuid
  queryText        String                                   // requête exacte exécutée
  queryHash        String      @db.Char(64)
  limits           Json?                                    // {humansOnly:false, languages:null}
  @@unique([strategyId, sourceId])
  @@map("m3_lit_strategy_query")
}

model M3LitRun {
  id               String      @id @db.Uuid
  strategyId       String      @db.Uuid
  queryId          String      @db.Uuid
  sourceId         String      @db.Uuid
  windowFrom       DateTime    @db.Date                     // inclusif
  windowTo         DateTime    @db.Date                     // inclusif
  dateField        String      @db.VarChar(16)              // "edat" (PubMed) ; "entry_date" (Embase, à confirmer)
  scheduledFor     DateTime    @db.Timestamptz
  startedAt        DateTime?   @db.Timestamptz
  completedAt      DateTime?   @db.Timestamptz
  executedById     String?     @db.Uuid                     // null = système
  status           M3RunStatus @default(scheduled)
  reportedCount    Int?                                     // nombre affiché (ESearch Count / écran Embase)
  retrievedCount   Int?
  newCount         Int?
  duplicateCount   Int?
  splitParentRunId String?     @db.Uuid                     // bissection > 10 000
  attempts         Int         @default(0)
  error            String?
  rawAttachmentId  String?     @db.Uuid                     // réponse brute / fichier importé (haché)
  evidenceAttachmentId String? @db.Uuid                     // capture d'écran (manuel)
  searchRecordId   String?     @db.Uuid                     // → SearchRecord (source "literature")
  countMismatchJustification String?
  deadlineId       String?     @db.Uuid
  createdAt        DateTime    @default(now()) @db.Timestamptz
  hits             M3ArticleHit[]
  @@index([strategyId, sourceId, windowTo])
  @@map("m3_lit_run")
}

model M3Article {
  id               String      @id @db.Uuid
  pmid             String?     @unique
  doi              String?     @unique
  embasePui        String?     @unique
  fingerprint      String      @db.Char(64)                 // titre + 1er auteur + année
  title            String
  abstract         String?
  authors          Json                                     // [{last, fore, affiliation}] (métadonnées bibliographiques)
  correspondingAuthorContact Bytes?                         // PII : chiffré (pgcrypto), masqué
  journal          String?
  pubYear          Int?
  pubDate          String?                                  // tel que publié
  language         String?     @db.VarChar(8)
  publicationTypes String[]
  isConferenceAbstract Boolean @default(false)
  retracted        Boolean     @default(false)
  firstRetrievedAt DateTime    @db.Timestamptz              // base du jour 0 (notice)
  receivedByContractorAt DateTime? @db.Timestamptz          // si transmis par un tiers
  contractorPartnerId String?  @db.Uuid
  metadataVersion  Int         @default(1)
  createdAt        DateTime    @default(now()) @db.Timestamptz
  updatedAt        DateTime    @updatedAt @db.Timestamptz
  @@index([fingerprint])
  @@map("m3_article")
}

model M3ArticleHit {
  id               String      @id @db.Uuid
  runId            String      @db.Uuid
  run              M3LitRun    @relation(fields: [runId], references: [id])
  articleId        String      @db.Uuid
  rawRecord        Json                                     // notice telle que reçue
  dedupeStatus     M3DedupeStatus
  matchedBy        String?     @db.VarChar(16)              // pmid | doi | pui | fingerprint | trigram
  createdAt        DateTime    @default(now()) @db.Timestamptz
  @@unique([runId, articleId])
  @@map("m3_article_hit")
}

model M3Screening {
  id               String      @id @db.Uuid
  articleId        String      @db.Uuid
  substanceId      String      @db.Uuid
  level            M3ScreenLevel
  reviewerId       String      @db.Uuid
  decidedAt        DateTime    @db.Timestamptz
  l1Decision       M3L1Decision?
  notRelevantReason M3NotRelevantReason?
  rationale        String?
  criteriaChecklist Json?                                   // L2 : par patient {reporter,patient,product,reaction}
  qcSampled        Boolean     @default(false)
  qcReviewerId     String?     @db.Uuid
  qcDecision       M3L1Decision?
  qcAgree          Boolean?
  qcAt             DateTime?   @db.Timestamptz
  supersededById   String?     @db.Uuid                     // réexamen
  @@index([substanceId, level, decidedAt])
  @@map("m3_screening")
}

model M3ArticleOutcome {
  id               String      @id @db.Uuid
  articleId        String      @db.Uuid
  substanceId      String      @db.Uuid
  presentationIds  String[]    @db.Uuid
  type             M3OutcomeType
  patientIndex     Int?                                     // 1..n (un cas par patient identifiable)
  patientDescriptor String?    @db.VarChar(64)              // "homme, 54 ans" — jamais d'initiales
  missingCriterion M3MissingCriterion?
  exclusionCriterion M3ExclusionCriterion?
  presumedOwnProduct Boolean   @default(false)
  day0             DateTime?   @db.Date                     // America/Toronto
  day0Basis        M3Day0Basis?
  day0OverrideReason String?
  summary          String?                                  // constat (signal / RSA)
  meddraPtCode     Int?
  meddraVersion    String?     @db.VarChar(8)
  proposedById     String      @db.Uuid
  confirmedById    String?     @db.Uuid                     // PSQ
  confirmedAt      DateTime?   @db.Timestamptz
  handoffStatus    M3HandoffStatus?
  m1CaseId         String?     @db.Uuid
  m2SignalId       String?     @db.Uuid
  createdAt        DateTime    @default(now()) @db.Timestamptz
  updatedAt        DateTime    @updatedAt @db.Timestamptz
  deletedAt        DateTime?   @db.Timestamptz
  deletedReason    String?
  @@index([substanceId, type])
  @@map("m3_article_outcome")
}

model M3ArticleCopy {
  id               String      @id @db.Uuid
  articleId        String      @db.Uuid
  attachmentId     String?     @db.Uuid                     // → Attachment (PDF), WORM
  acquisitionChannel M3AcquisitionChannel?
  licenceId        String?     @db.Uuid
  openAccessLicence String?                                 // ex. "CC BY 4.0"
  requestedAt      DateTime?   @db.Timestamptz
  receivedAt       DateTime?   @db.Timestamptz              // base du jour 0 (texte intégral)
  cost             Decimal?    @db.Decimal(10, 2)
  currency         String?     @db.Char(3)
  restrictions     String?
  sharedWithHcAt   DateTime?   @db.Timestamptz
  sharedWithHcRequestRef String?
  translationAttachmentId String? @db.Uuid                  // REQ-M3-018
  @@map("m3_article_copy")
}

model M3CopyrightLicence {
  id               String      @id @db.Uuid
  provider         String                                   // éditeur, agence de licences (à confirmer)
  scope            String                                   // usage interne, réglementaire...
  allowsRegulatorySharing Boolean @default(false)
  maxRetentionYears Int?                                    // null = illimité
  validFrom        DateTime    @db.Date
  validTo          DateTime?   @db.Date
  contractDocumentId String    @db.Uuid
  @@map("m3_copyright_licence")
}

model M3LocalSourceReview {
  id               String      @id @db.Uuid
  sourceId         String      @db.Uuid
  issueLabel       String                                   // "vol. 72 n° 3, mars 2027"
  reviewedAt       DateTime    @db.Timestamptz
  reviewerId       String      @db.Uuid
  articlesFound    Int         @default(0)
  searchRecordId   String      @db.Uuid
  evidenceAttachmentId String? @db.Uuid
  @@map("m3_local_source_review")
}
```

Contraintes SQL de la migration :

- `CHECK (window_to >= window_from)` ;
- `CHECK (frequency_days <= 14 OR risk_justification IS NOT NULL)` ;
- `CHECK (type <> 'excluded_not_own_product' OR exclusion_criterion IS NOT NULL)` ;
- `CHECK (type <> 'invalid_case' OR missing_criterion IS NOT NULL)` ;
- `CHECK (type <> 'valid_case' OR (day0 IS NOT NULL AND day0_basis IS NOT NULL))` ;
- index unique partiel sur une seule stratégie `active` par substance ;
- déclencheur qui refuse un `DELETE` physique.

---

## 6. Règles d'échéance

Les règles sont définies dans `packages/contracts/deadlines/m3.ts`. Les délais sont en jours civils et le jour 0 est une date America/Toronto.

| RULE_CODE | Jour 0 | Délai | Rappels / escalade | Preuve de respect | Base |
|---|---|---|---|---|---|
| `M3_LIT_SEARCH_CYCLE` | `windowTo` de la dernière exécution `completed`, par stratégie × source | `frequencyDays` (7 par défaut ; 14 au plus sans justification signée) | J-2, J0 ; escalade au pv_head à J+1 | `M3LitRun.completed` + `SearchRecord` | REQ-M3-001, 008 |
| `M3_LIT_MANUAL_IMPORT` | `scheduledFor` d'une exécution `manual_pending` | 2 j | J0 ; escalade à J+1 | import validé | REQ-M3-001 |
| `M3_LIT_L1_SCREEN` | `M3Article.firstRetrievedAt` | 3 j (interne, **à confirmer**, SOP Biomed) | J-1, J0 ; escalade au pv_head | `M3Screening` L1 | REQ-M3-006, 010 |
| `M3_LIT_FULLTEXT_REQUEST` | décision L1 `potential_icsr` ou `needs_full_text` | Demande dans 1 j ; réception visée en 5 j (interne, **à confirmer**) | J0 (demande), J+3 (relance du fournisseur) | `requestedAt`, `receivedAt` | REQ-M3-006 |
| `M3_LIT_L2_REVIEW` | `receivedAt` du texte intégral, ou décision L1 si le résumé suffit | 3 j (interne) | J-1, J0 | `M3Screening` L2 + issues confirmées | REQ-M3-009 |
| `M3_LIT_CASE_HANDOFF` | jour 0 du cas (§3.2) | 2 j pour créer le cas dans M1 (interne), ce qui laisse au moins 13 j à M1 | J0 ; escalade immédiate au pv_head | `handoffStatus=sent` + `m1CaseId` | REQ-M3-010 |
| *(référence)* `M1_HC_SERIOUS_DOMESTIC_ADR_15D` / `M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D` | jour 0 transmis par M3 | 15 j civils : **règles de M1**, ni déclarées ni planifiées par M3 (registre 04 §2) | M1 | M1 | REQ-M3-010 |
| `M3_LIT_LOCAL_SOURCE_REVIEW` | dernière revue de la source | `reviewEveryDays` (30 par défaut, ou à chaque numéro) | J-3, J0 | `M3LocalSourceReview` | REQ-M3-002 |
| `M3_LIT_STRATEGY_REVIEW` | approbation de la version | 365 j ; **30 j** après un événement `safety.signal.validated` sur la substance | J-30, J-7 | nouvelle version approuvée ou revue « sans changement » signée | REQ-M3-003, 004 |
| `M3_LIT_QC_SAMPLE` | 1er jour du mois | 10 j | J-3 | échantillon revu | REQ-M3-004 |
| `M3_LIT_PERIOD_SUMMARY` | événement `safety.report.data_locked` | 10 j (laisse au moins 60 j avant `M2_HC_ASR_FINALIZE_70D`) | J-3, J0 | `literature.period_summary.ready` | REQ-M3-015 |
| `M3_LIT_RETENTION_25Y` *(classe de conservation `RetentionClassDef` de M0, pas une échéance : INT-10)* | création | 25 ans | — | `retentionUntil` dérivé | REQ-M3-016 |

**Calculs codés** (`packages/contracts/deadlines/m3.ts` et `apps/api/src/m3-literature/rules/`, couverture ≥ 90 %) :

```ts
export function nextWindow(prev: {windowTo: LocalDate} | null, strategyEffectiveFrom: LocalDate, runDate: LocalDate)
  : {windowFrom: LocalDate; windowTo: LocalDate}            // windowFrom = prev?.windowTo ?? effectiveFrom ; windowTo = runDate - 1 j
export function coverageGaps(runs: {windowFrom: LocalDate; windowTo: LocalDate}[], from: LocalDate, to: LocalDate): Interval[] // doit être []
export function computeLiteratureDay0(input: Day0Input): {day0: LocalDate; basis: M3Day0Basis}  // tableau §3.2
export function attributeProduct(input: AttributionInput): AttributionProposal             // §3.4
export function splitWindowIfOver(count: number, w: Window, max = 10_000): Window[]          // bissection
```

---

## 7. API

Préfixe `/api/v1/m3`. Schémas Zod dans `packages/contracts/src/m3/`. Toutes les écritures sont auditées.

| Méthode | Chemin | Rôle | Entrée | Sortie | Événements émis |
|---|---|---|---|---|---|
| GET/PUT | `/sources[/:id]` | lecture / admin_system, pv_head | `{accessMode, importFormats, reviewEveryDays, licenceId, active}` | `LitSource` | — |
| GET | `/strategies` | lecture | `?substanceId&status` | `LitStrategy[]` | — |
| POST | `/strategies` | pv_specialist, pv_head, medical_reviewer | `{substanceId, basedOnVersionId?}` | `LitStrategy` (draft) | — |
| PATCH | `/strategies/:id` | auteur (état draft) | `{frequencyDays, riskJustification, relevanceCriteria, includeClass, effectiveFrom}` | `LitStrategy` | — |
| PUT | `/strategies/:id/terms` | auteur | `[{category, value, language}]` | `Term[]` | — |
| PUT | `/strategies/:id/queries` | auteur | `[{sourceId, queryText, limits}]` | `Query[]` | — |
| POST | `/strategies/:id/preview-count` | auteur | `{sourceId, windowFrom, windowTo}` | `{count}` (ESearch, PubMed seulement) | — |
| GET | `/strategies/:id/diff/:otherId` | lecture | — | différences entre versions | — |
| POST | `/strategies/:id/submit` | auteur | — | `LitStrategy` (in_review) | — |
| POST | `/strategies/:id/approve` | pv_head (e-sign) | `{esign: EsignProof}` | `LitStrategy` (approved) | `literature.strategy.approved` |
| POST | `/strategies/:id/review-no-change` | pv_head (e-sign) | `{rationale}` | `LitStrategy` | — |
| GET | `/runs` | lecture | `?strategyId&status&from&to` | `LitRun[]` | — |
| POST | `/runs` | pv_specialist, pv_head | `{strategyId, sourceId}` (exécution immédiate de la fenêtre due) | `LitRun` | — |
| POST | `/runs/:id/retry` | pv_specialist | — | `LitRun` | — |
| POST | `/runs/:id/import` | pv_specialist (état `manual_pending`) | multipart `{file, format, reportedCount, executedAt, evidence}` | `LitRun` (completed) | `literature.run.completed` |
| GET | `/coverage` | lecture | `?substanceId&from&to` | `{intervals[], gaps[]}` | — |
| GET | `/articles` | lecture | `?q&substanceId&decision&from&to` | `Article[]` (paginé) | — |
| GET | `/articles/:id` | lecture | — | `Article` + passages, tris, issues, copies | — |
| POST | `/articles/manual` | pv_specialist | `{source, citation, pmid?, doi?, receivedByContractorAt?, contractorPartnerId?}` | `Article` | — |
| GET | `/screening/queue` | pv_specialist, medical_reviewer | `?level=L1\|L2&substanceId&olderThanDays` | file de travail | — |
| POST | `/screening` | pv_specialist, medical_reviewer, pv_head | `{articleId, substanceId, level, l1Decision?, notRelevantReason?, rationale, criteriaChecklist?}` | `Screening` | `literature.article.screened` |
| POST | `/articles/:id/outcomes` | pv_specialist, medical_reviewer | `[{substanceId, type, patientIndex?, patientDescriptor?, missingCriterion?, exclusionCriterion?, summary?, meddraPtCode?}]` (jour 0 calculé par le serveur) | `ArticleOutcome[]` | — |
| POST | `/outcomes/:id/confirm` | PSQ (e-sign `reviewed`) | `{day0Override?, reason?}` | `ArticleOutcome` | `literature.case.identified` / `literature.signal_candidate.raised` / `literature.asr_finding.recorded` |
| POST | `/outcomes/:id/handoff` | système (après confirmation), pv_specialist (relance) | — | `{m1CaseId}` | `literature.case.handed_off` |
| POST | `/articles/:id/copies` | pv_specialist, medical_reviewer | multipart `{file?, acquisitionChannel, licenceId?, openAccessLicence?, cost?, requestedAt?, receivedAt?}` | `ArticleCopy` | — |
| GET | `/copies/:id/view` | rôles autorisés (§4) | — | flux PDF avec filigrane | audit `view` |
| POST | `/copies/:id/share-with-hc` | pv_head, regulatory_affairs | `{hcRequestRef}` | `ArticleCopy` | — |
| GET/POST | `/licences` | pv_head, regulatory_affairs | `{provider, scope, allowsRegulatorySharing, maxRetentionYears, validFrom, validTo, contractDocumentId}` | `CopyrightLicence` | — |
| POST | `/local-sources/:id/reviews` | pv_specialist | `{issueLabel, articlesFound, evidence?, articles[]?}` | `LocalSourceReview` | `literature.run.completed` (manuel) |
| GET/POST | `/qc/samples` | pv_head, qa / second réviseur | `{month}` / `{screeningId, qcDecision}` | échantillon / résultat | — |
| GET | `/period-summary` | M2 (compte de service), lecture | `?substanceId&from&to` | `{coverageOk, gaps[], runs[], cases[], signals[], findings[], secondaryStudies[]}` | — |
| GET | `/kpis` | lecture | `?from&to&substanceId` | indicateurs §9 | — |
| POST | `/evidence-packages` | pv_head, qa | `{substanceId?, from, to}` | `{jobId}`, puis ZIP PDF/A | — |

**API consommées** (demandes de contrat) :

- **DC-M3-01, M1** (**acceptée avec modification**, 04 §1 : M1 crée d'abord un intake `literature` valide, exécute le contrôle de doublons, puis le cas) : `POST /api/v1/m1/cases/from-literature`, avec :
  - entrée : `{substanceId, presentationIds[], presumedOwnProduct, day0, day0Basis, literatureReference:{citation, pmid?, doi?, embasePui?, isConferenceAbstract}, primarySourceAuthor:{lastName, firstName?, contact? (PII)}, patientIndex, patientDescriptor, reactionsVerbatim[], translationAttachmentId?, articleCopyAttachmentId?, m3OutcomeId}` ;
  - sortie : `{intakeId, intakeNumber, caseId?, caseNumber?, status: created|followup_linked|duplicate_review}` (`caseId` absent tant qu'un doublon possible est en revue chez M1) ;
  - comportement attendu : l'appel est idempotent sur `m3OutcomeId`.
- **DC-M3-02, M1** (**acceptée**) : `GET /api/v1/m1/cases/search?pmid&doi`, qui renvoie `[{caseId, caseNumber, literaturePatientIndex}]`.
- **DC-M3-03, M0** (**acceptée**) : `SearchRecordService.create({source:'literature', sourceModule:'m3', query, runAt, resultsCount, reviewerId, evidenceDocumentId, detailRef})` (M0 §7.1.12), dans la transaction de l'exécution.

---

## 8. Événements

Schémas dans `packages/contracts/events/m3.ts`. Préfixe : `literature`.

**Publiés**

| Nom | Charge utile | Consommateurs |
|---|---|---|
| `literature.strategy.approved` | `{strategyId, substanceId, version, effectiveFrom, frequencyDays}` | M7 |
| `literature.run.completed` | `{runId, strategyId, sourceCode, windowFrom, windowTo, reportedCount, retrievedCount, newCount, searchRecordId}` | M2 (couverture), M7 |
| `literature.run.failed` | `{runId, strategyId, sourceCode, attempts, error}` (sans donnée personnelle) | M0 notifications |
| `literature.article.screened` | `{articleId, substanceId, level, decision}` | — |
| `literature.case.identified` | `{outcomeId, articleId, substanceId, day0, day0Basis, presumedOwnProduct}` | M0 (alerte) |
| `literature.case.handed_off` | `{outcomeId, m1CaseId}` | M7 |
| `literature.signal_candidate.raised` | `{outcomeId, articleId, substanceId, meddraPtCode?, summary, citation}` | **M2** (création d'un signal) |
| `literature.asr_finding.recorded` | `{outcomeId, articleId, substanceId, type, summary, citation, publicationDate}` | **M2** (synthèse du RSA) |
| `literature.period_summary.ready` | `{substanceId, from, to, coverageOk, documentVersionId}` | **M2** |

**Consommés**

| Nom | Émetteur | Réaction M3 |
|---|---|---|
| `icsr.case.created` | M1 | Lie le cas à l'issue (`m1CaseId`) si `sourceRef.m3OutcomeId` est présent |
| `icsr.case.nullified` | M1 | Annote l'issue sans la supprimer |
| `safety.signal.validated` | M2 | Crée l'échéance `M3_LIT_STRATEGY_REVIEW` à 30 j (ajout de termes) |
| `safety.report.data_locked` | M2 | Contrôle de couverture `[periodStart, DLP]`, puis `M3_LIT_PERIOD_SUMMARY` ; alerte si écart |
| `core.deadline.missed` | M0 | Bandeau et tâche de justification |
| `core.presentation.din_status_changed` | M0 | Met à jour les dates de première vente utilisées par `attributeProduct` |
| `icsr.case.created` (avec `sourceRef` = issue M3) | M1 | Renseigne `m1CaseId` quand le cas a été créé après une revue de doublon |

---

## 9. Écrans

Routes sous `apps/web/app/[locale]/(app)/m3/…`, avec i18n `m3.*`. La mention de non-responsabilité et l'avis de droit d'auteur du NCBI sont affichés en pied de page de tous les écrans qui montrent des données PubMed (REQ-M3-020).

1. **Tableau de bord** (`/m3`) :
   - **calendrier de couverture** par substance × source : une bande continue verte, et une **rupture rouge** en cas d'écart ;
   - exécutions dues, en retard et en échec ;
   - files L1 et L2 avec leur âge ;
   - cas identifiés et transmis ;
   - alertes de jour 0.
   - Indicateurs : % d'exécutions à temps ; nombre d'écarts de couverture (cible 0) ; notices par exécution ; % nouvelles et % doublons ; délai médian entre la récupération et la décision L1 ; taux de passage de L1 à L2 ; délai médian d'obtention du texte intégral ; délai entre le jour 0 et la création du cas M1 (cible ≤ 2 j) ; cas créés par substance ; signaux transmis ; taux de désaccord au contrôle qualité ; coût des copies.
2. **Stratégies** (`/m3/strategies`, `/m3/strategies/[id]`) :
   - termes par catégorie avec indicateur de complétude ;
   - éditeur de requête par source, avec un aperçu du nombre de résultats pour PubMed ;
   - fréquence et justification ;
   - différences entre versions, soumission et approbation ;
   - document `TPL-M3-STRATEGY`.
3. **Exécutions** (`/m3/runs`, `/m3/runs/[id]`) :
   - fenêtre, requête exacte et hachage, nombres affichés, récupérés, nouveaux et doublons ;
   - réponse brute, `SearchRecord`, erreurs, relance ;
   - **assistant d'import manuel** en 4 étapes : copier la requête, exporter, téléverser, contrôler le nombre.
4. **Tri de niveau 1** (`/m3/screening/l1`) : liste dense avec titre et résumé, termes surlignés, raccourcis clavier (`N` non pertinent, `A` agrégé, `C` cas potentiel, `F` texte intégral), motifs, tri par âge.
5. **Tri de niveau 2** (`/m3/screening/l2/[articleId]`) :
   - visionneuse du texte intégral avec filigrane ;
   - grille des 4 critères par patient ;
   - assistant d'attribution (§3.4) avec la proposition et sa justification ;
   - jour 0 calculé et affiché avec sa base ;
   - issues multiples ;
   - envoi à la confirmation du PSQ.
6. **Fiche article** (`/m3/articles/[id]`) : métadonnées, exécutions où l'article est apparu, historique des tris, copies, issues, liens vers M1 et M2, audit.
7. **Sources locales** (`/m3/local-sources`) : revues et congrès suivis (**liste à confirmer par Biomed**), journal des numéros revus, prochaine échéance.
8. **Droits d'auteur** (`/m3/copyright`) : licences, copies obtenues par voie et par coût, partages avec Santé Canada, alertes de conflit de conservation.
9. **Contrôle qualité** (`/m3/qc`) : échantillons du mois, revue à l'aveugle, accords et désaccords.
10. **Preuves** (`/m3/evidence`) : génération du paquet d'inspection.

---

## 10. Documents, gabarits et exports

| Code | Document | Contenu et champs fusionnés | Signatures | Sortie |
|---|---|---|---|---|
| `TPL-M3-STRATEGY` | Stratégie de recherche (par substance et par version) | `{{substance.inn_fr/inn_en}}`, termes par catégorie, requête exacte par source, limites, fréquence et justification, critères de pertinence, sources locales, champ de la classe, date d'entrée en vigueur, historique des versions | authored (pv_specialist), approved (pv_head) | DOCX, PDF/A |
| `TPL-M3-RUN-LOG` | Journal d'exécution (par exécution, ou consolidé par mois) | Source, requête et hachage, fenêtre, date et heure, nombres, doublons, preuve, réviseur ; liste des notices et décisions L1 | — (preuve générée et hachée) | PDF/A |
| `TPL-M3-L2-FORM` | Fiche d'évaluation de niveau 2 | Référence, critères par patient, attribution (critère d'exclusion ou présomption), jour 0 et base, issues, confirmation du PSQ | reviewed (PSQ) | PDF/A |
| `TPL-M3-PERIOD-SUMMARY` | Synthèse de la littérature de la période (section 11 du PBRER et volet canadien) | Couverture (exécutions et zéro écart), sources, nombre de notices, cas identifiés (liens M1), constats importants (études de groupe, classe), études sur données secondaires, signaux transmis | authored, reviewed (PSQ) ; fusionnée dans le RSA M2 | DOCX, PDF/A |
| `TPL-M3-EVIDENCE-INDEX` | Index du paquet de preuves | Stratégies en vigueur, exécutions avec `SearchRecord`, résultats nuls, imports manuels avec captures, revues locales, contrôles qualité | — | PDF/A (ZIP) |
| Export interne | Notices et décisions | Usage de travail seulement : pas de soumission, pas de texte intégral | — | CSV |

La liste des notices peut contenir des résumés protégés par le droit d'auteur. Elle est réservée à l'usage interne et n'est jamais incluse dans une soumission, sauf demande de Santé Canada (REQ-M3-013 et 023).

---

## 11. Intégrations externes

| Intégration | URL / mode | Fréquence | Format | Erreurs et mode dégradé |
|---|---|---|---|---|
| **PubMed E-utilities** (NCBI) | `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi`, `efetch.fcgi`, `epost.fcgi` (base décrite dans L9 et L10). Paramètres : `db=pubmed`, `term`, `usehistory=y`, `datetype=edat`, `mindate` et `maxdate` (`AAAA/MM/JJ`), `retmax` ≤ 10 000, `retstart` ; EFetch `retmode=xml` en POST par lots de 200 ; `tool=biovigil` et `email` (boîte générique du développeur Biomed, **enregistrée auprès du NCBI**) ; `api_key` dans `@biovigil/config` | Selon la stratégie (7 j par défaut) ; exécution à 02 h HE ; reprises d'historique la fin de semaine ou entre 21 h et 5 h HE | XML PubMed | Limiteur de débit de **8 requêtes/s** avec clé et 2/s sans clé (marge sous 10 et 3). Si le nombre dépasse 10 000 : bissection de la fenêtre. Erreurs HTTP 429 et 5xx : 3 tentatives avec délai croissant (30 s, 2 min, 10 min), puis `failed` et alerte. **Mode dégradé** : exécution manuelle sur pubmed.ncbi.nlm.nih.gov avec export et import (même assistant que pour Embase). Sémantique exacte de `edat` (date d'entrée dans PubMed) **à confirmer** par le lot M3-04 ; à défaut, chevauchement de 7 jours. |
| **Embase** (Elsevier) | Import manuel par défaut. Formats d'export d'embase.com à prendre en charge : RIS, CSV, XML (**à confirmer** à la livraison de la licence). API Search et Retrieval possible plus tard si Elsevier l'accorde (`m3.embase.api.enabled=false`) | Selon la stratégie | Fichier d'export | Écart entre le nombre importé et le nombre affiché : justification obligatoire. Import refusé sans requête, date et heure d'exécution et preuve |
| Revues locales non indexées et congrès | Revue manuelle, par numéro. Liste proposée, **à confirmer par Biomed** avec vérification de l'indexation : Québec Pharmacie, L'actualité pharmaceutique, Canadian Pharmacists Journal, Canadian Journal of Hospital Pharmacy, Le Médecin du Québec, résumés des congrès de la SCPH et de l'AQPP, revues canadiennes en dépendances | `reviewEveryDays` | PDF, saisie | Échéance manquée : tâche et escalade |
| Concédant ou fournisseur de veille (le cas échéant) | Réception de notices ou d'articles avec `receivedByContractorAt` | Selon l'entente | Courriel, fichier | Rapprochement mensuel ; audit du tiers (REQ-M3-017) |
| Textes intégraux en accès libre | Option PMC (lien depuis la notice PubMed). Autres services de découverte en accès libre **à confirmer** | À la demande | PDF | Sinon, demande d'achat ou de fourniture (fournisseur **à confirmer**) |
| M1 | DC-M3-01 et DC-M3-02 (§7) | API synchrone idempotente (+ événement `icsr.case.created` en retour) | JSON | Si M1 est indisponible : file de réessai (`handoffStatus=failed`) et alerte immédiate, puisque le délai de 15 j court |
| M2 | Événements `literature.*` et API `/period-summary` | Événementiel | JSON | — |

---

## 12. Piste d'audit et validation

**Éléments audités** :

- versions de stratégie (création, modification, soumission, approbation, retrait) ;
- exécutions (planification, début, fin, échec, relance, import) avec les hachages de la réponse brute et du fichier ;
- dédoublonnage (fusion proposée, confirmée ou refusée) ;
- chaque décision L1 et L2, et chaque issue ;
- **modification du jour 0** (motif et contre-signature) ;
- transmission à M1 ;
- affichage et téléchargement d'un texte intégral ;
- partage avec Santé Canada ;
- licences ;
- contrôle qualité.

**Contrôles de validation propres à M3** (entrées pour M7) :

1. `coverageGaps` est vide sur 2 ans simulés, y compris lors des changements de version de stratégie et après des exécutions en échec puis relancées.
2. La conformité au NCBI est vérifiée par test : limiteur de débit (pas plus de N requêtes/s), présence de `tool`, `email` et `api_key` dans chaque appel, bissection au-delà de 10 000.
3. Les analyseurs (XML PubMed, RIS, CSV) sont validés sur des **notices synthétiques** de référence, notamment les caractères accentués, les auteurs collectifs, l'absence de résumé et les publications rétractées.
4. Le dédoublonnage atteint un rappel de 100 % sur les identifiants exacts ; les fusions par similarité ne sont que proposées, jamais automatiques.
5. `computeLiteratureDay0` et `attributeProduct` sont couverts par des tables de décision (un test par ligne des §3.2 et §3.4).
6. Une exécution réussie avec 0 résultat crée tout de même `SearchRecord` et `M3LitRun` (REQ-M3-008).
7. Le filigrane est présent sur toute copie affichée ; aucun texte intégral n'est joint à un courriel.
8. Aucune PII n'apparaît dans les journaux applicatifs (`correspondingAuthorContact` est chiffré et absent des journaux).
9. La séparation des tâches est respectée (approbation de stratégie, contrôle qualité).

---

## 13. Tests d'acceptation

Fichiers : `apps/api/tests/acceptance/m3/*.feature`. Toutes les données sont synthétiques ; les réponses PubMed sont simulées à partir de fichiers fixes de test.

```gherkin
# language: fr
Fonctionnalité: Stratégies et exécutions

  Scénario: Fréquence de plus de 14 jours refusée sans justification (REQ-M3-001)
    Étant donné une stratégie en brouillon pour "oxycodone"
    Quand je fixe la fréquence à 21 jours sans justification
    Alors la réponse est "422 VALIDATION"
    Quand j'ajoute une justification fondée sur le risque
    Alors la stratégie peut être soumise à l'approbation

  Scénario: Termes obligatoires par catégorie (REQ-M3-003, REQ-M3-004)
    Étant donné une stratégie sans terme de catégorie "drug_class"
    Quand je la soumets
    Alors la soumission est refusée avec le message i18n "m3.errors.missingTermCategory"

  Scénario: Échéance du cycle de recherche (REQ-M3-001)
    Étant donné une exécution PubMed terminée sur la fenêtre "2027-01-01 → 2027-01-14" avec une fréquence de 14 jours
    Alors l'échéance "M3_LIT_SEARCH_CYCLE" suivante est le "2027-01-28"

  Scénario: Fenêtres contiguës sans écart (REQ-M3-008)
    Étant donné une exécution terminée jusqu'au "2027-01-14"
    Et une exécution en échec le "2027-01-21" puis relancée avec succès le "2027-01-23"
    Quand je consulte la couverture du "2027-01-01" au "2027-01-22"
    Alors la liste des écarts est vide

  Scénario: Exécution sans résultat consignée (REQ-M3-008, REQ-M3-005)
    Étant donné que PubMed renvoie "Count=0" pour la fenêtre
    Quand l'exécution se termine
    Alors un "SearchRecord" est créé avec "results_count=0"
    Et l'exécution a le statut "completed"

  Scénario: Plus de 10 000 notices (REQ-M3-020)
    Étant donné que PubMed renvoie "Count=15000" pour la fenêtre "2027-01-01 → 2027-01-31"
    Quand l'exécution démarre
    Alors la fenêtre est divisée en sous-fenêtres de moins de 10 000 notices chacune
    Et l'union des sous-fenêtres couvre exactement la fenêtre d'origine

  Scénario: Respect des limites du NCBI (REQ-M3-020)
    Étant donné une clé API configurée
    Quand 500 lots EFetch sont demandés
    Alors aucun intervalle d'une seconde ne compte plus de 8 requêtes
    Et chaque requête contient les paramètres "tool", "email" et "api_key"

  Scénario: Import manuel Embase avec preuve (REQ-M3-021, REQ-M3-008)
    Étant donné une exécution Embase au statut "manual_pending"
    Quand je téléverse un fichier RIS de 42 notices sans capture d'écran
    Alors l'import est refusé
    Quand je fournis la capture, la date et l'heure d'exécution et le nombre affiché "42"
    Alors l'exécution passe à "completed" et un "SearchRecord" est créé

Fonctionnalité: Dédoublonnage
  Scénario: Même PMID dans deux exécutions (REQ-M3-006)
    Étant donné l'article PMID "99000001" déjà trié au niveau 1
    Quand une nouvelle exécution le récupère de nouveau sans modification
    Alors la notice est marquée "duplicate_prior" et n'entre pas dans la file L1

  Scénario: Cas déjà présent dans M1 (REQ-M3-006)
    Étant donné un cas M1 dont la référence de littérature a le DOI "10.9999/synthetic.001"
    Quand une issue "valid_case" est proposée pour cet article et ce patient
    Alors le système propose de lier le cas existant au lieu d'en créer un nouveau

Fonctionnalité: Jour 0 et validité des cas
  Scénario: Jour 0 à la récupération de la notice (REQ-M3-010)
    Étant donné une notice récupérée le "2027-02-03T07:00:00Z" dont le résumé réunit les 4 critères
    Quand le PSQ confirme l'issue "valid_case"
    Alors le jour 0 est le "2027-02-03" avec la base "notice_retrieval"
    Et M1 reçoit ce jour 0, ce qui donne une échéance de 15 jours au "2027-02-18"

  Scénario: Jour 0 à la réception par un tiers (REQ-M3-010)
    Étant donné un article transmis par le fournisseur de veille, reçu par lui le "2027-03-01"
    Et saisi dans BioVigil le "2027-03-04"
    Alors le jour 0 proposé est le "2027-03-01" avec la base "contractor_receipt"

  Scénario: Un cas par patient identifiable (REQ-M3-009)
    Étant donné un article qui décrit 3 patients identifiables ayant eu une réaction au tapentadol
    Quand je confirme les issues
    Alors 3 issues "valid_case" (patients 1, 2 et 3) sont créées et transmises à M1

  Scénario: Critère manquant (REQ-M3-009)
    Étant donné un article qui mentionne « quelques patients » sans détails
    Quand je propose "invalid_case" sans critère manquant
    Alors la réponse est "422 VALIDATION"

  Scénario: Cas étranger, marque non identifiée, hors du pays de commercialisation (REQ-M3-011)
    Étant donné un cas survenu en Allemagne, méthylphénidate, sans marque
    Et des DIN Biomed commercialisés seulement au Canada
    Quand l'assistant d'attribution s'exécute
    Alors il propose "excluded_not_own_product" avec le critère "country_of_marketing"

  Scénario: Cas canadien, marque non identifiée (REQ-M3-011, REQ-M3-012)
    Étant donné un cas survenu au Canada, méthadone, sans marque
    Quand l'assistant d'attribution s'exécute
    Alors il propose "valid_case" avec "presumedOwnProduct" à vrai
    Et la charge utile envoyée à M1 contient la mention « marque non identifiée »

  Scénario: Produit d'un autre titulaire suspecté par l'auteur (REQ-M3-012)
    Étant donné un article où l'auteur suspecte un autre médicament que l'oxycodone
    Alors l'issue proposée est "other_mah_product_suspected" et aucun cas M1 n'est créé

  Scénario: Étude sur données secondaires (REQ-M3-014, REQ-M3-015)
    Étant donné une étude de cohorte sur base de données administratives
    Quand je choisis l'issue "secondary_data_study"
    Alors aucun cas M1 n'est créé
    Et l'événement "literature.asr_finding.recorded" est émis

  Scénario: Signal potentiel transmis à M2 (REQ-M3-015)
    Étant donné une série de cas publiée qui suggère une nouvelle association avec la lisdexamfétamine
    Quand le PSQ confirme l'issue "signal_candidate"
    Alors l'événement "literature.signal_candidate.raised" est émis avec la citation

Fonctionnalité: Droits d'auteur et preuves
  Scénario: Texte intégral sans voie d'obtention refusé (REQ-M3-023)
    Quand je téléverse un PDF sans "acquisitionChannel"
    Alors la réponse est "422 VALIDATION"

  Scénario: Affichage avec filigrane et audit (REQ-M3-013, REQ-M3-016)
    Étant donné une copie obtenue par abonnement
    Quand un "pv_specialist" l'affiche
    Alors chaque page porte le filigrane avec son nom et la date
    Et un événement d'audit "view" est enregistré

  Scénario: Synthèse de période pour le RSA (REQ-M3-015)
    Étant donné l'événement "safety.report.data_locked" pour la période "2027-06-15 → 2028-06-14"
    Quand la couverture est complète
    Alors "literature.period_summary.ready" est émis avec "coverageOk" à vrai
```

---

## 14. Lots de travail pour agents Claude Code

Chemins : API `apps/api/src/m3-literature/<sous-dossier>/`, interface `apps/web/app/[locale]/(app)/m3/<écran>/`, worker `apps/worker/src/m3/`.

**Vagues** :

- **Vague 1** : M3-01, puis M3-02.
- **Vague 2** : lots **P** en parallèle.
- **Vague 3** : M3-15 et M3-16.

Les lots M3 peuvent avancer en parallèle de M2, puisque les deux modules ne partagent que des événements et des contrats.

| ID | Titre | Description courte | Dépend de | Fichiers possédés | Estimation (j-agent) | Critères de fin | P |
|---|---|---|---|---|---|---|---|
| M3-01 | Schéma Prisma M3 | Modèles du §5, contraintes SQL, chiffrement de `correspondingAuthorContact`, amorçage des sources (PubMed, Embase, liste locale provisoire) | M0 (core.prisma) | `packages/db/schema/m3.prisma`, `packages/db/migrations/*_m3_init/`, `packages/db/seed/m3/` | 1,5 | Migration en CI ; tests des contraintes | — |
| M3-02 | Contrats et règles | Schémas Zod, événements `literature.*`, règles du §6 ; `nextWindow`, `coverageGaps`, `computeLiteratureDay0`, `attributeProduct`, `splitWindowIfOver` ; demandes DC-M3-01 à 03 | M3-01 | `packages/contracts/src/m3/`, `packages/contracts/events/m3.ts`, `packages/contracts/deadlines/m3.ts`, `apps/api/src/m3-literature/rules/`, `docs/contract-requests/2026-11-28-m3-*.md` | 2 | Couverture ≥ 90 % ; tables de décision §3.2 et §3.4 testées ligne par ligne | — |
| M3-03 | Stratégies versionnées | CRUD, termes, requêtes, différences, soumission et approbation (e-sign), revue « sans changement », document `TPL-M3-STRATEGY` | M3-02 | `m3-literature/strategies/`, `web/m3/strategies/`, `packages/documents/templates/m3/strategy/` | 2 | Scénarios « Stratégies » verts ; une seule stratégie active par substance | P |
| M3-04 | Connecteur PubMed | Client E-utilities (ESearch avec historique, EFetch XML en POST), limiteur de débit, réessais, bissection au-delà de 10 000, analyseur XML, stockage de la réponse brute ; vérification documentée de `edat` | M3-02 | `apps/worker/src/m3/pubmed/`, `m3-literature/connectors/pubmed/`, `apps/api/tests/fixtures/m3/pubmed/` | 2,5 | Scénarios NCBI verts ; fichiers fixes synthétiques ; aucun appel réseau en CI | P |
| M3-05 | Planificateur et couverture | Calcul des fenêtres, planification à 02 h HE, échéances `M3_LIT_SEARCH_CYCLE`, API `/coverage`, `SearchRecord` (DC-M3-03) | M3-02 | `apps/worker/src/m3/scheduler.ts`, `m3-literature/runs/`, `m3-literature/coverage/` | 1,5 | Aucun écart sur 2 ans simulés ; relance après échec | P |
| M3-06 | Import manuel (Embase et autres) | Assistant en 4 étapes, analyseurs RIS, CSV et XML, contrôle du nombre affiché, preuve obligatoire ; option API Embase désactivée | M3-05 | `m3-literature/imports/`, `web/m3/runs/import/` | 2 | Scénario Embase vert ; jeux RIS et CSV synthétiques | P |
| M3-07 | Dédoublonnage | Normalisation des PMID, DOI et PUI, empreinte, `pg_trgm` (proposition de fusion), statuts `duplicate_prior` et `updated_prior`, contrôle croisé avec M1 (DC-M3-02, simulé) | M3-04 ou M3-06 (un des deux suffit) | `m3-literature/dedupe/` | 1,5 | Scénarios « Dédoublonnage » verts | P |
| M3-08 | Tri de niveau 1 | File de travail, surlignage des termes, raccourcis, motifs, traitement par lot, âge des notices, `M3_LIT_L1_SCREEN` | M3-07 | `m3-literature/screening/l1/`, `web/m3/screening/l1/` | 2,5 | Accessibilité WCAG AA au clavier ; Playwright | P |
| M3-09 | Tri de niveau 2 et issues | Grille des 4 critères par patient, assistant d'attribution, issues multiples, calcul du jour 0, confirmation PSQ (e-sign), `TPL-M3-L2-FORM` | M3-08, M3-11 | `m3-literature/screening/l2/`, `m3-literature/outcomes/`, `web/m3/screening/l2/`, `packages/documents/templates/m3/l2-form/` | 2,5 | Scénarios « Jour 0 et validité » verts | — |
| M3-10 | Transmission à M1 et M2 | Client DC-M3-01 (idempotent), file de réessai, événements `literature.case.*`, `signal_candidate`, `asr_finding`, `M3_LIT_CASE_HANDOFF` | M3-09 | `m3-literature/handoff/`, `m3-literature/adapters/m1/` | 1,5 | M1 simulé ; reprise après panne sans doublon | — |
| M3-11 | Textes intégraux et droits d'auteur | Demande et réception, voie d'obtention et licence obligatoires, visionneuse avec filigrane (côté serveur), registre des licences, partage avec Santé Canada, alerte de conflit de conservation | M3-02 | `m3-literature/copies/`, `m3-literature/licences/`, `web/m3/copyright/` | 2 | Scénarios « Droits d'auteur » verts | P |
| M3-12 | Sources locales | Paramétrage, revues par numéro, `SearchRecord`, échéances `M3_LIT_LOCAL_SOURCE_REVIEW` | M3-05 | `m3-literature/local-sources/`, `web/m3/local-sources/` | 1 | Revue « rien trouvé » consignée | P |
| M3-13 | Contrôle qualité | Échantillonnage mensuel, revue à l'aveugle, taux de désaccord, réexamen | M3-08 | `m3-literature/qc/`, `web/m3/qc/` | 1 | Séparation des tâches testée | P |
| M3-14 | Synthèse de période (vers M2) | Consommation de `safety.report.data_locked`, contrôle de couverture, API `/period-summary`, gabarit `TPL-M3-PERIOD-SUMMARY` | M3-05, M3-10 | `m3-literature/period-summary/`, `packages/documents/templates/m3/period-summary/` | 1,5 | Scénario « Synthèse de période » vert ; contrat lu par M2-06 | P |
| M3-15 | Tableau de bord, indicateurs et preuves | `/m3`, calendrier de couverture, `/kpis`, paquet de preuves ZIP PDF/A, `TPL-M3-RUN-LOG`, `TPL-M3-EVIDENCE-INDEX` | M3-05, M3-08, M3-10 | `m3-literature/dashboard/`, `m3-literature/evidence/`, `web/m3/(dashboard)/`, `web/m3/evidence/`, `packages/documents/templates/m3/evidence/` | 2 | Indicateurs vérifiés sur un jeu fixe | P (avec M3-16) |
| M3-16 | Acceptation et E2E | Fichiers `.feature` du §13, Playwright (stratégie, exécution, L1, L2, transmission), matrice REQ vers les tests | tous | `apps/api/tests/acceptance/m3/`, `apps/web/tests/e2e/m3/`, `docs/validation/m3-trace.csv` | 1,5 | 100 % des REQ-M3 couverts ; CI verte | P (avec M3-15) |

---

## 15. Questions ouvertes

1. **Santé Canada.** Jour 0 d'un cas de littérature : faut-il retenir la date de disponibilité de la notice (choix prudent retenu) ou celle de la lecture par l'évaluateur ? Lorsque les critères n'apparaissent que dans le texte intégral, la date de réception de celui-ci est-elle acceptable, et sous quel délai d'obtention ?
2. **Santé Canada.** Critère « nom du produit » : un cas étranger qui vise le produit du concédant (même formulation, même fabricant, marque étrangère) concerne-t-il le DIN Bio- de Biomed ?
3. **Santé Canada.** La fréquence au moins bimensuelle (GUI-0102) s'applique-t-elle par source (y compris Embase en import manuel) ou à l'ensemble de la veille ?
4. **Biomed.** Fréquence par défaut de 7 j ou de 14 j ? Faut-il un abonnement Embase, et à quelles conditions (export, nombre d'utilisateurs, fouille de textes) ? Faut-il un fournisseur de veille externe et une entente avec un droit d'audit ?
5. **Biomed.** Quelle liste définitive de revues locales et de congrès suivre, et lesquels ne sont pas indexés dans PubMed ou Embase ?
6. **Biomed (service juridique).** Quel cadre de droit d'auteur s'applique à la copie interne d'articles à des fins de PV (licence collective, achat à l'unité) ? Peut-on conserver les copies 25 ans ? Peut-on les transmettre à Santé Canada ? Peut-on indexer le texte intégral ?
7. **Biomed.** Valider les délais internes (L1 en 3 j, demande de texte intégral en 1 j, L2 en 3 j, création dans M1 en 2 j) et le taux d'échantillonnage du contrôle qualité (10 %) dans une SOP.
8. **NCBI.** Inscrire `tool` et `email` (boîte générique du développeur, sans donnée personnelle d'un employé) et obtenir la clé API du compte de service.
9. ~~**M1.** Valider les contrats DC-M3-01 et DC-M3-02~~ **Résolu** (04 §1) ; le traitement des cas « présumés » et « marque non identifiée » est porté par M1 (C.1.11 / récit), à vérifier en recette commune M1-38 et M3-10.

---

## 16. Sources

Toutes ces pages ont été consultées le **2026-11-28**.

| Réf. | Titre | URL |
|---|---|---|
| L1 | Lignes directrices sur les bonnes pratiques de pharmacovigilance (GUI-0102) : Règlement (veille environnementale, signaux, C.01.017 à C.01.020), en vigueur le 2026-05-22 | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html |
| L2 | GUI-0102 : Système de pharmacovigilance (audits des tiers, ententes, PSQ) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/systeme-pharmacovigilance.html |
| L3 | Reporting adverse reactions to marketed health products : Guidance document for industry (2018 ; page modifiée le 2026-02-19), §2.1, 3.1, 3.2, 3.4, 3.5, 3.6, 4.1.3, 4.1.5 | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html |
| L4 | Avis : clarification de la section 4.3 (critères d'exclusion pour l'identification du produit), 2026-02-19 | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/clarification-section-4-3-reporting-adverse-reactions-marketed-health-products-guidance-notice.html |
| L5 | Règlement sur les aliments et drogues, art. C.01.016 à C.01.020.1 | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/page-48.html |
| L6 | Guidance on preparing and submitting summary reports : Preparing annual summary reports under the FDR (littérature) | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/preparing-annual-summary-reports-fdr.html |
| L7 | ICH E2C(R2), §3.11 Literature | https://database.ich.org/sites/default/files/E2C_R2_Guideline.pdf |
| L8 | EMA, GVP Module VI Rév. 2 : Collection, management and submission of reports (VI.B.1.1.2, VI.B.2) | https://www.ema.europa.eu/en/documents/regulatory-procedural-guideline/guideline-good-pharmacovigilance-practices-gvp-module-vi-collection-management-submission-reports_en.pdf |
| L9 | NCBI, A General Introduction to the E-utilities (usage guidelines and requirements) | https://www.ncbi.nlm.nih.gov/books/NBK25497/ |
| L10 | NCBI, The E-utilities In-Depth : Parameters, Syntax and More | https://www.ncbi.nlm.nih.gov/books/NBK25499/ |
| L11 | Elsevier Developer Portal : Embase APIs | https://dev.elsevier.com/embase_apis.html |
