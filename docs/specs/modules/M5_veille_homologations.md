# M5 — Veille réglementaire et suivi des homologations (spécification de module)

| Élément | Valeur |
|---|---|
| Module | M5 — Veille réglementaire et suivi des homologations (DIN, licences, concédants, concurrents) |
| Propriétaire | Agent E (voir `01_architecture.md` §4) ; dépend de M0 |
| Version de la spec | 0.1 (brouillon pour revue AR et AQ), 28 novembre 2026 |
| Paquets et dossiers possédés | `packages/db/schema/m5.prisma`, `packages/db/seed/m5/**`, `apps/api/src/m5-regwatch/**`, `apps/worker/src/m5/**`, `apps/web/app/[locale]/(m5)/**`, `apps/api/tests/acceptance/m5/**`, `docs/specs/m5/**`. Les contrats (`packages/contracts/src/m5/**`, `packages/contracts/deadlines/m5.ts`, `packages/contracts/events/m5/**`) sont **proposés** par M5 et publiés par M0 (demande de contrat, `CLAUDE.md` §6). |
| Convention | « confirmé » : vérifié dans une source officielle ouverte pendant la rédaction (28 nov. 2026), ou dans `revision.md` section E ou `R1_exactitude.md` (27-28 nov. 2026), comme indiqué. « à confirmer » : non vérifié, ou décision de Biomed requise. Les comportements « à confirmer » sont derrière un indicateur (feature flag) réglé sur la valeur la plus prudente (`CLAUDE.md` §7). Toutes les valeurs financières viennent de `roi2/model_d.json` et portent la mention « estimation ». |

---

## 1. Objectif et périmètre

M5 tient le **tableau de bord des homologations** de Biomed : chaque produit, teneur et DIN de la trousse, chaque autorisation, avec ses jalons prévus, prévus révisés et réels, ses écarts, ses normes de service et ses frais, ainsi que le pipeline des concédants. M5 assure aussi la **veille concurrentielle** (DIN, AC, présentations génériques en cours d'examen, cessations, pénuries, rappels), la **veille réglementaire** (lois, règlements, lignes directrices, frais, formulaires, classés par impact et convertis en tâches), le **registre des recherches** (`SearchRecord`, avec import des recherches antérieures) et le **rapport mensuel au PDG**, avec la VAN recalculée quand un jalon glisse.
**Hors périmètre** : déclarations de Biomed sur ses propres pénuries, rappels, pertes et vols, rapport mensuel RSD (M4) ; transmission électronique des dossiers (M6) ; PV et signaux (M1 à M3, qui consomment les données Canada Vigilance collectées par M5) ; avis juridique (brevets, contrats) ; comptabilité.

---

## 2. Exigences réglementaires

Abréviations (URL complètes au §16) : **[RSD]** Règlement sur les substances désignées, DORS/2025-242 ; **[RAD]** Règlement sur les aliments et drogues, C.R.C., ch. 870 ; **[RévE]** `revision.md` section E (faits vérifiés le 27 nov. 2026) ; **[R1]** `review2/R1_exactitude.md` (28 nov. 2026) ; **[NR]** normes de rendement des présentations de drogues ; **[FX]** frais d'examen ; **[FL]** frais de LEPP et de licence de distributeur ; **[NSL]** norme de service, nouvelle licence de distributeur ; **[GUI-0127]** gestion des demandes de LEPP ; **[TA]** ligne directrice sur le traitement administratif ; **[GSUR]** liste des présentations génériques en cours d'examen ; **[RDI]** Registre des drogues innovantes ; **[LGO]** Licence du gouvernement ouvert – Canada 2.0.

| REQ | Exigence (en clair) | Base | Délai ou fréquence | Source (URL officielle consultée) | Statut |
|---|---|---|---|---|---|
| REQ-M5-001 | Chaque teneur est un produit distinct qui porte son propre DIN. En licence croisée, le DIN Bio- s'obtient par une présentation **administrative** fondée sur la lettre d'autorisation (LoA) du titulaire, ou par une **demande de DIN** pour une drogue de la division 1. Le produit reste identique à celui du titulaire, sauf le nom et le fabricant. | [TA] s. 2.4.5 | Par DIN | [TA] | confirmé ([R1] B-2) |
| REQ-M5-002 | Les étiquettes du DIN licencié sont mises à jour dans les **30 jours** suivant la mise à jour de celles du titulaire. | [TA] s. 2.4.5 | 30 j après la connaissance | [TA] | confirmé ([R1] B-2) |
| REQ-M5-003 | Normes de rendement de Santé Canada (jours civils) : présentation « Administratif » = 45 j (examen préliminaire administratif) ; DDIN administratif = 45 j ; DDIN étiquetage seulement = 45 + 120 (45 + 75 après un ANC) ; DDIN norme d'étiquetage = 60 + 60 ; PADN = 45 + 180 (45 + 150 après un ANC). | [NR] | Par présentation | [NR] | confirmé (consulté le 28 nov. 2026). Le découpage de la ligne « Administratif » (45 j, ou 45 + 45) est **à confirmer** ; valeur prudente retenue : 45 j au total |
| REQ-M5-004 | Frais d'examen, versionnés par date d'effet (1er avril) : présentation administrative 1 020 $ (1 049 $ au 1er avril 2027) ; DIN norme d'étiquetage 1 945 $ (2 000 $) ; étiquetage seulement 6 436 $ (6 617 $) ; PADN études comparatives 71 953 $ (73 968 $) ; PADN chimie et fabrication 44 269 $ (45 509 $). | Arrêté sur les prix (frais d'examen) | Indexation au 1er avril | [FX] | confirmé (consulté le 28 nov. 2026) |
| REQ-M5-005 | Petite entreprise : réduction de 50 % sur les présentations ; le statut doit être valide **au dépôt** et expire un an après l'inscription. Crédit automatique de 25 % si la norme de rendement n'est pas tenue. Facture émise à la décision. | Page « Facturation, paiement et atténuation » ; page « Crédit » | Statut annuel | [R1] B-2, B-3 (URL au §16) | confirmé ([R1]) ; application aux demandes de DIN de la division 1 : **à confirmer** |
| REQ-M5-006 | Droit de vendre : 5 626 $ par DIN sur ordonnance (5 784 $ au 1er avril 2027), réduction de 25 % pour une petite entreprise ; facture le 1er octobre, payable en 30 jours ; aucune facture pour un DIN dormant au 1er octobre. | Arrêté sur les prix ; ligne directrice sur le droit de vendre | Annuel | [R1] B-3 ; [RévE] | confirmé |
| REQ-M5-007 | Déclaration de mise en marché dans les **30 jours** suivant la première vente. | [RAD] C.01.014.3 | 30 j | [RévE] | confirmé ([RévE]) |
| REQ-M5-008 | Avis annuel de drogue (C.01.014.5), base de la facture du droit de vendre. | [RAD] C.01.014.5 | Annuel ; date limite **à confirmer** (« avant le 1er octobre » selon [RévE], « mi-août » selon [R1]) : défaut prudent 15 août | [RévE] ; [R1] | à confirmer |
| REQ-M5-009 | Licence RSD : une par installation (art. 7) ; elle indique, pour chaque opération, chaque substance visée (al. 12(1)c)) ; validité de 3 ans au plus (al. 12(1)g)) ; demande signée par le RP (par. 11(3)). Ajouter une substance exige une modification (art. 19). | [RSD] art. 7, 11, 12, 19 | — | [RévE] ; [R1] B-1 | confirmé |
| REQ-M5-010 | Norme de service du BSC : nouvelle licence = **270 jours civils** à partir d'un dossier complet (7 + 249 + 7 + 7), cible 90 %, résultat publié 87 % (2020-2021). Le temps de construction n'est pas compté ; l'inspection n'a pas de délai fixe. | Norme de service ; politique du BSC | 270 j | [NSL] | confirmé (consulté le 28 nov. 2026). Les métadonnées de la page indiquent « 30 jours ouvrables » : contradiction **à confirmer** |
| REQ-M5-011 | Autres normes du BSC : renouvellement 90 j ; modification 45 j ; changement de personnel 45 j ; permis 45 j (5 + 30 + 5 + 5). Réponse à un avis d'intention de refuser : 10 jours (politique). | Politique du BSC | — | [RévE] | confirmé ([RévE]) |
| REQ-M5-012 | Frais de la licence de distributeur autorisé : 6 078 $ par installation (6 200 $ au 1er avril 2027), exigibles au dépôt ou au renouvellement ; report possible à la fin de la 1re année civile ; remise de 25 % si la norme n'est pas tenue ; aucun frais pour les permis ni les modifications. | DORS/2011-79, art. 31 | Par demande | [FL] ; [RévE] | confirmé (consulté le 28 nov. 2026) |
| REQ-M5-013 | Le RP signe les demandes de renouvellement (art. 15) et de modification (art. 19). Préparer le renouvellement 4 à 6 mois avant l'échéance. | [RSD] art. 15, 19 | Échéance − 180 j / − 120 j | [R1] B-1 | confirmé ; le délai de préparation est une pratique interne |
| REQ-M5-014 | Avis au ministre avant un nouveau produit fini ou une modification d'étiquette (art. 26) ; avis signé par le RP au moins **30 jours** avant une cessation (art. 29). | [RSD] art. 26, 29 | 30 j (art. 29) ; délai de l'art. 26 **à confirmer** | [RévE] | confirmé (art. 29) ; à confirmer (art. 26) |
| REQ-M5-015 | Permis d'importation : un par importation ; signé par le RQ ou un RQS ; valide 180 jours au plus, sans dépasser la licence ; déclaration dans les **15 jours** suivant le dédouanement, y compris à quantité nulle. | [RSD] art. 34 à 39 ; CS-GD-016 | 15 j | [RévE] | confirmé ([RévE]) |
| REQ-M5-016 | LEPP : exercer une activité visant une drogue contrôlée ou un stupéfiant sans licence RSD est interdit (C.01A.004(3)a)), mais déposer la demande ne l'est pas. La demande nomme chaque drogue contrôlée ou stupéfiant (C.01A.005j)(i)). Norme de 250 jours d'examen, modifications comprises ; accusé de réception en 20 j, contact pour l'inspection en 90 j, rapport en 180 j ; réponse aux lacunes en 30 jours ouvrables ; examen annuel avant le 1er avril ; crédit de 25 % si la norme n'est pas tenue. | [RAD] C.01A.004, C.01A.005 ; [GUI-0127] | 250 j ; annuel | [R1] B-1 ; [RévE] A-19 | confirmé |
| REQ-M5-017 | Frais de LEPP : un seul frais par bâtiment canadien, selon l'activité la plus en amont (importation 38 916 $ ; 40 006 $ au 1er avril 2027), plus **1 107 $ par bâtiment étranger et par an** (1 138 $) ; réduction de 25 % pour une petite entreprise ; prorata trimestriel pour une nouvelle licence. | Arrêté sur les prix (LEPP) | Annuel | [FL] ; [R1] B-3 | confirmé (consulté le 28 nov. 2026) |
| REQ-M5-018 | Avis à Santé Canada 60 jours avant toute activité visant un produit stérile (sémaglutide, testostérone, hydromorphone injectable). | Modalités de la LEPP 101061-B (8 déc. 2025) | 60 j avant | Document interne de Biomed (non consulté) | à confirmer |
| REQ-M5-019 | Québec : le ministre reconnaît le fabricant (art. 62) et n'inscrit que le médicament d'un fabricant reconnu (art. 60). Engagement de l'annexe I et résolution du conseil d'administration. Obligations récurrentes : statistiques de ventes au 1er septembre et au 1er mars ; rapport annuel des génériques au 1er mars ; prix garanti pour 2 formats au plus ; paiement à 90 j (pharmaciens) ou 120 j (grossistes). | Loi sur l'assurance médicaments (A-29.01) ; règl. A-29.01, r. 2 | Semestriel ; annuel | [RévE] A-13 à A-16 | confirmé ([RévE]) ; procédure de dépôt de la reconnaissance : **à confirmer** |
| REQ-M5-020 | Prix : dépôt à l'APP (formulaire TPF) **avant** la demande à l'INESSS. Paliers : 85 % (75 % s'il existe une entente pour la marque), 50 %, 25 % (solides oraux) ou 35 % (autres formes). Entente APP–ACMG prolongée de 2 ans à compter du 1er octobre 2026. | Infolettre RAMQ 242 ; cadre APP des génériques | Par produit | Page APP ; communiqué du 11 juin 2026 | confirmé (consulté le 28 nov. 2026) ; « 55 % après 3 mois » : [RévE] A-17 ; pourcentages d'entrée **à confirmer** auprès de l'APP |
| REQ-M5-021 | INESSS : génériques évalués en continu, dépôt en tout temps ; 0 $ si les indications sont déjà inscrites ; 10 542 $ pour une nouvelle teneur ou forme ; 12 mises à jour de la Liste autorisées en 2026 ; un avis au ministre est publié à chaque mise à jour. | Pages INESSS | Continu | Pages INESSS (§16) | confirmé (consulté le 28 nov. 2026) |
| REQ-M5-022 | Protection des données et brevets : le [RDI] (mis à jour chaque semaine) donne la date « sans dépôt » (6 ans) et la fin de la protection (8 ans, + 6 mois en pédiatrie). Une présentation administrative qui renvoie au dossier d'origine ne redéclenche pas l'art. 5 du RMB(AC) (pas de formulaire V). Le registre des brevets est mis à jour chaque nuit. | [RAD] C.08.004.1 ; RMB(AC), DORS/93-133 | Hebdomadaire ; quotidien | [RDI] ; page de téléchargement du registre des brevets ; [R1] B-1 | confirmé (registres consultés) ; durées de C.08.004.1 : **à confirmer** (non revérifiées en [RévE]) |
| REQ-M5-023 | Pénuries et cessations (veille seulement : les déclarations de Biomed relèvent de M4) : avis au moins 6 mois avant une pénurie prévue, sinon 5 jours ; cessation 12 mois avant, ou 5 jours après la décision. Le site officiel est « Pénuries de produits de santé Canada » depuis le 18 janvier 2026 ; son API a changé. | [RAD] C.01.014.9, C.01.014.91 (DORS/2026-96) | — | [R1] B-1 ; bulletin LEPP 193 | confirmé |
| REQ-M5-024 | Réutilisation des données ouvertes : attribution « Contient de l'information visée par la Licence du gouvernement ouvert – Canada » ; ne jamais laisser croire à un appui officiel ; la licence ne couvre pas les renseignements personnels. | [LGO] 2.0 | Chaque export ou rapport | [LGO] | confirmé (consulté le 28 nov. 2026) |
| REQ-M5-025 | La législation fédérale peut être reproduite sans autorisation, avec diligence (exactitude), sans être présentée comme version officielle. La codification est mise à jour environ aux 2 semaines (2 à 3 semaines de décalage) : la Gazette prime pour la détection. | Décret sur la reproduction de la législation fédérale | 2 semaines | FAQ du site Lois de Justice | confirmé (consulté le 28 nov. 2026) |
| REQ-M5-026 | Gazette du Canada : Partie I chaque samedi (en ligne le vendredi à 14 h HE) ; Partie II un mercredi sur deux à 9 h HE ; éditions spéciales possibles. | — | Hebdomadaire ; aux 2 semaines | Page « À propos de la Gazette » | confirmé (consulté le 28 nov. 2026) |
| REQ-M5-027 | Toute recherche qui fonde une décision réglementaire est enregistrée de façon immuable (requête, date, source, résultat, preuve, auteur) et reste consultable. | `CLAUDE.md` §2 ; REQ-M0-034 (ALCOA+), REQ-M0-038 (copie authentique) | Chaque recherche | — | exigence interne (aucune exigence réglementaire propre à M5 ; **à confirmer** par M7) |
| REQ-M5-028 | Les données de référence saisies à la main (frais, normes, dates d'échéance) sont vérifiées par une seconde personne avant d'être utilisées. | REQ-M0-035 | Chaque saisie critique | — | confirmé (exigence M0) |

---

## 3. Processus métier

### 3.1 Processus (étapes numérotées)

**P1 — Création du référentiel produit et des autorisations (import initial puis saisie)**
1. L'import initial (lot M5-29c, §5.4) crée les 10 `Product`, les 29 `ProductPresentation` (DIN `null`, `din_status = pending` ; « 00000000 » de la maquette n'est jamais enregistré comme DIN) et les `Substance` avec leur annexe RSD.
2. Pour chaque teneur, M5 crée le jeu d'autorisations du scénario choisi (gabarit d'autorisations, §5.3) : par exemple, en D, une présentation administrative (LoA), le droit de vendre, la déclaration de mise en marché et l'inscription à la Liste ; par produit, la soumission à l'APP et l'évaluation par l'INESSS ; par installation, la licence RSD ; pour Biomed, la modification de la LEPP, la reconnaissance RAMQ et le statut de petite entreprise.
3. Chaque autorisation reçoit sa norme de service et son frais attendu, calculés à la date de dépôt prévue (référentiel versionné, §5.1 `M5FeeSchedule`).
4. Les AR complètent : numéro de dossier, concédant, bâtiments étrangers, documents.

**P2 — Plan de référence, prévision et réel des jalons**
1. Import du plan : `timeline.json` (scénarios A, B, C) et plan D (`seed/m5/scenario_d_baseline.json`, construit à partir des sources du §5.4). Chaque palier devient un `M5Milestone`, avec ses dépendances (`depend_de`) et ses bornes optimiste, probable et pessimiste.
2. Conversion des mois en dates (jour 0 = 1er décembre 2026, convention de `timeline.json`) : début = jour 0 + `debut_mois` mois ; fin = jour 0 + `fin_mois` mois − 1 jour ; une demi-mois ajoute 15 jours. Test de référence : B15 (`fin_mois` 24,5) donne le 15 déc. 2028 (« mi-déc. 2028 ») ; B06 (16) donne le 31 mars 2028.
3. Gel du plan de référence (`M5Baseline.frozen_at`) par une signature `approved` (`regulatory_affairs`). Toute nouvelle référence crée une version ; l'ancienne reste consultable.
4. Prévision : la date prévue d'un jalon = max(date prévue saisie, fin prévue des prédécesseurs + décalage). Le calcul suit l'ordre topologique des dépendances (passe avant, du type CPM). Une date réelle saisie fige le jalon.
5. Écart = date prévue (ou réelle) − date de référence, en jours civils. État : `late` si l'écart est positif et la date de référence est passée ; `at_risk` si l'écart est positif ou si une norme de service de Santé Canada est dépassée sur l'autorisation liée.
6. Liaison aux autorisations : la fin d'un jalon de dépôt = `submitted_at` ; la fin d'un jalon de décision = `issued_at`. La prévision d'une décision = dépôt (ou accusé de réception) + norme de service + jours d'horloge arrêtée, ou référence historique de Biomed (`M5Benchmark`) si l'indicateur `M5_FORECAST_USE_BENCHMARK` est actif (défaut : **actif**, car Santé Canada n'a pas tenu ses normes pour Biomed en 2025).
7. Tout changement de prévision d'un jalon du chemin critique d'une vague émet `homologation.milestone.slipped` et déclenche P6.

**P3 — Pipeline des concédants**
1. Création d'une fiche `M5LicensorDeal` par couple produit × concédant candidat (import : README et NOTES §6, corrigés par [R1] B-4).
2. Étapes : identifié → présélection (BDPP vérifiée) → contacté → entente de confidentialité → lettre d'intention → diligence → offre reçue → négociation → entente signée → LoA reçue (ou abandon).
3. Diligence : liste de contrôle (§5.1 `M5DiligenceItem`) : statut BDPP du DIN du concédant ; brevets et protection des données ; avis de liberté d'exploitation (avocat) ; site de fabrication (Canada, pays ARM ou bâtiment étranger à ajouter à la LEPP) ; audit qualité ; entente qualité ; entente PV ; entente d'approvisionnement ; prix, redevance, partage de l'érosion, durée (au moins 10 ans, renouvelable), exclusivité au Québec, quantités minimales.
4. Comparaison des offres : coût effectif = prix d'achat (% du prix net) + redevance. Alerte si le coût effectif dépasse le seuil (45 %, R2 §5.1) ou si la durée est inférieure à 10 ans.
5. L'entente signée et la LoA reçue rendent possible le dépôt de la présentation administrative (contrôle bloquant, §3.2).

**P4 — Veille concurrentielle**
1. Chaque connecteur (§11) s'exécute selon son calendrier. Il sauvegarde la réponse brute (stockage objet, SHA-256), normalise, compare à l'état précédent et crée un `SearchRecord` par exécution.
2. Le moteur de correspondance compare chaque observation aux entrées de la liste de veille (`M5WatchlistEntry` : nos 10 molécules, les concédants, les concurrents, nos DIN et ceux des concédants).
3. Chaque changement pertinent crée une `M5Alert`, dédupliquée par `dedup_key`, avec une gravité (§3.4).
4. Triage par les AR : pertinente, à surveiller ou sans objet (motif obligatoire). Une alerte pertinente crée une `Task` (M0) et, au besoin, une mise à jour de fiche concédant ou de jalon.
5. Synthèse par molécule : nombre de génériques commercialisés et approuvés, rang d'entrée prévu de Biomed, entrées de la GSUR, pénuries et rappels actifs.

**P5 — Veille réglementaire**
1. Les connecteurs réglementaires (Gazette, Santé Canada, Justice, RAMQ, INESSS, APP, LégisQuébec) détectent les nouveaux documents et les pages modifiées.
2. Filtrage par mots-clés FR et EN et par source (§3.5), puis création d'un `M5RegulatoryItem` à l'état `detected`.
3. Présélection (`screened`) par les AR : sans objet (motif), ou à évaluer.
4. Évaluation d'impact : score calculé (§3.5), corrigé par l'évaluateur (motif si changement de niveau), domaines touchés, autorisations et modules visés, date d'entrée en vigueur, date limite de commentaires.
5. Plan d'action : tâches générées (§3.5), événement `regwatch.regchange.assessed` aux modules visés (M1 à M4, M6, M7).
6. Un impact `critical` exige une revue `qa` (signature `reviewed`) avant la clôture.
7. Un changement de frais ou de norme crée une **proposition** de nouvelle version du référentiel (§5.1), appliquée seulement après double vérification (REQ-M5-028).

**P6 — Glissement d'un jalon et recalcul de la VAN**
1. À l'événement `homologation.milestone.slipped` (ou chaque nuit), le service VAN calcule, pour chaque produit, le glissement en mois du jalon « 1re expédition » de sa vague : `glissement = max(0, indiceMois(prévision) − indiceMois(référence))`, avec `indiceMois(date) = (année − 2027) × 12 + mois` (janvier 2027 = 1, convention de `model_d.py`).
2. Le mois de lancement du produit devient le mois de référence de `model_d.py` + le glissement (TDAH 18, dépendance et testostérone 21, tapentadol et hydromorphone 24, sémaglutide 15).
3. Le moteur (port TypeScript exact de `model_d.py`, §3.6) recalcule les quatre scénarios, le sémaglutide et l'option oxycodone. Il enregistre un `M5NpvRun` avec ses entrées, ses sorties, la version du modèle (SHA-256 de `model_d.py`) et l'écart par rapport à la référence.
4. Alerte `npv_delta` si la VAN de base varie de plus de 0,5 M$ (seuil configurable) ou si une 1re expédition glisse d'au moins 1 mois.
5. Le rapport mensuel reprend la dernière exécution. Il affiche aussi la mise en garde de R2 : VAN avant impôts et sans fonds de roulement ; un mois de retard vaut environ 0,6 à 0,7 M$ de VAN avant impôts ; le cas central après impôts et BFR est d'environ 6,9 M$ (estimation R2).

**P7 — Registre des recherches**
1. Toute recherche faite par un connecteur, par une personne (formulaire « Recherche manuelle ») ou importée crée un `SearchRecord` (M0) et son détail `M5SearchRecordDetail`.
2. La preuve est jointe : réponse brute, capture PDF de la page, fichier téléchargé, avec SHA-256 et stockage WORM.
3. Chaque résultat utilisé dans une décision est lié à la décision (autorisation, fiche concédant, fait de référence, alerte).
4. Revalidation : un fait de référence utilisé dans un dépôt doit dater de moins de 90 jours (`M5_FACT_REVALIDATION_90D`). Sinon, une tâche de nouvelle vérification est créée avant le dépôt.

**P8 — Rapport mensuel au PDG**
1. Le 1er de chaque mois, le système fige les indicateurs (`M5KpiSnapshot`), les jalons (`M5MilestoneSnapshot`) et la dernière VAN.
2. Le brouillon est généré à partir du gabarit (§10) dans l'éditeur M0. Les AR le complètent (faits marquants, décisions demandées).
3. Signatures : `authored` (`regulatory_affairs`), `reviewed` (`qa`, facultatif selon le flag `M5_REPORT_QA_REVIEW`, défaut actif), `approved` (`qp_rsd` ou dirigeant désigné, **à confirmer**).
4. Export PDF/A et DOCX ; diffusion par notification sans PII (lien seulement).

### 3.2 Machine à états — autorisation (`RegulatoryAuthorization` + `M5AuthorizationDetail`)

```mermaid
stateDiagram-v2
  [*] --> planned
  planned --> in_preparation : start
  in_preparation --> submitted : submit (M6 ou saisie)
  submitted --> screening : acknowledge
  screening --> in_review : accept
  screening --> clock_stopped : request_info
  in_review --> clock_stopped : request_info / ANC
  clock_stopped --> in_review : respond
  in_review --> issued : issue
  in_review --> refused : refuse
  submitted --> withdrawn : withdraw
  in_review --> withdrawn : withdraw
  issued --> active : activate
  active --> renewal_due : J-180 avant expires_at
  renewal_due --> active : renewal issued
  active --> suspended : suspend
  suspended --> active : reinstate
  active --> expired : expires_at atteinte
  active --> cancelled : cancel
  planned --> not_required : waive_requirement
```

| État | Événement | État suivant | Rôle autorisé | Contrôle |
|---|---|---|---|---|
| `planned` | `start` | `in_preparation` | `regulatory_affairs` | Responsable désigné |
| `in_preparation` | `submit` | `submitted` | `regulatory_affairs` (ou M6 par `submission.transmission.sent`) | **Bloquant** : statut de petite entreprise valide si une réduction est appliquée ; pour `admin_submission_loa`, entente signée **et** LoA reçue ; pour `rsd_dealer_licence`, toutes les substances du portefeuille listées (REQ-M5-009, avertissement contournable avec motif) ; faits de référence de moins de 90 j ; pour `import_permit`, signataire RQ ou RQS |
| `submitted` | `acknowledge` | `screening` | `regulatory_affairs` | Date d'accusé de réception et numéro de dossier ; démarre l'horloge de la norme |
| `screening` / `in_review` | `request_info` | `clock_stopped` | `regulatory_affairs` | Date de la demande ; échéance de réponse si la règle existe (ex. 30 jours ouvrables pour la LEPP, 10 j pour un avis d'intention de refuser) |
| `clock_stopped` | `respond` | `in_review` | `regulatory_affairs` | Date de réponse ; jours d'arrêt cumulés |
| `in_review` | `issue` | `issued` | `regulatory_affairs` | Numéro (DIN, licence), date, conditions ; pièce jointe (lettre) obligatoire ; double vérification du numéro (REQ-M5-028) |
| `in_review` | `refuse` | `refused` | `regulatory_affairs` | Lettre jointe ; tâche « analyse du refus » |
| `issued` | `activate` | `active` | système | `expires_at` calculée (ex. licence RSD : au plus 3 ans) |
| `active` | horloge J-180 | `renewal_due` | système | Échéance `M5_RSD_RENEWAL_PREP` |
| `active` | `suspend` / `reinstate` | `suspended` / `active` | `regulatory_affairs` + `qp_rsd` | Motif ; alerte `critical` |
| `active` | horloge `expires_at` | `expired` | système | Alerte `critical` si une vente est encore planifiée |
| `planned` | `waive_requirement` | `not_required` | `regulatory_affairs` + approbation `qa` | Motif (ex. aucun permis si le concédant fabrique au Canada, [R1] B-1) |

### 3.3 Autres machines à états

| Entité | État | Événement | Suivant | Rôle | Contrôle |
|---|---|---|---|---|---|
| `M5Milestone` | `not_started` | `start` ou date de début réelle | `in_progress` | `regulatory_affairs` | — |
| `M5Milestone` | `in_progress` | `complete(actualEnd)` | `done` | `regulatory_affairs` | Preuve (document ou autorisation liée) pour un jalon `critical` |
| `M5Milestone` | tout état actif | recalcul : écart > 0 | `at_risk` / `late` | système | Événement `slipped` |
| `M5Milestone` | tout | `cancel(reason)` / `mark_na` | `cancelled` / `not_applicable` | `regulatory_affairs` | Motif |
| `M5Baseline` | `draft` → `frozen` → `superseded` | `freeze` (signature `approved`), `rebaseline` | — | `regulatory_affairs` | Une seule référence `frozen` par scénario ; motif du changement de référence |
| `M5LicensorDeal` | voir P3 | `advance(stage)` / `abandon(reason)` | étape suivante / `abandoned` | `regulatory_affairs` | `agreement_signed` exige le document signé ; `loa_received` exige la LoA |
| `M5Alert` | `new` | `triage(decision)` | `actionable` / `watch` / `dismissed` | `regulatory_affairs`, `qp_rsd`, `pv_head` (alertes rappel) | Motif si `dismissed` |
| `M5Alert` | `actionable` | `create_task` | `task_created` | idem | Tâche M0 liée |
| `M5Alert` | `task_created` / `watch` | `close` | `closed` | idem | Tâche terminée |
| `M5RegulatoryItem` | `detected` → `screened` → `assessing` → `assessed` → `action_plan` → `implemented` → `closed` (ou `not_applicable`) | `screen`, `assess`, `plan`, `implement`, `close` | — | `regulatory_affairs` ; `qa` revoit les `critical` | `closed` exige que les tâches liées soient terminées ; impact `critical` : signature `reviewed` (`qa`) |
| `M5IngestionRun` | `running` → `success` / `partial` / `failed` / `skipped_unchanged` | — | — | système ; `admin_system` (relance) | 3 essais, recul exponentiel ; alerte `connector_failure` après 2 échecs consécutifs |
| `M5MonthlyReport` | `draft` → `in_review` → `approved` → `distributed` (→ `superseded`) | voir P8 | — | voir P8 | Version signée immuable (M0) |
| `M5AuthorityQuestion` | `draft` → `sent` → `answered` → `closed` | — | — | `regulatory_affairs` | Réponse écrite jointe pour `answered` |

### 3.4 Gravité des alertes concurrentielles (règles par défaut, configurables)

| Gravité | Déclencheurs |
|---|---|
| `critical` | Rappel de type I visant une de nos molécules, un DIN de concédant ou un DIN Bio- ; DIN d'un concédant en négociation ou sous LoA qui passe à `Cancelled*` ou `Dormant` ; pénurie déclarée sur un DIN de concédant ; nouveau brevet inscrit contre le produit de référence d'une molécule en scénario B ; échec d'un connecteur pendant plus de 48 h |
| `high` | Nouveau DIN ou nouvel AC générique sur une de nos molécules ; nouvelle entrée de la GSUR sur une de nos molécules ; cessation ou pénurie d'un concurrent (opportunité) ; changement de statut d'un DIN de concédant candidat ; nouvelle date de fin de protection des données |
| `medium` | Rappel de type II ou III d'un concurrent ; mise à jour de la monographie ou de l'étiquetage du titulaire (déclenche REQ-M5-002 si un concédant est concerné) |
| `low` / `info` | Toute autre observation qui correspond à la liste de veille |

### 3.5 Classement de l'impact réglementaire

Score = portée + nature + urgence (par défaut ; l'évaluateur peut corriger avec motif).

| Composante | Valeurs |
|---|---|
| Portée | 3 : touche une autorisation de Biomed active ou en préparation, ou une règle d'échéance d'un module ; 2 : touche nos molécules, nos activités (RSD, LEPP, PV, Québec) ou nos concédants ; 1 : secteur pharmaceutique général ; 0 : sans objet |
| Nature | 3 : loi ou règlement publié dans la Partie II (en vigueur ou date fixée) ; 2 : projet de règlement (Partie I), ligne directrice, formulaire, frais, norme de service, politique ; 1 : avis informatif, consultation sans effet direct |
| Urgence | +1 si l'entrée en vigueur tombe dans 90 jours ou moins, ou si la date limite de commentaires tombe dans 30 jours ou moins |

Niveau : 7 et plus = `critical` ; 5 ou 6 = `high` ; 3 ou 4 = `medium` ; 1 ou 2 = `low` ; 0 = `none`.
Tâches générées : `critical` et `high` : « Évaluer l'impact » (2 ou 5 jours) ; puis, selon les domaines touchés, « Mettre à jour le référentiel de frais ou de normes », « Mettre à jour le gabarit ou formulaire », « Réviser la SOP » (M7), « Informer le module Mx » (événement), « Préparer des commentaires » (si une date limite existe). `medium` : « Évaluer l'impact » (15 j). `low` : aucune tâche ; mention au rapport mensuel.
Mots-clés de départ (FR/EN, configurables) : substances désignées / designated substances ; LRCDAS / CDSA ; aliments et drogues / food and drug ; licence d'établissement / establishment licence ; présentation abrégée, générique / abbreviated, generic ; présentation administrative / administrative submission ; frais, prix à payer / fees ; norme de service / service standard ; pénurie, cessation / shortage, discontinuation ; étiquetage / labelling ; pharmacovigilance ; rappel / recall ; opioïdes / opioids ; RMB(AC), brevets, protection des données / PM(NOC), patent, data protection ; Liste des médicaments ; reconnaissance du fabricant ; APP / pCPA ; INESSS ; Charte de la langue française. Résumé automatique par un modèle de langue : désactivé par défaut (flag `M5_LLM_SUMMARY = false`, **à confirmer** avec M7 : résidence des données et validation) ; s'il est activé, ce n'est qu'une suggestion, jamais une décision.

### 3.6 Moteur de VAN (port exact de `roi2/model_d.py`)

- Entrées par produit : `revMaturite` (M$ en 2033), `moisLancement` (M1 = janvier 2027), groupe. Valeurs de référence : méthylphénidate ER 9,1 / 18 ; lisdexamfétamine 8,0 / 18 ; amphétamine XR 2,4 / 18 ; buprénorphine/naloxone 1,6 / 21 ; méthadone 1,3 / 21 ; testostérone inj. 0,4 / 21 ; tapentadol 2,0 / 24 ; hydromorphone inj. 1,0 / 24 ; option oxycodone (B) 1,6 / 30 ; sémaglutide 10,0 / 15.
- Paramètres de scénario (défauts de `run`) : `share_f`, `supply`, `selling`, `fixed = 2,5`, `upfront = 1,5`, `platform = {2027: 2,0 ; 2028: 2,1}`, `dev = {}`, `erosion = 0,035`, `price_f = 1,0`, `disc = 0,10`, `fixed_start = 2028`. Scénarios : Prudent (0,625 ; 0,50 ; 0,25) ; Base (1,0 ; 0,40 ; 0,23) ; Trousse (1,0 ; 0,33 ; 0,23) ; Favorable (1,5 ; 0,33 ; 0,23).
- Rampe : points (0 ; 0), (12 ; 2/3), (18 ; 0,85), (30 ; 1,0), interpolation linéaire, 1,0 au-delà, 0 si k < 0.
- Boucle mensuelle sur 120 mois (`mi` = 0 à 119 ; `M = mi + 1` ; année = 2027 + ⌊mi/12⌋ ; `k = M − moisLancement`) : `niveau = rev × share_f × price_f × (1 − erosion)^((k/12) − 4,5) / 12` ; revenu = niveau × rampe(k).
- Par année : coût = revenu × `supply` ; vente = revenu × `selling` ; fixes si année ≥ `fixed_start` ; investissement = plateforme + `upfront` (2027) + `dev` ; BAIIA = revenu − coût − vente − fixes ; flux = BAIIA − investissement ; VAN = Σ flux / 1,10^(année − 2027 + 0,5) ; récupération = 1re année > 2028 où le cumul est positif.
- **Tests de référence (obligatoires)** : Base → VAN 22,9 ; creux −7,25 (affiché −7,2 dans `model_d.json`, arrondi de Python) ; récupération 2030 ; BAIIA 2033 6,89 ; Prudent −1,2 ; Trousse 30,8 ; Favorable 55,7 ; oxycodone 22,4 ; sémaglutide 13,9 (prudent 2,6) ; leviers (33,4 ; 28,6 ; 26,3 ; 24,6 ; 46,3) ; tous les lancements + 6 mois → 19,4. Tolérance ± 0,05 M$ (arrondi au demi pair de Python reproduit par `roundHalfEven`).
- Défauts connus du modèle (R2 §2, n° 8 et 9) : l'érosion est comptée depuis le lancement, donc un retard **sous-estime** son coût (18,7 au lieu de 19,4 pour + 6 mois une fois corrigé). La variante « R2 » (érosion au calendrier, BFR, impôts) est derrière le flag `M5_NPV_R2_VARIANT` (défaut : désactivé, **à confirmer** par la direction financière). Le rapport affiche toujours la référence `model_d` et, si le flag est actif, la variante R2 à côté.

---

## 4. Rôles et permissions

Rôles de `01_architecture.md` §6. Permissions M5 nommées `m5.<objet>.<action>`. **Demande de contrat CR-M5-03** : rôle `executive_reader` (PDG et direction : lecture du tableau de bord, du pipeline et des rapports approuvés ; aucune écriture). **Acceptée** (04 §1) : rôle ajouté au RBAC (`01_architecture.md` §6, M0 §4.2). Le rapport mensuel approuvé lui est aussi diffusé en PDF/A.

| Action | admin_system | pv_head | pv_specialist | qp_rsd | qa | regulatory_affairs | medical_reviewer | read_only_auditor |
|---|---|---|---|---|---|---|---|---|
| Lire le tableau de bord, les jalons et les autorisations | L | L | L | L | L | L | L | L |
| Créer ou modifier une autorisation, saisir les dates réelles (`m5.authorization.write`) | — | — | — | Permis RSD seulement | — | ✔ | — | — |
| Changer l'état d'une autorisation (`m5.authorization.transition`) | — | — | — | Permis RSD | — | ✔ | — | — |
| Geler ou remplacer un plan de référence (`m5.baseline.freeze`) | — | — | — | — | Revue | ✔ (signe `approved`) | — | — |
| Lire le pipeline des concédants, sans les conditions financières | — | L | — | L | L | ✔ | — | L |
| Lire et modifier les offres et conditions financières (`m5.deal.financials`) | — | — | — | — | — | ✔ | — | L (audit) |
| Gérer la liste de veille | — | ✔ | — | ✔ | — | ✔ | — | — |
| Trier une alerte (`m5.alert.triage`) | — | ✔ (rappels, PV) | ✔ (rappels) | ✔ (RSD) | ✔ | ✔ | — | — |
| Évaluer un changement réglementaire | — | ✔ | — | ✔ | ✔ | ✔ | — | — |
| Revoir un changement `critical` (signature `reviewed`) | — | — | — | — | ✔ | — | — | — |
| Proposer une version de frais ou de norme | — | — | — | — | — | ✔ | — | — |
| Vérifier une version de frais ou de norme (2e personne) | — | — | — | ✔ | ✔ | ✔ (autre que l'auteur) | — | — |
| Enregistrer une recherche manuelle | — | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| Configurer les sources et connecteurs, relancer une ingestion | ✔ (aucune saisie métier) | — | — | — | — | Relance seulement | — | — |
| Import manuel d'un fichier source (mode dégradé) | — | — | — | — | — | ✔ | — | — |
| Lancer un recalcul de VAN | — | — | — | — | — | ✔ | — | — |
| Rédiger le rapport mensuel (`authored`) | — | — | — | — | — | ✔ | — | — |
| Approuver le rapport mensuel (`approved`) | — | — | — | ✔ (**à confirmer**) | Revue | — | — | — |
| Consulter la piste d'audit M5 | — | — | — | — | ✔ | — | — | ✔ |

L = lecture ; ✔ = lecture et écriture.

---

## 5. Modèle de données du module

Fichier : `packages/db/schema/m5.prisma` (lot M5-01). Toutes les colonnes portent `@map` en `snake_case` et toutes les tables `@@map("m5_…")` : omis ci-dessous par concision. `id` = UUID v7. Horodatages en `timestamptz`. Champs **PII** chiffrés (`pgcrypto`, M0) et masqués. Entités communes **référencées, jamais redéfinies** : `Organization`, `Partner`, `Substance`, `Product`, `ProductPresentation`, `RegulatoryAuthorization`, `Person`, `User`, `Document`, `DocumentVersion`, `Deadline`, `Task`, `Submission`, `Attachment`, `SearchRecord`.

### 5.1 Schéma Prisma

```prisma
// ---------- Énumérations ----------
enum M5AuthSubtype {
  admin_submission_loa  din_application_div1  ands
  rsd_dealer_licence  rsd_licence_amendment  rsd_licence_renewal  rsd_personnel_change
  del_amendment  del_foreign_building  del_annual_review
  import_permit  export_permit
  market_notification  right_to_sell  annual_drug_notification  sterile_activity_notice
  ramq_manufacturer_recognition  pcpa_tpf  inesss_evaluation  ramq_listing
  small_business_status
}
enum M5AuthStatus { planned in_preparation submitted screening in_review clock_stopped issued refused withdrawn active renewal_due suspended expired cancelled not_required }
enum M5Scenario { A B C D }
enum M5MilestoneKind { task milestone gate }
enum M5MilestoneStatus { not_started in_progress at_risk late done cancelled not_applicable }
enum M5BaselineStatus { draft frozen superseded }
enum M5DealStage { identified screening contacted nda_signed loi_signed due_diligence offer_received negotiation agreement_signed loa_received abandoned }
enum M5DealProfile { approved_never_marketed mid_size competitor_unlikely existing_partner_ands brand_holder unknown }
enum M5Verification { confirmed to_confirm unverifiable superseded }
enum M5Severity { critical high medium low info }
enum M5AlertStatus { new actionable watch dismissed task_created closed }
enum M5AlertType { new_din din_status_change new_noc gsur_added gsur_removed shortage discontinuance recall patent_change data_protection_change label_update regulatory_change connector_failure standard_exceeded milestone_slip npv_delta }
enum M5ImpactLevel { critical high medium low none unassessed }
enum M5RegItemStatus { detected screened assessing assessed action_plan implemented closed not_applicable }
enum M5DocKind { act regulation_proposed regulation_final order guidance policy notice form fee service_standard list_update price_framework consultation other }
enum M5Jurisdiction { federal quebec pan_canadian }
enum M5RunStatus { running success partial failed skipped_unchanged manual }
enum M5ReportStatus { draft in_review approved distributed superseded }
enum M5QuestionStatus { draft sent answered closed }

// ---------- (1) Homologations ----------
model M5AuthorizationDetail {            // extension 1:1 de RegulatoryAuthorization (core)
  id                    String        @id @db.Uuid
  authorizationId       String        @unique @db.Uuid      // -> RegulatoryAuthorization.id
  subtype               M5AuthSubtype
  status                M5AuthStatus  @default(planned)
  scenario              M5Scenario    @default(D)
  authority             String                              // HC_PDD | HC_OCS | HC_ROEB | RAMQ | INESSS | pCPA (valeurs de Submission.authority)
  dossierNumber         String?                             // n° de contrôle, de dossier ou de licence
  installationLabel     String?                             // installation visée (licence RSD) : adresse à confirmer
  licensorPartnerId     String?       @db.Uuid              // -> Partner
  substanceIds          String[]      @db.Uuid              // licence RSD : substances listées (al. 12(1)c))
  serviceStandardCode   String?                             // -> M5ServiceStandard.code
  feeCode               String?                             // -> M5FeeSchedule.code
  feeExpectedCad        Decimal?      @db.Decimal(12,2)
  feeSmeApplied         Boolean       @default(false)
  feeCreditApplied      Boolean       @default(false)       // crédit ou remise de 25 % (norme non tenue)
  feeInvoicedCad        Decimal?      @db.Decimal(12,2)
  feePaidAt             DateTime?
  plannedSubmissionAt   DateTime?
  submittedAt           DateTime?
  acknowledgedAt        DateTime?                           // jour 0 de l'horloge de norme
  clockStoppedDays      Int           @default(0)
  decisionAt            DateTime?
  issuedAt              DateTime?
  expiresAt             DateTime?
  submissionId          String?       @db.Uuid              // -> Submission (M6)
  conditions            String?
  notes                 String?
  createdAt             DateTime      @default(now())
  updatedAt             DateTime      @updatedAt
  deletedAt             DateTime?
  deletedReason         String?
  presentations         M5AuthorizationPresentation[]
  clockEvents           M5ClockEvent[]
  @@index([subtype, status])
}

model M5AuthorizationPresentation {      // autorisation <-> teneurs (DIN)
  authorizationDetailId String @db.Uuid
  productPresentationId String @db.Uuid                     // -> ProductPresentation
  @@id([authorizationDetailId, productPresentationId])
}

model M5ClockEvent {                     // arrêt et reprise de l'horloge de la norme
  id                    String   @id @db.Uuid
  authorizationDetailId String   @db.Uuid
  kind                  String                              // stop | resume | info_request | response | anc | intent_to_refuse
  at                    DateTime
  documentId            String?  @db.Uuid
  note                  String?
}

model M5ServiceStandard {
  id                   String         @id @db.Uuid
  code                 String                               // ex. HC_ADMIN_45, OCS_NEW_LICENCE_270
  version              Int
  authority            String
  labelFr              String
  labelEn              String
  segments             Json                                 // [{name:"EP1",days:45},{name:"Examen 1",days:180}]
  totalDays            Int
  startEvent           String                               // acknowledged | complete_application | submitted
  clockStopAllowed     Boolean
  performanceTargetPct Int?
  lastPublishedPerf    String?                              // ex. "87 % (2020-2021)"
  effectiveFrom        DateTime
  effectiveTo          DateTime?
  sourceUrl            String
  verification         M5Verification
  searchRecordId       String?        @db.Uuid
  proposedById         String         @db.Uuid
  verifiedById         String?        @db.Uuid              // 2e personne (REQ-M5-028)
  verifiedAt           DateTime?
  @@unique([code, version])
}

model M5FeeSchedule {
  id                String         @id @db.Uuid
  code              String                                  // ex. HC_FEE_ADMIN_SUB
  version           Int
  labelFr           String
  labelEn           String
  amountCad         Decimal        @db.Decimal(12,2)
  unit              String                                  // per_submission | per_din_year | per_installation | per_building_year | per_certificate
  effectiveFrom     DateTime                                // 1er avril en général
  effectiveTo       DateTime?
  smeReductionPct   Int            @default(0)
  creditIfStdMissed Int            @default(0)              // 25
  billingTrigger    String?                                 // decision | acceptance | oct1 | submission
  payableDays       Int?
  sourceUrl         String
  verification      M5Verification
  searchRecordId    String?        @db.Uuid
  proposedById      String         @db.Uuid
  verifiedById      String?        @db.Uuid
  verifiedAt        DateTime?
  @@unique([code, version])
}

model M5Benchmark {                      // délais réels de Biomed (confidentiel)
  id                String   @id @db.Uuid
  subtype           M5AuthSubtype
  productLabel      String                                  // ex. Doxycycline
  year              Int
  daysToFirstQuestion Int?
  daysToDecision    Int?
  sourceRef         String                                  // NOTES-logique.md §3
  confidential      Boolean  @default(true)
}

model M5Baseline {
  id             String           @id @db.Uuid
  scenario       M5Scenario
  name           String                                     // ex. "B — timeline.json (27 nov. 2026)"
  version        Int
  status         M5BaselineStatus @default(draft)
  day0           DateTime                                   // 2026-12-01
  importedFrom   String?                                    // chemin + section
  importedSha256 String?
  frozenAt       DateTime?
  signatureDocVersionId String? @db.Uuid                    // DocumentVersion signée (approved)
  milestones     M5Milestone[]
  @@unique([scenario, version])
}

model M5Milestone {
  id                  String            @id @db.Uuid
  baselineId          String            @db.Uuid
  planCode            String                                // B06, D05, G1…
  kind                M5MilestoneKind   @default(milestone)
  name                String
  phase               String?
  wave                String?                               // TDAH | dependance_sterile | douleur_hopital | semaglutide
  productIds          String[]          @db.Uuid
  authorizationDetailId String?         @db.Uuid
  critical            Boolean           @default(false)
  baseStartMonth      Decimal?          @db.Decimal(5,2)
  baseEndMonth        Decimal           @db.Decimal(5,2)
  baseEndOptMonth     Decimal?          @db.Decimal(5,2)
  baseEndPessMonth    Decimal?          @db.Decimal(5,2)
  baseStartDate       DateTime?
  baseEndDate         DateTime
  forecastEndDate     DateTime?
  forecastNote        String?
  actualStartDate     DateTime?
  actualEndDate       DateTime?
  status              M5MilestoneStatus @default(not_started)
  officialDelayText   String?
  industryDelayText   String?
  ownerPersonId       String?           @db.Uuid
  sourceRef           String                                // timeline.json#B06, NOTES §3, R2 §4…
  deps                M5MilestoneDependency[] @relation("succ")
  @@unique([baselineId, planCode])
}

model M5MilestoneDependency {
  milestoneId  String  @db.Uuid
  dependsOnId  String  @db.Uuid
  lagDays      Int     @default(0)
  soft         Boolean @default(false)                      // dépendance de pratique, non réglementaire (ex. LEPP après RSD)
  milestone    M5Milestone @relation("succ", fields: [milestoneId], references: [id])
  @@id([milestoneId, dependsOnId])
}

model M5MilestoneSnapshot {              // photo mensuelle pour le rapport
  id             String   @id @db.Uuid
  milestoneId    String   @db.Uuid
  takenAt        DateTime
  forecastEndDate DateTime?
  actualEndDate  DateTime?
  varianceDays   Int
  status         M5MilestoneStatus
}

model M5RecurringObligation {            // obligations annuelles ou semestrielles
  id              String  @id @db.Uuid
  code            String  @unique                           // RAMQ_STATS_H1, DEL_ANNUAL_REVIEW…
  ruleCode        String                                    // règle d'échéance (§6)
  rrule           String                                    // RFC 5545, ex. FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=1
  authorizationDetailId String? @db.Uuid
  active          Boolean @default(true)
}

// ---------- Pipeline des concédants ----------
model M5LicensorDeal {
  id                  String        @id @db.Uuid
  partnerId           String?       @db.Uuid                // -> Partner (créé à l'entente de confidentialité)
  candidateName       String                                // nom tel qu'il figure dans la BDPP
  productId           String        @db.Uuid                // -> Product
  profile             M5DealProfile @default(unknown)
  stage               M5DealStage   @default(identified)
  priority            Int           @default(3)
  licensorDrugCodes   Int[]                                 // drug_code BDPP du concédant
  licensorDins        String[]
  manufacturesInCanada Boolean?
  mraCountry          Boolean?
  ndaSignedAt         DateTime?
  loiSignedAt         DateTime?
  offerSupplyPricePct Decimal?      @db.Decimal(5,2)        // confidentiel
  offerRoyaltyPct     Decimal?      @db.Decimal(5,2)
  offerUpfrontCad     Decimal?      @db.Decimal(14,2)
  offerMilestonesCad  Decimal?      @db.Decimal(14,2)
  offerTermYears      Int?
  offerExclusivityQc  Boolean?
  offerMinQty         String?
  offerErosionClause  String?
  agreementSignedAt   DateTime?
  agreementDocumentId String?       @db.Uuid
  loaReceivedAt       DateTime?
  loaDocumentId       String?       @db.Uuid
  nextStep            String?
  nextStepDueAt       DateTime?
  ownerUserId         String?       @db.Uuid
  abandonReason       String?
  bdppVerifiedSearchId String?      @db.Uuid                // SearchRecord de la vérification BDPP
  correctionNote      String?                               // ex. R1 B-4 : Sterinova = concentré oral vendu depuis 2019
  contacts            M5DealContact[]
  diligence           M5DiligenceItem[]
}

model M5DealContact {
  id         String @id @db.Uuid
  dealId     String @db.Uuid
  fullName   String                                         // PII (chiffré, masqué)
  email      String?                                        // PII
  phone      String?                                        // PII
  roleTitle  String?
}

model M5DiligenceItem {
  id         String   @id @db.Uuid
  dealId     String   @db.Uuid
  itemCode   String                                         // BDPP_STATUS, PATENT_DATA_PROT, FTO_OPINION, SITE_LOCATION, QA_AUDIT, QUALITY_AGREEMENT, PV_AGREEMENT, SUPPLY_AGREEMENT, PRICING, TERM_EXCLUSIVITY
  status     String                                         // todo | in_progress | ok | issue | n_a
  dueAt      DateTime?
  evidenceDocumentId String? @db.Uuid
  note       String?
}

// ---------- (2) Veille : sources, exécutions, observations ----------
model M5Source {
  id              String   @id @db.Uuid
  code            String   @unique                          // S01…S19 (§11)
  connectorKey    String                                    // dpd_api, dpd_extract…
  name            String
  baseUrl         String
  format          String
  publisherFrequency String
  pollCron        String
  licence         String                                    // OGL-Canada-2.0 | Canada.ca terms | à confirmer
  attribution     String?
  enabled         Boolean  @default(true)
  config          Json                                      // URL, mots-clés, sélecteurs
  lastSuccessAt   DateTime?
  lastFailureAt   DateTime?
  consecutiveFailures Int  @default(0)
  verification    M5Verification
}

model M5IngestionRun {
  id             String       @id @db.Uuid
  sourceId       String       @db.Uuid
  startedAt      DateTime
  finishedAt     DateTime?
  status         M5RunStatus
  trigger        String                                     // schedule | manual | upload | backfill
  cursor         Json?
  itemsFetched   Int          @default(0)
  itemsNew       Int          @default(0)
  itemsChanged   Int          @default(0)
  rawObjectKeys  String[]                                   // stockage objet (réponses brutes)
  rawSha256      String[]
  httpEtag       String?
  httpLastModified String?
  error          String?                                    // jamais de PII
  searchRecordId String       @db.Uuid                      // -> SearchRecord (un par exécution)
}

model M5ExternalDrugProduct {            // instantané BDPP (concurrents, concédants, Biomed)
  drugCode          Int      @id
  din               String?
  brandName         String
  companyCode       Int?
  companyName       String
  productCategorization String?
  className         String?                                 // Human | Veterinary…
  status            String                                  // Approved | Marketed | Cancelled Post Market…
  statusDate        DateTime?
  originalMarketDate DateTime?
  schedules         String[]                                // ex. "Narcotics (CDSA I)"
  ingredients       Json                                    // [{name, strength, unit}]
  forms             String[]
  routes            String[]
  atc               String?
  lastUpdateDate    DateTime?
  firstSeenAt       DateTime
  lastSeenAt        DateTime
  contentHash       String
  history           M5ExternalChange[]
}

model M5ExternalChange {
  id         String   @id @db.Uuid
  drugCode   Int
  field      String
  oldValue   String?
  newValue   String?
  detectedAt DateTime
  runId      String   @db.Uuid
  drug       M5ExternalDrugProduct @relation(fields: [drugCode], references: [drugCode])
}

model M5NocRecord {
  nocNumber         Int      @id
  nocDate           DateTime
  manufacturerName  String
  submissionType    String?
  submissionClass   String?
  isSupplement      Boolean?
  reasonSubmission  String?
  productType       String?
  crpProductName    String?
  crpCompanyName    String?
  dins              String[]
  ingredients       Json
  therapeuticClass  String?
  firstSeenAt       DateTime
  contentHash       String
}

model M5GenericUnderReview {
  id              String   @id @db.Uuid
  ingredients     String
  companyName     String?                                   // "Not available" avant le 1er avril 2024
  therapeuticArea String
  acceptedYearMonth String                                  // AAAA-MM
  rowHash         String   @unique
  firstListAsOf   DateTime                                  // ex. 2026-09-30
  lastListAsOf    DateTime
  removedFromListAsOf DateTime?                             // disparition : AC délivré, retrait ou refus
}

model M5ShortageReport {
  reportId     String   @id                                 // id du site Pénuries
  kind         String                                       // shortage | discontinuance
  din          String?
  brandName    String?
  companyName  String?
  ingredients  String?
  status       String
  reason       String?
  anticipatedStart DateTime?
  actualStart  DateTime?
  estimatedEnd DateTime?
  discontinuationDate DateTime?
  updatedAt    DateTime
  contentHash  String
}

model M5Recall {
  nid          String   @id
  title        String
  url          String
  organization String
  product      String?
  issue        String?
  category     String?
  recallClass  String?                                      // Type I | II | III
  lastUpdated  DateTime
  archived     Boolean
  lang         String                                       // fr | en
  contentHash  String
}

model M5PatentListing {                  // champs à confirmer avec dataTypes.txt
  id            String   @id @db.Uuid
  drugId        String                                      // Drugs.Drug_ID
  formId        String?                                     // Patent_Service.Form_ID
  patentNumber  String?
  din           String?
  ingredient    String?
  brandName     String?
  firstPerson   String?
  filingDate    DateTime?
  grantDate     DateTime?
  expiryDate    DateTime?
  raw           Json
  contentHash   String
  @@unique([drugId, formId, patentNumber])
}

model M5DataProtectionEntry {
  id                 String   @id @db.Uuid
  medicinalIngredient String
  submissionNumber   String
  innovativeDrug     String
  manufacturer       String
  nocDate            DateTime
  noFileDate         DateTime                               // 6 ans
  pediatricExtension Boolean
  protectionEndDate  DateTime
  section            String                                 // human_active | human_expired
  registerUpdatedAt  DateTime                               // ex. 2026-11-19
  @@unique([submissionNumber, innovativeDrug])
}

model M5WatchlistEntry {
  id          String   @id @db.Uuid
  kind        String                                        // ingredient | company | din | atc | keyword
  value       String                                        // ex. "methylphenidate", "TARO", "02513889"
  label       String
  productId   String?  @db.Uuid
  substanceId String?  @db.Uuid
  role        String                                        // our_molecule | licensor | competitor | biomed_din
  sourceCodes String[]
  active      Boolean  @default(true)
}

model M5Alert {
  id           String        @id @db.Uuid
  type         M5AlertType
  severity     M5Severity
  status       M5AlertStatus @default(new)
  dedupKey     String        @unique
  title        String
  summary      String
  entityType   String                                       // M5ExternalDrugProduct | M5Recall | M5RegulatoryItem…
  entityId     String
  watchlistEntryId String?   @db.Uuid
  productId    String?       @db.Uuid
  dealId       String?       @db.Uuid
  runId        String?       @db.Uuid
  triagedById  String?       @db.Uuid
  triagedAt    DateTime?
  decisionReason String?
  taskId       String?       @db.Uuid                       // -> Task
  createdAt    DateTime      @default(now())
}

// ---------- (3) Veille réglementaire ----------
model M5RegulatoryItem {
  id              String          @id @db.Uuid
  sourceId        String          @db.Uuid
  externalId      String                                    // guid RSS, URL canonique, n° DORS
  title           String
  url             String
  jurisdiction    M5Jurisdiction
  docKind         M5DocKind
  publishedAt     DateTime?
  effectiveDate   DateTime?
  commentDeadline DateTime?
  detectedAt      DateTime
  contentHash     String
  diffObjectKey   String?                                   // diff de page (stockage objet)
  matchedKeywords String[]
  scope           Int?
  nature          Int?
  urgency         Int?
  score           Int?
  impact          M5ImpactLevel   @default(unassessed)
  impactRationale String?
  affectedAreas   String[]                                  // rsd, del, pv, din, fees, labelling, quebec_pricing…
  affectedModules String[]                                  // M1…M7
  affectedAuthorizationIds String[] @db.Uuid
  status          M5RegItemStatus @default(detected)
  assessedById    String?         @db.Uuid
  assessedAt      DateTime?
  reviewDocVersionId String?      @db.Uuid                  // fiche d'évaluation signée (critical)
  @@unique([sourceId, externalId, contentHash])
}

model M5RegulatoryItemTask {
  regulatoryItemId String @db.Uuid
  taskId           String @db.Uuid
  @@id([regulatoryItemId, taskId])
}

model M5ReferenceFact {                  // « faits de référence » versionnés (revision.md E, R1)
  id            String         @id @db.Uuid
  code          String                                      // ex. E1-LICENCE-FRAIS, R1-B3-ADMIN-PME
  version       Int
  domain        String
  statementFr   String
  legalBasis    String?
  sourceUrl     String?
  verifiedAt    DateTime
  verification  M5Verification
  supersedesId  String?        @db.Uuid
  searchRecordId String?       @db.Uuid
  importedFrom  String?                                     // revision.md#E-1, R1_exactitude.md#B-3
  @@unique([code, version])
}

model M5AuthorityQuestion {
  id            String           @id @db.Uuid
  code          String           @unique                    // R1-D-1 … R1-D-13, M5-Q-…
  authority     String                                      // HC_ROEB (LEPP) | HC_PDD | HC_OCS | pCPA | RAMQ
  contact       String?                                     // adresse générique de l'autorité (pas de PII)
  question      String
  status        M5QuestionStatus @default(draft)
  sentAt        DateTime?
  answeredAt    DateTime?
  answerSummary String?
  answerDocumentId String?       @db.Uuid
  blockingMilestoneIds String[]  @db.Uuid
}

// ---------- (4) Registre des recherches ----------
model M5SearchRecordDetail {             // extension 1:1 de SearchRecord (core)
  id             String   @id @db.Uuid
  searchRecordId String   @unique @db.Uuid
  sourceDetail   String                                     // bdpp_api | bdpp_web | noc | gsur | patent | rdi | shortages | recalls | gazette | hc_web | justice | ramq | inesss | pcpa | legisquebec | web_search | third_party_db | internal_file
  queryText      String
  queryParams    Json?
  endpointUrl    String?
  performedBy    String                                     // user | connector:<key> | legacy_import
  performedAt    DateTime
  responseSha256 String?
  responseObjectKey String?
  resultSummary  String
  conclusion     String?
  legacy         Boolean  @default(false)
  importedFrom   String?                                    // fichier#section
  importedSha256 String?
  verification   M5Verification @default(to_confirm)
  items          M5SearchResultItem[]
}

model M5SearchResultItem {
  id            String @id @db.Uuid
  detailId      String @db.Uuid
  rank          Int
  externalRef   String                                      // drug_code, DIN, n° AC, URL
  title         String
  facts         Json                                        // {statut:"Approved", date:"2021-03-18", annexe:"CDSA I"}
  verdict       String?                                     // CONFIRMÉ | À CORRIGER | NON VÉRIFIABLE
  detail        M5SearchRecordDetail @relation(fields: [detailId], references: [id])
}

model M5LegacyImport {
  id           String   @id @db.Uuid
  filePath     String
  sha256       String
  mappingVersion String
  importBatchId String? @db.Uuid                            // ImportBatch (M0, P4)
  startedAt    DateTime
  finishedAt   DateTime?
  counts       Json                                         // {milestones:53, searchRecords:…}
  anomalies    Json
  @@unique([filePath, sha256, mappingVersion])
}

// ---------- (5) Indicateurs, VAN, rapport ----------
model M5NpvRun {
  id            String   @id @db.Uuid
  modelVersion  String                                      // "model_d.py@sha256:…" | "r2_variant@…"
  isReference   Boolean  @default(false)
  triggerMilestoneId String? @db.Uuid
  inputs        Json                                        // produits (rev, lancement), scénarios, glissements
  outputs       Json                                        // par scénario : rows, van, creux, recuperation, baiia2033…
  baseNpv       Decimal  @db.Decimal(8,2)
  deltaVsReference Decimal @db.Decimal(8,2)
  createdAt     DateTime @default(now())
  createdBy     String                                      // user | system
}

model M5KpiSnapshot {
  id        String   @id @db.Uuid
  takenAt   DateTime
  kpiCode   String
  value     Decimal  @db.Decimal(14,4)
  unit      String
  details   Json?
  @@unique([takenAt, kpiCode])
}

model M5MonthlyReport {
  id            String         @id @db.Uuid
  period        String         @unique                      // AAAA-MM
  status        M5ReportStatus @default(draft)
  documentId    String         @db.Uuid                     // -> Document (M0)
  npvRunId      String         @db.Uuid
  snapshotAt    DateTime
}
```

### 5.2 Règles de données
- Suppression logique seulement (`deletedAt` + motif + audit) pour `M5AuthorizationDetail`, `M5Milestone`, `M5LicensorDeal`, `M5RegulatoryItem`, `M5ReferenceFact`. Les tables d'observation externes (`M5External*`, `M5Recall`, etc.) sont en ajout et mise à jour seulement, avec historique des changements.
- PII : `M5DealContact.fullName`, `email`, `phone`. Les données Canada Vigilance (âge, sexe) restent dans le stockage objet brut et dans les tables de M2. Elles ne sont jamais copiées dans les tables M5 ni dans les journaux.
- Confidentialité commerciale : `offer*`, `M5Benchmark` et la VAN sont réservés à la permission `m5.deal.financials` (ou `regulatory_affairs`) et marqués `confidentiality = commercial` dans les documents.
- **Demandes de contrat** à M0 : **CR-M5-01** acceptée, ajouter à `RegulatoryAuthorization.type` les valeurs `del_amendment`, `pcpa_tpf`, `inesss_evaluation`, `market_notification`, `right_to_sell`, `small_business_status` (en attendant, `subtype` porte le détail et `type` reçoit la valeur la plus proche) ; **CR-M5-02** acceptée (énumération `SearchRecordSource`, M0 §5.2), ajouter à `SearchRecord.source` les valeurs `noc`, `gsur`, `patent_register`, `data_protection`, `shortages`, `gazette`, `regulatory_web`, `ramq`, `inesss`, `pcpa`, `internal_document` (en attendant : `bdpp`, `recalls`, `cv_database` ou `web`, avec `M5SearchRecordDetail.sourceDetail`) ; **CR-M5-03**, rôle `executive_reader` (§4) ; **CR-M5-04**, règles d'échéance M5 dans `packages/contracts/deadlines/m5.ts` (§6) et événements M5 (§8).

### 5.3 Gabarits d'autorisations (création automatique)

| Portée | Scénario D (licence croisée, par défaut) | Scénario B (dernier recours, ex. oxycodone) |
|---|---|---|
| Par teneur (DIN) | `admin_submission_loa` (ou `din_application_div1`, voir [R1] D-5) ; `market_notification` ; `right_to_sell` ; `ramq_listing` (au plus 2 formats par médicament) | `ands` ; mêmes autres |
| Par produit | `pcpa_tpf` ; `inesss_evaluation` ; `sterile_activity_notice` (produits stériles) ; avis de l'art. 26 du RSD | idem |
| Par installation | `rsd_dealer_licence` (toutes les substances listées dès le dépôt) | idem |
| Biomed | `del_amendment` (LEPP 101061-B : catégorie 5, section 4.0, section 5.0) ; `del_foreign_building` (par bâtiment étranger du concédant ; sans objet s'il fabrique au Canada) ; `del_annual_review` ; `ramq_manufacturer_recognition` (probablement acquise : **à confirmer**) ; `small_business_status` | idem |
| Par envoi | `import_permit` (créé à chaque commande ; sans objet si le concédant vend au Canada, [R1] B-1) | idem |

### 5.4 Données initiales et mappage d'import (documentation antérieure)

L'import passe par le service d'import de M0 (`ImportBatch`, P4 de M0) pour les documents, et par des lecteurs propres à M5 pour les données structurées. Chaque fichier est haché (SHA-256) et enregistré dans `M5LegacyImport`. Les fichiers sources ne sont jamais modifiés. Toute donnée importée porte `importedFrom = <fichier>#<section>`.

| Fichier source | Lot | Entités créées | Règle de mappage |
|---|---|---|---|
| `/home/claude/timeline.json` | M5-29a | 3 `M5Baseline` (A, B, C ; `status = draft`) ; 53 `M5Milestone` (B01-B21, A01-A22, C01-C10) ; `M5MilestoneDependency` (`depend_de`) ; `critical` (`chemin_critique`) ; `officialDelayText` (`delai_officiel`) ; `industryDelayText` (`delai_industrie`) ; 39 sources (E, A2, T1-T37) en `SearchRecord` hérités (`source = web`, `run_at = 2026-11-27`) | Mois en dates (§3.1, P2) ; `fin_optimiste_mois` et `fin_pessimiste_mois` deviennent `baseEndOptMonth` et `baseEndPessMonth` ; `en_parallele` reste informatif (pas de dépendance) |
| `seed/m5/scenario_d_baseline.json` (**créé** par le lot M5-29a à partir des sources ci-dessous) | M5-29a | `M5Baseline` D + jalons du tableau 5.5 | Valeurs du tableau 5.5, à valider par le pilote avant le gel |
| `/home/claude/revision.md` section E-1 | M5-29b | `M5FeeSchedule` (version 1, `effectiveFrom = 2026-04-01`) ; `M5ServiceStandard` ; `M5ReferenceFact` (une ligne par domaine du tableau E-1) | Montants et normes du §5.6 ; `verification = confirmed` |
| `/home/claude/revision.md` section E-2 | M5-29b | `Document` (matrice « Qui fait quoi ») lié au module ; rôle par défaut des tâches générées | — |
| `/home/claude/revision.md` sections A (A-1 à A-32) et annexe des URL | M5-29b | `M5ReferenceFact` (« valeur retenue ») ; `SearchRecord` hérités (une par URL de l'annexe, `run_at = 2026-11-27`) | `verification` : « CONFIRMÉ » donne `confirmed` ; « NON VÉRIFIABLE » donne `unverifiable` ; « À CONFIRMER » donne `to_confirm` |
| `/home/claude/review2/R1_exactitude.md` B-1 à B-5 | M5-29b | `SearchRecord` + `M5SearchRecordDetail` (`sourceDetail = bdpp_api`, `run_at = 2026-11-28`) ; `M5SearchResultItem` (une ligne par code BDPP cité : 107213, 107302, 107355, 107018, 107037, 106679, 107057, 107181, 100308, 94435, 92473, 93077, 92362, 96120, 86409, 90016, 107230, 98589, 102510, 1398, 13410, 1275, 97248, 98577, 98568, 102627, 106192, 102234, 102400, 103569, 103495, 102767, 75209, 76279, 100651, 89278, 94514) avec `verdict` ; `M5ExternalDrugProduct` initial (statut et date seulement), revérifié à la 1re exécution de S01 | Tout écart entre l'import et la 1re exécution de S01 crée une alerte `din_status_change` |
| `/home/claude/review2/R1_exactitude.md` C et D | M5-29b | `M5AuthorityQuestion` R1-D-1 à R1-D-13 (`draft`) ; `M5ReferenceFact` (10 corrections prioritaires) | Les questions qui bloquent un jalon y sont liées (D-1, D-2 : LEPP D10 ; D-3 : DIN D08 ; D-9 : licence RSD D05) |
| `/home/claude/review2/R2_finances_calendrier.md` | M5-29a / M5-30 | Prévisions initiales du plan D (« réaliste » et « pessimiste », §4) ; portes de décision G0-G3 (`kind = gate`, §5.3 de R2) ; seuils d'alerte (part ≥ 3 %, coût effectif du concédant ≤ 45 %) ; valeurs de contrôle de la variante R2 (cas central 6,9 ; creux −13,1) | `forecastNote = "R2 §4"` |
| `/home/claude/trousse_src/Trousse-Nabil-Biomed/README.md` | M5-29c | 10 `Product`, 29 `ProductPresentation` (§5.7), `Substance` (annexe RSD et symbole) ; `M5LicensorDeal` (`identified`) par concédant nommé ; `M5WatchlistEntry` (molécules, concédants, concurrents) | Concédants corrigés par [R1] B-4 (ex. méthylphénidate ER : seul Sun/Taro ; Sterinova méthadone : concentré oral vendu depuis 2019 ; capsules de lisdexamfétamine Taro approuvées et jamais vendues) |
| `/home/claude/trousse_src/Trousse-Nabil-Biomed/NOTES-logique.md` | M5-29c | `M5Benchmark` (§3 : Doxycycline 126 j, Citalopram 147 j, Quétiapine 174 j jusqu'à la 1re question, en 2025 ; Metformine DIN en 264 j ; Rivaroxaban 34 j en 2024) ; `M5ReferenceFact` (LEPP 101061-B, statut de petite entreprise depuis 2021, Rusan) ; `M5LicensorDeal.profile` (§6) | Données confidentielles de Biomed (`confidential = true`) |
| `/home/claude/roi2/model_d.json` et `model_d.py` | M5-30 | `M5NpvRun` de référence (`isReference = true`, `modelVersion = model_d.py@sha256`) ; données de contrôle des tests (§3.6) | Le fichier JSON est la donnée de contrôle ; le moteur TS doit le reproduire |
| `/home/claude/trousse_src/Trousse-Nabil-Biomed/01-…05-*` (PDF, PNG, PPTX) et `/home/claude/agent2_etapes.md` | M5-29d | `Document` hérités (`origin = imported`, via `ImportBatch` de M0), rattachés aux `Product` | Aucune donnée structurée extraite ; « maquette » dans les métadonnées |

### 5.5 Plan de référence du scénario D (graine `scenario_d_baseline.json`)

Jour 0 = 1er décembre 2026 ; mois au sens de `timeline.json`. « Réf. » = valeurs de la trousse et du deck D (NOTES §3, SPEC_refonte §3) ; « Prévision initiale » = cas central de R2 §4. **[estimation]** : à valider par le pilote avant le gel.

| Code | Jalon | Dépend de | Début | Fin réf. | Opt. | Pess. | Prévision initiale | Source |
|---|---|---|---|---|---|---|---|---|
| D01 | Lancement ; portée de la LEPP 101061-B vérifiée par écrit (R1 D-1, D-2) | — | 0 | 1 | 0,25 | 2 | 1 | R2 §4 (1) |
| D02 | RP, RQ et RQS désignés ; vérifications des casiers lancées | D01 | 0 | 2 | 2 | 4 | 2 | R2 §4 (2) ; timeline B04 |
| D03 | 1re entente de licence TDAH signée et LoA reçue | D01 | 0 | 3 | 3 | 9 | 6 | NOTES §3 ; R2 §4 (M5-M7) |
| D04 | Installation (Biomed ou 3PL) et plan de sécurité | D01 | 1 | 4 | 3 | 6 | 4 | timeline B05 |
| D05 | Dépôt de la licence RSD (dossier complet, toutes les substances) | D02, D04 | 4 | 5 | 5 | 7 | 6 | NOTES §3 ; R1 B-1 ; R2 |
| D06 | Délivrance de la licence RSD | D05 | 5 | 16 | 16 | 22 | 18 | Norme de 270 j ; R2 (M16-M20) |
| D07 | Dépôt des présentations administratives de la vague 1 | D03 | 3 | 4 | 4 | 9 | 7 | NOTES §3 ; R2 (M6-M8) |
| D08 | DIN de la vague 1 attribués | D07 | 4 | 12 | 12 | 18 | 15,5 | NOTES §3 ; R2 (M14-M17) ; `M5Benchmark` |
| D09 | Dépôt de la modification de la LEPP (avec les bâtiments étrangers) | D03, D05 (souple) | 6 | 6 | 6 | 8 | 6 | SPEC_refonte §3 ; R1 B-1 |
| D10 | Modification de la LEPP accordée | D09 ; D06 (souple, pratique et non règle, R1 C-3) | 6 | 17 | 17 | 28 | 22 | R2 (M17-M20 ou M22-M26) |
| D11 | Reconnaissance du fabricant (RAMQ) confirmée | — | 0 | 3 | 1 | 12 | 3 | NOTES §3 (« probablement acquise ») |
| D12 | Soumission à l'APP (TPF), vague 1 | D08 | 12 | 12,5 | 12,5 | 18,5 | 15,5 | Infolettre 242 |
| D13 | INESSS puis inscription à la Liste, vague 1 | D08, D11, D12 | 12,5 | 15 | 15 | 21 | 18,5 | SPEC_refonte §3 ; R2 (M17-M20) |
| D14 | Permis d'importation, 1er lot et libération | D06, D10, D08 | 16 | 17 | 17 | 30 | 21 | R2 (+1 à 3 mois) |
| D15 | 1re expédition contrôlée, vague 1 (TDAH) | D13, D14 | 17 | 18 | 17 | 30 | 22 | NOTES §3 (M17-M19) ; R2 (M20-M24 ; M26-M30) |
| D16 | 1re expédition, vague 2 (buprénorphine/naloxone, méthadone, testostérone) | D15 | 18 | 21 | 21 | 33 | 25 | SPEC_refonte §2 |
| D17 | 1re expédition, vague 3 (tapentadol, hydromorphone inj.) | D16 | 21 | 24 | 24 | 36 | 28 | SPEC_refonte §2 |
| S01 | Sémaglutide : entente et LoA | D01 | 0 | 3 | 3 | 7 | 5 | NOTES §3 ; R2 |
| S02 | Sémaglutide : DIN attribué | S01 | 3 | 12 | 10 | 18 | 14 | NOTES §3 |
| S03 | Sémaglutide : avis d'activité stérile (60 j) et bâtiment étranger à la LEPP | S01 | 3 | 12 | 10 | 18 | 14 | README ; R2 |
| S04 | Sémaglutide : 1re expédition | S02, S03 | 13 | 15 | 13 | 22 | 17,5 | NOTES §3 (M13-M16) ; R2 (M15-M20) |
| G0-G3 | Portes de décision (G0 aujourd'hui ; G1 M3-M5 ; G2 délivrance RSD ; G3 M24+) | — | — | 0 / 5 / 16 / 24 | — | — | 0 / 5 / 18 / 24 | R2 §5.3 |

Chaînage vague → VAN : D15 donne les lancements TDAH (18) ; D16, ceux de la dépendance et de la testostérone (21) ; D17, ceux du tapentadol et de l'hydromorphone (24) ; S04, celui du sémaglutide (15).

### 5.6 Référentiel initial des normes et des frais (version 1)

| Code | Libellé | 2026-04-01 | 2027-04-01 | Unité / norme | Réduction PME | Source |
|---|---|---|---|---|---|---|
| HC_FEE_ADMIN_SUB | Présentation administrative | 1 020 $ | 1 049 $ | par présentation | −50 % ; crédit de 25 % | [FX] ; [R1] B-2 |
| HC_FEE_DIN_LABEL_STD | Demande de DIN, norme d'étiquetage | 1 945 $ | 2 000 $ | par demande | à confirmer | [FX] |
| HC_FEE_LABEL_ONLY | Étiquetage seulement | 6 436 $ | 6 617 $ | par présentation | −50 % | [FX] |
| HC_FEE_ANDS_COMP | PADN, études comparatives | 71 953 $ | 73 968 $ | par présentation | −50 % | [FX] |
| HC_FEE_ANDS_CMC | PADN, chimie et fabrication seulement | 44 269 $ | 45 509 $ | par présentation | −50 % | [FX] |
| HC_FEE_RTS_RX | Droit de vendre (ordonnance) | 5 626 $ | 5 784 $ | par DIN et par an, facture le 1er oct. | −25 % | [R1] B-3 |
| HC_FEE_DEL_IMPORT | LEPP, importation | 38 916 $ | 40 006 $ | par bâtiment canadien | −25 % | [FL] |
| HC_FEE_DEL_DISTRIB | LEPP, distribution | 19 864 $ | 20 421 $ | idem | −25 % | [FL] |
| HC_FEE_DEL_WHOLESALE | LEPP, vente en gros | 11 592 $ | 11 917 $ | idem | −25 % | [FL] |
| HC_FEE_DEL_STERILE | LEPP, fabrication stérile | 50 401 $ | 51 813 $ | idem | −25 % | [FL] |
| HC_FEE_DEL_NONSTERILE | LEPP, fabrication non stérile | 37 365 $ | 38 412 $ | idem | −25 % | [FL] |
| HC_FEE_DEL_PACKLABEL | LEPP, emballage-étiquetage | 7 286 $ | 7 491 $ | idem | −25 % | [FL] |
| HC_FEE_DEL_TESTING | LEPP, analyse | 6 014 $ | 6 183 $ | idem | −25 % | [FL] |
| HC_FEE_DEL_FOREIGN | LEPP, bâtiment étranger | 1 107 $ | 1 138 $ | par bâtiment et par an | −25 % | [FL] ; [R1] B-3 |
| HC_FEE_CPP | Certificat de produit pharmaceutique | 105 $ | 108 $ | par certificat | — | [FL] |
| OCS_FEE_LICENCE | Licence de distributeur autorisé | 6 078 $ | 6 200 $ | par installation | remise de 25 % si norme non tenue ; remise > 1 % des recettes | [FL] ; [RévE] |
| OCS_FEE_PERMIT | Permis, modification | 0 $ | 0 $ | — | — | [RévE] |
| INESSS_FEE_MULTISOURCE | INESSS, générique (indications déjà inscrites) | 0 $ | — | — | — | [RévE] A-18 |
| INESSS_FEE_NEW_STRENGTH | INESSS, nouvelle teneur ou forme ; exemption du prix le plus bas | 10 542 $ | indexé au 1er janvier (à confirmer) | par demande | — | [RévE] A-18 |
| PCPA_TPF / RAMQ_RECOG | APP (TPF), reconnaissance RAMQ | aucun frais repéré | — | — | — | à confirmer |

| Code de norme | Contenu | Jour 0 | Source |
|---|---|---|---|
| HC_ADMIN_45 | Administratif : 45 j (examen préliminaire administratif) | accusé de réception | [NR] |
| HC_DIN_ADMIN_45 | DDIN administratif : 45 j | idem | [NR] |
| HC_DIN_LABEL_ONLY | DDIN étiquetage seulement : 45 + 120 ; après ANC : 45 + 75 | idem | [NR] |
| HC_DIN_LABEL_STD | DDIN norme d'étiquetage : 60 + 60 | idem | [NR] |
| HC_ANDS | PADN : 45 + 180 ; après ANC : 45 + 150 | idem | [NR] ; [RévE] |
| OCS_NEW_LICENCE_270 | 7 + 249 + 7 + 7 ; cible 90 % ; 87 % en 2020-2021 ; construction non comptée | dossier complet | [NSL] |
| OCS_RENEWAL_90 / OCS_AMENDMENT_45 / OCS_PERSONNEL_45 / OCS_PERMIT_45 | 90 / 45 / 45 / 45 (5 + 30 + 5 + 5) | dossier complet | [RévE] |
| DEL_250 | 250 j d'examen ; accusé de réception 20 j ; contact pour l'inspection 90 j ; rapport 180 j ; horloge arrêtée pendant les lacunes | réception | [GUI-0127] ; [RévE] A-19 |
| HC_CTA_BE | Demande d'essai clinique de bioéquivalence (scénario B) : objectif 7 j, défaut 30 j | réception | [RévE] |
| APP_NONE / INESSS_NONE / RAMQ_NONE | Aucune norme publiée : prévision par estimation seulement | — | timeline B16-B18 |

### 5.7 Teneurs importées (maquette, DIN à attribuer)

Sémaglutide stylo 0,25/0,5 mg, 1 mg, 2 mg par dose (3) ; méthylphénidate ER 18, 27, 36, 54 mg (4) ; lisdexamfétamine 30, 50, 70 mg (3) ; amphétamine XR 10, 20, 30 mg (3) ; buprénorphine/naloxone 2/0,5 et 8/2 mg (2) ; méthadone 1, 5, 10, 25 mg (4) + concentré oral 10 mg/mL (1, `status = proposed`) ; testostérone cypionate 100 mg/mL, fiole de 10 mL (1) ; tapentadol 50, 75, 100 mg (3) ; oxycodone 5, 10, 20 mg (3, scénario B, hors base) ; hydromorphone inj. 2 et 10 mg/mL (2). Total : 29 teneurs, dont 22 contrôlées en base (R2 §1, droit de vendre ≈ 93 k$ par an). Classement : lisdexamfétamine en annexe 2, partie 1 (dérivé de l'amphétamine), selon [R1] B-1 ; confirmation écrite demandée (question R1-D-8).

---

## 6. Règles d'échéance

Contrat : `packages/contracts/src/deadlines/m5.ts` (CR-M5-04 acceptée ; codes inscrits au registre 04 §2). Les échéances « jour 0 − N » utilisent la forme `offset_before` de M0. Moteur M0 : jours civils ; le jour 0 ne compte pas ; rappels par défaut J-5, J-2, J0 ; aucun report pour les jours fériés, sauf si la règle l'indique.
**Deux familles de règles.** (A) Les **obligations de Biomed** suivent l'escalade de M0 (`regulatory_affairs`, puis `qa`, plus `qp_rsd` pour le RSD). (B) Les **horloges de norme de Santé Canada** ne sont pas des obligations de Biomed : elles ne s'escaladent pas, mais leur dépassement émet `standard_exceeded`, applique le crédit de 25 % au frais attendu et met à jour la prévision du jalon.

| RULE_CODE | Famille | Jour 0 | Délai (jours civils) | Rappels / escalade | Preuve de respect | Base |
|---|---|---|---|---|---|---|
| M5_MARKET_NOTIFICATION_30D | A | Date de la 1re vente du DIN | 30 | J-10, J-5, J-2, J0 ; `qa` | `Submission` (M6) accusée | REQ-M5-007 |
| M5_LABEL_SYNC_LICENSOR_30D | A | Date de connaissance de la mise à jour des étiquettes du titulaire (alerte `label_update` triée) | 30 | défaut | Version d'étiquette approuvée et soumise | REQ-M5-002 |
| M5_RSD_RENEWAL_PREP | A | `expiresAt` de la licence RSD | échéance = jour 0 − 120 (tâche ouverte à −180) | J-30, J-10, J0 ; `qp_rsd`, direction | Demande de renouvellement déposée | REQ-M5-013 |
| M5_RSD_IMPORT_PERMIT_EXPIRY | A | `expiresAt` du permis (≤ 180 j) | échéance = jour 0 | J-30, J-10 | Envoi dédouané ou permis remplacé | REQ-M5-015 |
| M5_RSD_IMPORT_DECLARATION_15D | A | Date du dédouanement (ou date d'expiration sans importation, si l'indicateur `M5_ZERO_QTY_DECLARATION` est actif, défaut actif) | 15 | défaut ; `qp_rsd` | Déclaration transmise (M6). M5 est propriétaire unique de cette règle ; M4 ne la duplique pas (décision d'intégration, 04 §1) | REQ-M5-015 |
| M5_RSD_CESSATION_NOTICE_30D | A | Date de cessation prévue | échéance = jour 0 − 30 | J-15, J-5 ; RP | Avis signé par le RP transmis | REQ-M5-014 |
| M5_RSD_NEW_PRODUCT_NOTICE | A | Date prévue du 1er produit fini ou de la modification d'étiquette | échéance = jour 0 − 30 (valeur prudente ; **à confirmer**) | défaut | Avis transmis | REQ-M5-014 |
| M5_STERILE_ACTIVITY_NOTICE_60D | A | Date prévue de la 1re activité visant un produit stérile | échéance = jour 0 − 60 | J-15, J-5 | Avis transmis | REQ-M5-018 (à confirmer) |
| M5_OCS_INTENT_TO_REFUSE_10D | A | Réception d'un avis d'intention de refuser | 10 | J-5, J-2, J0 ; RP, `qa` | Réponse transmise | REQ-M5-011 |
| M5_DEL_DEFICIENCY_RESPONSE | A | Réception d'un avis de lacunes (LEPP) | 30 (prudent : jours civils au lieu de 30 jours ouvrables ; flag `M5_DEL_BUSINESS_DAYS = false`) | défaut | Réponse transmise | REQ-M5-016 |
| M5_DEL_ANNUAL_REVIEW | A | 1er avril de chaque année | échéance = jour 0 − 1 (31 mars) ; tâche ouverte le 1er février | J-30, J-10 | Examen annuel transmis | REQ-M5-016 |
| M5_ANNUAL_DRUG_NOTIFICATION | A | 1er octobre | échéance = 15 août (prudent ; **à confirmer**) | J-30, J-10 | Avis annuel transmis | REQ-M5-008 |
| M5_RIGHT_TO_SELL_PAYMENT_30D | A | Date de la facture (≈ 1er octobre) | 30 | J-10, J-2 | Paiement enregistré | REQ-M5-006 |
| M5_SME_STATUS_RENEWAL | A | Date d'expiration du statut (inscription + 1 an) | échéance = jour 0 − 30 ; et contrôle bloquant au dépôt | J-60, J-30 | Nouveau statut confirmé | REQ-M5-005 |
| M5_RAMQ_STATS_H1 / _H2 | A | 1er septembre / 1er mars | échéance = jour 0 | J-30, J-10 | Statistiques transmises | REQ-M5-019 |
| M5_RAMQ_GENERIC_ANNUAL_REPORT | A | 1er mars | échéance = jour 0 | J-30, J-10 | Rapport transmis | REQ-M5-019 |
| M5_REGCHANGE_COMMENT | A | Date limite de commentaires (Partie I ou consultation) | échéance = jour 0 − 7 (décision interne) | J-5, J0 | Commentaires transmis, ou décision « pas de commentaire » | REQ-M5-026 |
| M5_REGCHANGE_ASSESS | A (interne) | Détection (`screened`) | `critical` 2 ; `high` 5 ; `medium` 15 | J0 ; `qa` | Évaluation signée | §3.5 |
| M5_ALERT_TRIAGE | A (interne) | Création de l'alerte | `critical` 1 ; `high` 5 ; autres 10 | J0 | Alerte triée | §3.4 |
| M5_FACT_REVALIDATION_90D | A (interne) | `verifiedAt` du fait de référence utilisé dans un dépôt | 90 | à l'ouverture d'un dépôt | Nouveau `SearchRecord` | REQ-M5-027 |
| M5_MONTHLY_REPORT | A (interne) | 1er du mois | 7 | J-2, J0 | Rapport `approved` | P8 |
| M5_HC_CLOCK_<code de norme> | B | `acknowledgedAt` (ou dossier complet) + jours d'arrêt | `M5ServiceStandard.totalDays` | Informatif : alerte `standard_exceeded` à J+1 ; rappel J-10 au responsable | `decisionAt` ou `issuedAt` | REQ-M5-003, -010, -011, -016 |

---

## 7. API

Préfixe : `/api/v1/m5`. Schémas Zod dans `packages/contracts/src/m5` (proposés par M5, publiés par M0). Toutes les écritures appellent `audit.record`. Pagination par curseur. Rôles abrégés : RA = `regulatory_affairs`, QP = `qp_rsd`, QA = `qa`, PVH = `pv_head`, ADM = `admin_system`, AUD = `read_only_auditor`, TOUS = tout rôle authentifié.

| Méthode | Chemin | Rôle | Entrée | Sortie | Événements émis |
|---|---|---|---|---|---|
| GET | `/dashboard` | TOUS | `scenario`, `wave` | Matrice produits × autorisations, prochains jalons, indicateurs clés | — |
| GET | `/products/:id/registration` | TOUS | — | Teneurs, DIN, autorisations, jalons, concédant | — |
| GET | `/authorizations` | TOUS | filtres `subtype`, `status`, `productId`, `overdueStandard` | Liste | — |
| POST | `/authorizations` | RA | `subtype`, `presentationIds[]`, `scenario`, `plannedSubmissionAt`… | Autorisation (core + détail), frais et norme calculés | `homologation.authorization.created` |
| PATCH | `/authorizations/:id` | RA (QP pour un permis) | Champs modifiables + `reason` | Autorisation | `homologation.authorization.updated` |
| POST | `/authorizations/:id/transitions` | RA, QP (permis) | `event` (§3.2), dates, `documentId`, `reason` | Nouvel état ; échéances créées | `homologation.authorization.status_changed` (+ `issued`, `refused`) |
| POST | `/authorizations/:id/clock-events` | RA | `kind`, `at`, `documentId` | Horloge recalculée | `homologation.standard_clock.changed` |
| POST | `/authorizations/from-template` | RA | `productId`, `scenario` | Autorisations créées (§5.3) | `homologation.authorization.created` (×n) |
| GET | `/baselines` ; `/baselines/:id/milestones` | TOUS | `scenario` | Jalons avec référence, prévision, réel, écart | — |
| POST | `/baselines/:id/freeze` | RA | `{esign: EsignProof}` | Référence `frozen` | `homologation.baseline.frozen` |
| POST | `/baselines/:id/rebaseline` | RA | `reason` | Nouvelle version `draft` | `homologation.baseline.created` |
| PATCH | `/milestones/:id` | RA | `forecastEndDate`, `actualStart/EndDate`, `status`, `reason` | Jalon + successeurs recalculés | `homologation.milestone.slipped` / `homologation.milestone.completed` |
| GET | `/milestones/critical-path` | TOUS | `scenario`, `wave` | Chemin critique et marge | — |
| GET/POST/PATCH | `/licensor-deals[/:id]` | RA (financier) ; lecture PVH, QP, QA, AUD | Fiche, `stage`, offre, contacts (PII) | Fiche (champs financiers filtrés selon la permission) | `homologation.licensor_deal.stage_changed` |
| POST | `/licensor-deals/:id/diligence/:itemCode` | RA | `status`, `evidenceDocumentId` | Élément | — |
| GET | `/licensor-deals/compare` | RA | `productId` | Offres comparées, coût effectif, alertes de seuil | — |
| GET/POST | `/reference/fees`, `/reference/standards` | lecture TOUS ; écriture RA | Nouvelle version proposée | Version `proposed` | `homologation.reference.proposed` |
| POST | `/reference/{fees|standards}/:id/verify` | QA, QP, RA ≠ auteur | `decision` | Version active | `homologation.reference.activated` |
| GET | `/watch/products` | TOUS | `ingredient`, `company`, `status` | Observations BDPP, AC, GSUR, pénuries, rappels par molécule | — |
| GET/POST/PATCH | `/watchlist[/:id]` | RA, QP, PVH | Entrée | Entrée | — |
| GET | `/alerts` | TOUS | `status`, `severity`, `type` | Liste | — |
| POST | `/alerts/:id/triage` | RA, QP, PVH, PVS (rappels), QA | `decision`, `reason`, `createTask?` | Alerte (+ tâche) | `regwatch.alert.triaged` |
| GET | `/regulatory-items` | TOUS | `impact`, `status`, `jurisdiction`, `source` | Liste triée par score | — |
| POST | `/regulatory-items/:id/screen` ; `/assess` ; `/plan` ; `/close` | RA, QP, PVH, QA | Score corrigé, domaines, modules, tâches | Élément | `regwatch.regchange.screened` / `assessed` / `closed` |
| GET | `/sources` ; `/sources/:code/runs` | TOUS (lecture) | — | Santé des connecteurs, exécutions | — |
| POST | `/sources/:code/run` | ADM, RA | `trigger = manual` | `runId` | `regwatch.ingestion.started` |
| POST | `/sources/:code/upload` | RA | Fichier (mode dégradé), métadonnées | `runId` (`status = manual`) | `regwatch.ingestion.completed` |
| PATCH | `/sources/:code` | ADM | `enabled`, `pollCron`, `config` | Source (changement de configuration via M0, REQ-M0-005) | — |
| GET | `/searches` ; `/searches/:id` | TOUS | `sourceDetail`, période, texte | Registre et détail, avec preuves | — |
| POST | `/searches` | RA, QP, QA, PVH, PVS, MED | `sourceDetail`, `queryText`, `endpointUrl`, `resultSummary`, `items[]`, pièces jointes | `SearchRecord` + détail | `regwatch.search.recorded` |
| POST | `/searches/:id/link` | idem | `entityType`, `entityId` | Lien | — |
| GET/POST/PATCH | `/authority-questions[/:id]` | RA | Question, état, réponse | Question | `homologation.authority_question.answered` |
| POST | `/imports/legacy` | RA, QA | `files[]` (chemins de la liste du §5.4), `mappingVersion`, `dryRun` | Rapport d'import (comptes, anomalies) | `regwatch.legacy_import.completed` |
| POST | `/npv/recalculate` | RA (et système) | `reason`, `overrides?` | `M5NpvRun` | `homologation.npv.recalculated` |
| GET | `/npv/runs` ; `/npv/runs/:id` | RA, QP, QA, AUD | — | Exécutions et écarts | — |
| GET | `/kpis` | TOUS (financiers : RA) | `from`, `to` | Séries | — |
| POST | `/reports/monthly` | RA | `period` | Rapport `draft` (Document M0) | `homologation.report.drafted` |
| POST | `/reports/monthly/:id/{submit|sign|distribute}` | RA ; QA ; QP | Signature M0 | État | `homologation.report.approved` / `distributed` |
| GET | `/exports/registration.csv` ; `/exports/watch.csv` | RA, QA, AUD | filtres | CSV UTF-8 avec la mention LGO | — (audit `export`) |

---

## 8. Événements

Schémas dans `packages/contracts/events/m5` (CR-M5-04). Charge utile minimale : `{ id, occurredAt, actorId, ... }`. Aucune PII.

**Publiés**

| Nom | Charge utile | Consommateurs |
|---|---|---|
| `homologation.authorization.created` / `updated` | `authorizationId, subtype, productIds[], presentationIds[], scenario` | M0 (recherche), M6 |
| `homologation.authorization.status_changed` | `authorizationId, from, to, at, dossierNumber?` | M6, M4 (licence RSD active, permis), M7 |
| `homologation.authorization.issued` | `authorizationId, subtype, number (DIN ou licence), issuedAt, expiresAt?` | M0 (mise à jour `ProductPresentation.din` par M0 via contrat), M1 (DIN pour les ICSR), M4, M6 |
| `homologation.labelling.updated` | `productId, presentationIds[], documentVersionId, effectiveFrom, trigger (licensor_update\|safety_action)` : monographie ou étiquette Biomed approuvée (preuve de `M5_LABEL_SYNC_LICENSOR_30D`) | M1 (RSI), M2 (action « mise à jour de l'étiquette ») |
| `homologation.standard_clock.exceeded` | `authorizationId, standardCode, dueAt, daysOver` | M7 (indicateurs) |
| `homologation.milestone.slipped` | `milestoneId, planCode, baselineDate, oldForecast, newForecast, varianceDays, critical, wave` | M5 (VAN), M0 (notifications) |
| `homologation.milestone.completed` | `milestoneId, actualEndDate` | — |
| `homologation.baseline.frozen` / `created` | `baselineId, scenario, version` | M7 |
| `homologation.licensor_deal.stage_changed` | `dealId, productId, from, to` (sans conditions financières) | — |
| `homologation.reference.activated` | `kind (fee|standard), code, version, effectiveFrom` | M6 (frais des soumissions) |
| `homologation.npv.recalculated` | `runId, baseNpv, deltaVsReference, trigger` | — |
| `homologation.report.approved` / `distributed` | `reportId, period, documentVersionId` | M7 |
| `regwatch.ingestion.completed` / `failed` | `runId, sourceCode, status, itemsNew, itemsChanged, error?` | M7 (santé des intégrations) |
| `regwatch.external_product.changed` | `drugCode, din, field, oldValue, newValue, matchedRole` | M2 (signaux, mesures étrangères), M4 (pénuries de nos DIN) |
| `regwatch.recall.detected` | `nid, recallClass, product, matchedRole` | M4 (rappels concernant nos DIN ou concédants), M1 |
| `regwatch.shortage.detected` | `reportId, kind, din, status, matchedRole` | M4 |
| `regwatch.cv_extract.loaded` | `runId, coverageTo, objectKey` | M2 (données Canada Vigilance) |
| `regwatch.alert.raised` / `triaged` | `alertId, type, severity, entityRef, decision?` | M0 (notifications) |
| `regwatch.regchange.detected` / `assessed` / `closed` | `itemId, impact, affectedModules[], effectiveDate?, commentDeadline?` | M1 à M4, M6, M7 |
| `regwatch.search.recorded` | `searchRecordId, sourceDetail, performedBy` | M7 (traçabilité) |
| `regwatch.legacy_import.completed` | `importId, filePath, counts` | M7 |

**Consommés**

| Nom | Effet dans M5 |
|---|---|
| `submission.transmission.sent` (M6) | `submittedAt` de l'autorisation liée ; transition `submit` |
| `submission.receipt.confirmed` | `acknowledgedAt` ; transition `acknowledge` ; démarrage de l'horloge |
| `core.signature.applied` | Gel de référence, rapport, évaluation `critical` |
| `core.deadline.missed` | Alerte et mention au rapport mensuel |
| `supply.shortage.posted` / `supply.recall.decided` (M4, Biomed) | Statut du DIN Bio- sur le tableau de bord ; jalons de vente touchés |

---

## 9. Écrans

Tous les libellés sont des clés i18n (`m5.*`, FR par défaut, EN). Affichage en heure de l'Est. WCAG 2.1 AA.

| Écran | Contenu | Actions |
|---|---|---|
| E1 Tableau de bord des homologations | Matrice produits × teneurs × autorisations (pastilles d'état), 1re expédition prévue par vague (référence, prévision, écart), compteurs (en attente à Santé Canada, norme dépassée, échéances à 30 j), frais engagés et à venir sur 12 mois | Filtrer par scénario, vague ou produit ; ouvrir une fiche ; exporter en CSV |
| E2 Fiche produit | Teneurs, DIN (pending, assigned, marketed), substance, annexe et symbole, concédant, autorisations, jalons, documents, alertes de veille de la molécule | Créer les autorisations depuis le gabarit ; lier un document |
| E3 Fiche autorisation | État, horloge de la norme (barre : jours écoulés, arrêts, cible, dépassement), frais (calcul : tarif, PME, crédit), dates, numéro, dossier M6, échéances, historique d'audit | Transitions ; arrêt ou reprise d'horloge ; joindre la lettre |
| E4 Ligne du temps (Gantt) | Référence (gris), prévision (couleur), réel (plein), chemin critique, dépendances, portes G0-G3, bandes optimiste et pessimiste ; sélecteur de scénario (A, B, C, D) | Saisir prévision ou réel (motif) ; geler la référence (signature) ; comparer deux versions |
| E5 Pipeline des concédants (kanban) | Colonnes par étape ; cartes produit × concédant avec profil, prochaine étape, échéance | Faire avancer ; abandonner (motif) |
| E6 Fiche concédant | DIN du concédant (BDPP en direct, dernière vérification), diligence (liste de contrôle), offres comparées (coût effectif, durée, exclusivité, érosion), contacts (masqués), documents | Saisir une offre ; joindre l'entente ou la LoA |
| E7 Veille concurrentielle par molécule | Pour chaque molécule : génériques commercialisés et approuvés, jamais vendus, annulés, rang d'entrée prévu, entrées GSUR, AC récents, pénuries et cessations, rappels, brevets et protection des données ; frise des événements | Ajouter à la liste de veille ; ouvrir la source ; enregistrer une recherche |
| E8 Boîte d'alertes | File par gravité, filtres, dédoublonnage visible | Trier (pertinente, à surveiller, sans objet) ; créer une tâche |
| E9 Veille réglementaire | Liste triée par score ; colonnes : source, type, juridiction, publication, entrée en vigueur, date limite, impact, état ; fiche d'évaluation (diff de page, mots-clés, score décomposé, domaines, modules, tâches) | Présélectionner, évaluer, planifier, clore ; signer (QA pour `critical`) |
| E10 Registre des recherches | Recherche plein texte ; filtres par source et période ; fiche : requête, date, auteur ou connecteur, résultat, preuves (téléchargement), liens vers les décisions, verdicts | Nouvelle recherche manuelle ; lier ; revérifier |
| E11 Sources et connecteurs | Catalogue (§11.1), santé (dernier succès, échecs consécutifs), exécutions, journal sans PII, licence et attribution | Exécuter ; téléverser un fichier (mode dégradé) ; activer ou désactiver (ADM) |
| E12 Référentiel des normes et frais | Versions par code, dates d'effet, source, vérification à 4 yeux | Proposer, vérifier |
| E13 Questions aux autorités | R1-D-1 à D-13 et suivantes ; état ; jalons bloqués | Marquer envoyée ou répondue ; joindre la réponse |
| E14 Indicateurs et rapport mensuel | Indicateurs (ci-dessous), VAN de référence et recalculée (4 scénarios, écart, coût d'un mois de retard), variante R2 si activée ; aperçu du rapport | Recalculer ; générer, rédiger, signer et diffuser le rapport |
| E15 Import initial | Assistant : liste des fichiers du §5.4, hachage, essai à blanc, rapport (comptes, anomalies, doublons) | Lancer, valider, annuler un essai à blanc |

**Indicateurs** (`M5KpiSnapshot.kpiCode`) : `MS_ON_TIME_PCT` (jalons terminés à la date de référence ou avant) ; `CP_VARIANCE_DAYS` (écart du chemin critique, par vague) ; `FIRST_SHIP_FORECAST` (mois prévu de la 1re expédition, par vague) ; `AUTH_IN_REVIEW` ; `AUTH_STD_EXCEEDED` (nombre et jours de dépassement) ; `HC_DAYS_VS_STD` (rapport jours réels / norme, avec `M5Benchmark`) ; `FEES_COMMITTED_12M`, `FEES_PAID_YTD`, `FEE_CREDITS_OBTAINED` ; `DEALS_BY_STAGE`, `DEALS_SIGNED_VS_TARGET` (cible : 1re entente TDAH avant M6) ; `ALERTS_OPEN_BY_SEVERITY`, `ALERT_TRIAGE_DAYS` ; `CONNECTORS_HEALTHY_PCT` ; `COMPETITORS_BY_MOLECULE`, `BIOMED_ENTRY_RANK` ; `REGCHANGES_OPEN_CRITICAL_HIGH` ; `QUESTIONS_OPEN` ; `NPV_BASE_REF`, `NPV_BASE_CURRENT`, `NPV_DELTA`, `NPV_PER_MONTH_DELAY` (estimations).

---

## 10. Documents, gabarits et exports

| Gabarit (M0 `documents`) | Champs fusionnés | Formats | Signatures |
|---|---|---|---|
| **Rapport mensuel au PDG** (`m5_monthly_report`, FR ; EN facultatif) : 1. Résumé (feux par vague ; 1re expédition prévue et écart ; décisions demandées) ; 2. Jalons du mois (terminés, glissés, à venir sur 60 j ; Gantt figé) ; 3. Autorisations (en cours, jours à Santé Canada et norme, crédits) ; 4. Pipeline des concédants (sans données de contact) ; 5. Veille concurrentielle (nouveaux DIN, AC, GSUR, pénuries, rappels sur nos molécules) ; 6. Veille réglementaire (impacts `critical` et `high`, actions, dates limites) ; 7. Finances : frais engagés, payés et prévus sur 12 mois, VAN de référence et recalculée, écart et cause, avec la mention « estimation ; VAN avant impôts et sans fonds de roulement (voir R2) » ; 8. Risques et portes de décision (G0-G3) ; 9. Questions à Santé Canada en attente ; annexe : `SearchRecord` cités et mention LGO | `{{period}}`, `{{kpi.*}}`, `{{milestones.slipped[]}}`, `{{npv.ref}}`, `{{npv.current}}`, `{{npv.delta}}`, `{{alerts.top[]}}`, `{{regchanges.critical[]}}`, `{{fees.*}}`, `{{questions.open[]}}` | DOCX, PDF/A | `authored` (RA), `reviewed` (QA, flag), `approved` (QP ou dirigeant, à confirmer) |
| Fiche d'évaluation d'impact réglementaire (`m5_regchange_assessment`) | Élément, score décomposé, domaines, modules, tâches, décision | PDF/A | `authored` (RA) ; `reviewed` (QA) si `critical` |
| Fiche de recherche (`m5_search_evidence`) | Requête, date, source, résultat, éléments, verdicts, hachages des preuves | PDF/A | `authored` (auteur) |
| Fiche de diligence du concédant (`m5_licensor_due_diligence`) | Liste de contrôle, constats, offres | DOCX, PDF/A | `authored` (RA), `reviewed` (QA) |
| Note de gel du plan de référence (`m5_baseline_freeze`) | Scénario, version, jalons, motif | PDF/A | `approved` (RA) |
| Export du tableau des homologations | Autorisations, jalons, frais | CSV UTF-8 (mention LGO en en-tête) | — (audit `export`) |

---

## 11. Intégrations externes

### 11.1 Catalogue des sources (vérifié le 28 novembre 2026, sauf mention)

| Code | Source | URL | Format | Fréquence (éditeur) | Interrogation BioVigil | Champs utiles | Licence | Statut |
|---|---|---|---|---|---|---|---|---|
| S01 | API de la BDPP | `https://health-products.canada.ca/api/drug/` : `drugproduct/` (`id`, `din`, `brandname`, `status`), `activeingredient/` (`id`, `ingredientname`), `company/`, `status/`, `schedule/`, `form/`, `route/`, `packaging/`, `therapeuticclass/`, `pharmaceuticalstd/` ; paramètres `lang=fr|en`, `type=json|xml` | JSON, XML | Non publiée (champ `last_update_date`) | Quotidienne à 02 h HE, pour la liste de veille | `drug_code`, `drug_identification_number`, `brand_name`, `company_name`, `status` (1 Approved, 2 Marketed, 3 et 4 Cancelled, 6 Dormant…), `history_date`, `original_market_date`, `schedule_name`, `ingredient_name`, `strength`, `tc_atc` | LGO (ressources API dans le jeu de données « BDPP – tous les fichiers ») | confirmé ; fréquence **à confirmer** ; depuis le 1er mai 2025, `packaging` ne donne plus les CUP |
| S02 | Extraits de la BDPP | `https://www.canada.ca/content/dam/hc-sc/documents/services/drug-product-database/allfiles.zip` (+ `_ap`, `_ia`, `_dr`, `inactive.zip`) | ZIP de fichiers texte UTF-8, virgules et guillemets | Mensuelle (données ouvertes) ; « dernière mise à jour » 2026-11-02 | HEAD quotidien (ETag, Last-Modified) ; chargement complet si changé | Tables QRYM_DRUG_PRODUCT, QRYM_STATUS, QRYM_COMPANIES, QRYM_ACTIVE_INGREDIENTS, QRYM_SCHEDULE… | LGO | confirmé |
| S03 | API des avis de conformité | `https://health-products.canada.ca/api/notice-of-compliance/` (`noticeofcompliancemain/`, `drugproduct/`, `medicinalingredient/`, `dosageform/`, `route/`) ; paramètre `id` = n° d'AC seulement, aucun filtre de date | JSON, XML | Base mise à jour chaque nuit | Détail par n° d'AC découvert par S04 | `noc_number`, `noc_date`, `noc_manufacturer_name`, `noc_on_submission_type`, `noc_submission_class`, `noc_is_admin`, `noc_reason_submission`, `noc_br_din`, `noc_pi_medic_ingr_name` | LGO | confirmé |
| S04 | Extraits des avis de conformité | `…/drug-products/notice-compliance/database/noc_files.zip` (sous `canada.ca/content/dam/hc-sc/documents/services/drugs-health-products/`) | ZIP de fichiers texte, virgules et guillemets | « Hebdomadaire » (lisez-moi de 2014) ; dernière mise à jour 2026-10-23 | HEAD quotidien ; chargement si changé | noc_main, noc_brand, noc_din_product, noc_product_ingredient… | Conditions de la base des AC ; LGO probable | confirmé ; fréquence et licence **à confirmer** |
| S05 | Liste des présentations génériques en cours d'examen (GSUR) | Page `…/drug-health-product-review-approval/generic-submissions-under-review.html` ; fichier `…/generic-submissions-under-review-AAAA-MM.xlsx` | XLSX (≈ 70 Ko) | Mensuelle ; à jour au 2026-09-30 | Quotidienne : lecture du lien sur la page, chargement si nouveau | Ingrédient, société (depuis le 1er avril 2024), domaine (ATC), année-mois d'acceptation | Conditions de Canada.ca | confirmé ; licence **à confirmer** |
| S06 | Registre des brevets | `https://pr-rdb.hc-sc.gc.ca/patent/Patent.zip` ; types : `…/migration/hc-sc/patent/dataTypes.txt` | ZIP de fichiers texte UTF-8, en-têtes en 1re ligne | Chaque nuit | Hebdomadaire (quotidienne si le scénario B est actif) | Tables Drugs, Patent_Service, Submission_Certif (champs exacts **à confirmer** avec dataTypes.txt) | Non indiquée | confirmé ; licence **à confirmer** |
| S07 | Registre des drogues innovantes | `https://www.canada.ca/content/dam/hc-sc/documents/services/drugs-health-products/drug-products/applications-submissions/register-innovative-drugs/reg-innov-dr-eng.pdf` (version FR **à confirmer**) | PDF (≈ 277 Ko) | Hebdomadaire ; mis à jour le 2026-11-19 | Hebdomadaire (extraction des tableaux du PDF ; secours manuel) | Ingrédient, n° de présentation, drogue innovante, fabricant, date de l'AC, date « sans dépôt » (6 ans), prolongation pédiatrique, fin de la protection | Conditions de Canada.ca | confirmé |
| S08 | Canada Vigilance (pour M2) | API `https://health-products.canada.ca/api/canada-vigilance/` (`report`, `reportdrug`, `reaction`… ; `id` seulement) ; extrait `https://www.canada.ca/content/dam/hc-sc/migration/hc-sc/dhp-mps/alt_formats/zip/medeff/databasdon/extract_extrait.zip` | ZIP ASCII (≈ 344 Mo) ; JSON, XML | Page : mensuelle ; données ouvertes : trimestrielle ; données jusqu'au 2026-07-31 | Mensuelle (chargement si changé) ; brut seulement, publié à M2 | `report_no`, `date_received`, `seriousness`, `drug_name`, `pt_name`, `soc_name`, `meddra_version` | LGO | confirmé ; fréquence **à confirmer** (contradiction) |
| S09 | Rappels et avis de sécurité | `https://recalls-rappels.canada.ca/sites/default/files/opendata-donneesouvertes/SCRSAMDonneesOuvertes.json` (FR), `HCRSAMOpenData.json` (EN), CSV équivalents | JSON (tableau), CSV | Quotidienne | Quotidienne, 06 h HE | `NID`, `Titre`, `URL`, `Organization` (« Médicaments et produits de santé »), `Produit`, `Problème`, `Catégorie`, `Classe de rappel`, `Dernière mise à jour`, `Archivé` | LGO | confirmé. L'ancienne page de l'API healthycanadians.gc.ca redirige vers ce jeu de données |
| S10 | Pénuries de produits de santé Canada | `https://healthproductshortages.ca` (depuis le 18 janv. 2026) ; documentation de l'API publique (2018) : `https://www.drugshortagescanada.ca/api/v1` (`login`, `search`, `shortages/{id}`, `discontinuances/{id}` ; jeton `auth-token` ; 1 000 requêtes par heure) | JSON (REST, authentifié) | Continue | Toutes les 6 h, recherche par DIN et par terme pour la liste de veille | `id`, `din`, `brand_name`, `company_name`, `status` (anticipated_shortage, active_confirmed, resolved, avoided_shortage, discontinued), dates, `updated_date` | Conditions du site **à confirmer** ; compte de service requis | **À confirmer** : URL de base et schéma de la nouvelle API (« API mise à jour : reprogrammer les connexions ») ; mot de passe renouvelé aux 90 jours |
| S11 | Gazette du Canada | RSS `https://www.gazette.gc.ca/rss/p1-fra.xml`, `p2-fra.xml`, `en-ls-fra.xml` (+ versions `-eng`) | RSS 2.0, puis HTML de chaque avis | Partie I hebdomadaire ; Partie II aux 2 semaines | Toutes les 2 h le vendredi après-midi et le mercredi matin ; quotidienne sinon | Titre, lien, date, ministère ; texte (mots-clés, n° DORS, entrée en vigueur, commentaires dans les N jours) | Flux gratuits ; reproduction : décret sur la reproduction (Partie II) | confirmé |
| S12 | Annonces de Santé Canada sur les médicaments (avis aux intervenants, lignes directrices, consultations) | `https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements.html` (FR **à confirmer**) ; Atom des nouvelles du GC : `https://api.io.canada.ca/io-server/gc/news/en/v2?dept=departmentofhealth&sort=publishedDate&orderBy=desc&pick=50&format=atom` ; RSS Conformité : `https://www.canada.ca/content/dam/hc-sc/migration/hc-sc/rss/dhp-mps/compli-conform-eng.xml` | HTML, Atom, RSS | Plusieurs fois par semaine (page modifiée le 2026-11-19) | Quotidienne | Titre, date, lien, type (avis, ligne directrice, consultation, ICH) | Conditions de Canada.ca | confirmé (page et Atom) ; RSS Conformité actif : **à confirmer** |
| S13 | Lois et règlements codifiés | XML par texte (lien XML de la table des matières) et dépôt `https://github.com/justicecanada/laws-lois-xml` ; textes suivis : RAD (C.R.C., ch. 870), RSD (DORS/2025-242), RMB(AC) (DORS/93-133), DORS/2011-79, LRCDAS, Loi sur les aliments et drogues, arrêtés sur les prix | XML | Environ aux 2 semaines | Hebdomadaire | Date « à jour au », dernières modifications, articles suivis (C.01.014.*, C.01A.*, C.08.004.1, art. 7-39 du RSD) | Décret sur la reproduction de la législation fédérale | confirmé |
| S14 | Pages de Santé Canada surveillées | Frais d'examen, frais de LEPP et de licence, droit de vendre, normes de rendement, norme de service de la licence, politiques et formulaires du BSC, CS-GD-016, GUI-0127, FRM-0033, ligne directrice sur le traitement administratif, crédit pour normes non tenues (URL au §16) | HTML (métadonnée `dcterms.modified` + empreinte du contenu principal) | Irrégulière (frais au 1er avril) | Quotidienne | Date de modification ; tableaux de frais et de normes (extraits) ; publication des formulaires adaptés au RSD (absents au 27 nov. 2026) | Conditions de Canada.ca | confirmé |
| S15 | RAMQ | Page de la Liste des médicaments (`ramq.gouv.qc.ca/fr/professionnels/pharmaciens/medicaments/…/liste-medicaments.aspx`), guide administratif (PDF), infolettres (`…/SiteCollectionDocuments/professionnels/infolettres/AAAA/infoNNN-AA.pdf`) | HTML, PDF | 12 mises à jour de la Liste en 2026 ; infolettres irrégulières | Quotidienne (HTML) ; secours manuel | Dates d'entrée en vigueur, guide administratif (annexes sur les fabricants), infolettres visant les fabricants | Conditions du site **à confirmer** | **à confirmer** : fichiers téléchargeables et formats ; plusieurs pages ont refusé la lecture automatisée le 28 nov. 2026 (mode manuel par défaut) |
| S16 | INESSS | Avis au ministre (`…/fileadmin/doc/INESSS/Inscription_medicaments/Avis_au_ministre/<Mois_Année>/…pdf`), calendrier des mises à jour, avis aux fabricants, tarification | HTML, PDF | À chaque mise à jour de la Liste | Quotidienne | Génériques (« multisources ») recommandés ; dates de transmission ; avis aux fabricants | Conditions du site **à confirmer** | confirmé (pages) |
| S17 | APP (pCPA) | `https://www.pcpacanada.ca/generic-drug-framework` ; Generic Categories Report ; communiqués APP–ACMG | HTML, PDF | Irrégulière (page non mise à jour depuis 2022 environ) | Hebdomadaire | Paliers, formulaire TPF, catégories | **à confirmer** | confirmé (page) ; accès au rapport **à confirmer** |
| S18 | LégisQuébec | Loi A-29.01, règl. A-29.01, r. 2 et r. 3, Loi sur la pharmacie, Charte de la langue française | HTML | Irrégulière | Hebdomadaire | Date de mise à jour, articles 60 à 62 et annexe I | **à confirmer** | **à confirmer** (format XML non vérifié) |
| S19 | Recherches manuelles (web, bases tierces : IQVIA, BC PAD, ACMG, CEPMB, etc.) | — | Capture PDF, fichier, URL | — | À la demande | Requête, résultat, preuve | Selon la source ; contenus sous licence non redistribués | — |

### 11.2 Interface commune `SourceConnector`

Paquet interne : `apps/worker/src/m5/runner/` (lot M5-09). Chaque connecteur est une classe autonome dans `apps/worker/src/m5/connectors/<clé>/`, enregistrée par configuration (pas de modification du code commun pour ajouter une source).

```ts
export type SourceCode = `S${string}`;
export interface ConnectorContext {
  sourceCode: SourceCode;
  runId: string;
  since?: Date;                       // curseur de la dernière exécution réussie
  config: Record<string, unknown>;    // M5Source.config (URL, mots-clés, sélecteurs)
  http: GuardedHttpClient;            // liste d'hôtes autorisés, délai, reprises, User-Agent générique "BioVigil/<version>"
  storeRaw(name: string, body: Uint8Array, mime: string): Promise<{ objectKey: string; sha256: string }>;
  log: StructuredLogger;              // jamais de PII
  signal: AbortSignal;
}
export interface RawItem<T> { externalId: string; fetchedAt: Date; payload: T; objectKey: string; sha256: string; }
export interface ChangeSet { kind: 'new' | 'changed' | 'removed' | 'unchanged'; fields?: { field: string; old?: unknown; new?: unknown }[]; }
export interface Observation<N> { table: string; key: string; normalized: N; contentHash: string; }

export interface SourceConnector<TRaw, TNorm> {
  readonly key: string;               // dpd_api, dpd_extract, noc, gsur, patent, rdi, cv, recalls, shortages, gazette, hc_announcements, justice_xml, html_watch
  readonly version: string;           // semver du connecteur (consigné dans chaque exécution)
  readonly defaultCron: string;
  readonly licence: { id: 'OGL-Canada-2.0' | 'Canada.ca-terms' | 'reproduction-order' | 'unknown'; attribution?: string };
  healthcheck(ctx: ConnectorContext): Promise<{ ok: boolean; detail?: string }>;
  hasChanged?(ctx: ConnectorContext): Promise<boolean>;                // HEAD, ETag, Last-Modified, date « à jour au »
  fetch(ctx: ConnectorContext): AsyncIterable<RawItem<TRaw>>;
  normalize(item: RawItem<TRaw>): Observation<TNorm>[];
  diff(prev: TNorm | undefined, next: TNorm): ChangeSet;
  toSearchRecord(ctx: ConnectorContext, summary: RunSummary): SearchRecordInput;  // un SearchRecord par exécution
  parseManualUpload?(file: Uint8Array, filename: string): AsyncIterable<RawItem<TRaw>>; // mode dégradé
}
```

**Moteur d'exécution (commun)** : file BullMQ `m5-ingestion` ; une seule exécution à la fois par source (verrou Redis) ; délai de 60 s par requête ; 3 essais avec recul exponentiel (30 s, 2 min, 10 min) ; disjoncteur après 2 exécutions en échec (`consecutiveFailures`), avec alerte `connector_failure` (`high`, `critical` après 48 h) ; limitation de débit par source (S10 : au plus 900 requêtes par heure) ; idempotence par `contentHash` ; écriture transactionnelle (observations + historique + `M5IngestionRun` + `SearchRecord`) ; réponses brutes en stockage objet versionné (WORM pour les preuves liées à une décision) ; liste d'hôtes sortants autorisés configurée par l'administration ; secrets (compte S10) dans `@biovigil/config`. Le moteur publie `regwatch.ingestion.completed` ou `failed`, puis appelle le moteur de correspondance (lot M5-26).

**Mode dégradé manuel (toutes les sources)** : si une source est indisponible, si son format a changé ou si elle refuse la lecture automatisée, les AR téléversent le fichier (ZIP, XLSX, CSV, JSON, PDF) ou une capture PDF de la page avec l'URL et la date. Le même `parseManualUpload` normalise le fichier. L'exécution porte `status = manual` et crée un `SearchRecord` avec `performedBy = user`. Une procédure écrite (SOP, M7) décrit ce mode.

### 11.3 Connecteurs (un connecteur = un lot)

| Lot | Clé | Sources | Stratégie | Cible | Alertes produites |
|---|---|---|---|---|---|
| M5-10 | `dpd_api` | S01 | Pour chaque ingrédient de la liste de veille : `activeingredient/?ingredientname=` pour obtenir les `drug_code`, puis `drugproduct`, `status`, `company`, `schedule`, `form`, `route` par `id` ; pour chaque DIN suivi : `drugproduct/?din=` | `M5ExternalDrugProduct`, `M5ExternalChange` | `new_din`, `din_status_change`, `label_update` (changement de `last_update_date` d'un DIN de concédant) |
| M5-11 | `dpd_extract` | S02 | `hasChanged` par HEAD ; téléchargement des 4 ZIP ; chargement en tables temporaires ; réconciliation avec S01 (écarts signalés) | idem | idem (filet de sécurité) |
| M5-12 | `noc` | S04 + S03 | Extrait : nouveaux `NOC_NUMBER` ; détail par l'API pour les ingrédients suivis | `M5NocRecord` | `new_noc` |
| M5-13 | `gsur` | S05 | Lecture du lien XLSX sur la page ; chargement ; comparaison par `rowHash` (ajouts et disparitions) | `M5GenericUnderReview` | `gsur_added`, `gsur_removed` |
| M5-14 | `patent` | S06 | ZIP ; chargement des 3 tables ; jointure par ingrédient et DIN | `M5PatentListing` | `patent_change` |
| M5-15 | `rdi` | S07 | PDF : extraction des tableaux (`pdfplumber` ou équivalent JS) ; contrôle du nombre de lignes et de la date « Updated » ; échec, puis mode manuel | `M5DataProtectionEntry` | `data_protection_change` |
| M5-16 | `recalls` | S09 | JSON FR et EN ; filtre `Organization` = « Médicaments et produits de santé » ; correspondance par produit, ingrédient, société | `M5Recall` | `recall` (gravité selon la classe) |
| M5-17 | `shortages` | S10 | Connexion (jeton) ; `search` par DIN et par terme ; détail `shortages/{id}`, `discontinuances/{id}` | `M5ShortageReport` | `shortage`, `discontinuance` |
| M5-18 | `cv_extract` | S08 | HEAD ; ZIP de 344 Mo en continu vers le stockage objet ; aucun chargement en tables M5 ; événement à M2 | stockage objet | — |
| M5-19 | `gazette` | S11 | RSS ; nouveaux éléments ; lecture HTML de l'avis ; mots-clés, n° DORS, dates (entrée en vigueur, commentaires) | `M5RegulatoryItem` | `regulatory_change` |
| M5-20 | `hc_announcements` | S12 | Lecture HTML de la page (liste par date) + Atom + RSS ; dédoublonnage par URL | `M5RegulatoryItem` | `regulatory_change` |
| M5-21 | `justice_xml` | S13 | XML des textes suivis ; comparaison de la date « à jour au » et des articles suivis ; diff par article | `M5RegulatoryItem` (`docKind = regulation_final`) | `regulatory_change` |
| M5-22 | `html_watch` (générique) + configuration S14 | S14 | Pour chaque URL : `dcterms.modified`, empreinte du contenu principal (sans menus), diff textuel ; extraction des tableaux de frais et de normes, qui donne une **proposition** de référentiel | `M5RegulatoryItem` (`fee`, `service_standard`, `form`, `guidance`) | `regulatory_change` |
| M5-23 | configuration `html_watch` RAMQ | S15 | Pages et PDF ; nouvelles infolettres (n° croissants) ; mode manuel par défaut tant que le format n'est pas confirmé | idem (`list_update`, `notice`) | idem |
| M5-24 | configuration `html_watch` INESSS | S16 | Avis au ministre (nouveaux PDF) ; recherche de nos molécules dans le texte | idem | idem + `high` si une de nos molécules est citée |
| M5-25 | configuration `html_watch` APP et LégisQuébec | S17, S18 | Pages et communiqués | idem (`price_framework`, `act`) | idem |

---

## 12. Piste d'audit et validation

**Audité** (`audit.record`, avec motif pour toute modification ou suppression logique) : création, modification et transition d'autorisation ; saisie des dates réelles et des prévisions ; gel et changement de référence ; fiches concédants (y compris la consultation des conditions financières, action `view_sensitive`) ; triage des alertes ; évaluation et clôture des changements réglementaires ; propositions et vérifications du référentiel ; création et liaison de `SearchRecord` ; imports initiaux et manuels ; exécutions manuelles des connecteurs ; changements de configuration des sources (via la demande de changement de M0) ; recalculs de VAN ; génération, signature, export et diffusion des rapports.

**Contrôles de validation propres à M5 (CSV, à intégrer au plan de M7)**
1. **Connecteurs** : tests sur réponses enregistrées (jeux figés dans `fixtures/`, sans PII) ; test de changement de format (colonne manquante ou renommée : l'exécution passe à `failed` et ne charge rien de partiel) ; test de non-régression du `contentHash`.
2. **Réconciliation mensuelle** S01 / S02 : au moins 99 % de concordance sur la liste de veille ; chaque écart est expliqué dans un rapport signé `reviewed` (QA).
3. **Exactitude du référentiel** : double vérification (REQ-M5-028) ; aucun frais ni norme utilisé sans `verifiedAt` ; date d'effet obligatoire.
4. **Moteur d'échéances M5** : couverture de tests ≥ 80 % (`CLAUDE.md` §3) ; cas limites : 29 février, changement d'heure, jour 0 un vendredi, horloge arrêtée plusieurs fois.
5. **Moteur de VAN** : reproduction des valeurs de contrôle de `model_d.json` (§3.6) ; le SHA-256 de `model_d.py` est consigné ; tout changement du moteur exige une nouvelle exécution de contrôle signée.
6. **Calcul des dates** : test de conversion des mois (B15, B06, fin optimiste et pessimiste) sur les 53 paliers de `timeline.json`.
7. **Import initial** : idempotence (2e import du même fichier : 0 création) ; comptes attendus (53 jalons A, B, C ; 25 jalons D, S et portes (17 + 4 + 4) ; 29 teneurs ; 37 codes BDPP ; 13 questions) ; procès-verbal de transfert signé par l'AQ (P4 de M0).
8. **Intégrité des preuves** : chaque `SearchRecord` lié à une décision a une preuve hachée, et le hachage est revérifié à la lecture.
9. **Licences** : chaque export et chaque rapport porte l'attribution LGO quand il contient des données des sources S01 à S04, S08 ou S09.

---

## 13. Tests d'acceptation

Fichiers : `apps/api/tests/acceptance/m5/*.feature`.

```gherkin
# language: fr
Fonctionnalité: Homologations, veille et rapport du module M5

  Scénario: Conversion des mois du plan de référence en dates (REQ-M5-027)
    Soit le fichier timeline.json importé avec le jour 0 au 2026-12-01
    Quand je consulte le jalon B15 du scénario B
    Alors sa date de fin de référence est le 2028-12-15
    Et le jalon B06 a une date de fin de référence au 2028-03-31

  Scénario: Dépôt bloqué sans lettre d'autorisation du concédant (REQ-M5-001)
    Soit une autorisation « admin_submission_loa » pour Bio-Méthylphénidate ER 36 mg à l'état « in_preparation »
    Et la fiche concédant liée est à l'étape « negotiation »
    Quand un utilisateur « regulatory_affairs » tente la transition « submit »
    Alors la transition est refusée avec le code « M5_LOA_REQUIRED »
    Et un événement d'audit « transition_denied » est enregistré

  Scénario: Frais attendu avec réduction PME et crédit de 25 % (REQ-M5-004, REQ-M5-005)
    Soit le statut de petite entreprise valide au 2027-05-03
    Et une présentation administrative déposée le 2027-05-03 et accusée le 2027-05-05
    Quand aucune décision n'est enregistrée au 2027-06-20
    Alors une alerte « standard_exceeded » est créée pour la norme HC_ADMIN_45
    Et le frais attendu est de 393,38 $ (1 049 $ × 0,5 × 0,75)

  Scénario: Statut PME expiré au moment du dépôt (REQ-M5-005)
    Soit le statut de petite entreprise expiré la veille
    Quand je tente de déposer une présentation avec la réduction PME
    Alors le dépôt est refusé tant que la réduction n'est pas retirée ou le statut renouvelé

  Scénario: Échéance de déclaration de mise en marché (REQ-M5-007)
    Soit le DIN Bio- d'une teneur à l'état « assigned »
    Quand la 1re vente est enregistrée le 2028-06-10
    Alors une échéance « M5_MARKET_NOTIFICATION_30D » est créée pour le 2028-07-10
    Et des rappels sont planifiés à J-10, J-5, J-2 et J0

  Scénario: Mise à jour des étiquettes du titulaire (REQ-M5-002)
    Soit le DIN 02513889 du concédant suivi dans la liste de veille avec le rôle « licensor »
    Quand le connecteur S01 détecte un changement de « last_update_date »
    Et que l'alerte « label_update » est triée « actionable » le 2028-09-01
    Alors une échéance « M5_LABEL_SYNC_LICENSOR_30D » est créée pour le 2028-10-01

  Scénario: Nouveau générique concurrent dans la BDPP (REQ-M5-001, REQ-M5-027)
    Soit « lisdexamfetamine » dans la liste de veille avec le rôle « our_molecule »
    Quand le connecteur S01 trouve un drug_code inconnu dont le statut est « Marketed »
    Alors une alerte « new_din » de gravité « high » est créée une seule fois
    Et un SearchRecord est créé pour l'exécution, avec la réponse brute hachée

  Scénario: Disparition d'une entrée de la GSUR (REQ-M5-027)
    Soit une entrée « Semaglutide — Aspen Pharmacare Canada Inc. — 2026-09 » chargée depuis la liste au 2026-09-30
    Quand la liste suivante ne contient plus cette entrée
    Alors l'entrée reçoit une date « removedFromListAsOf »
    Et une alerte « gsur_removed » est créée

  Scénario: Rappel de type I sur une de nos molécules (REQ-M5-024, REQ-M5-027)
    Soit le fichier SCRSAMDonneesOuvertes.json qui contient un rappel « Type I » visant « hydromorphone »
    Quand le connecteur S09 s'exécute
    Alors une alerte « recall » de gravité « critical » est créée
    Et l'événement « regwatch.recall.detected » est publié pour M4

  Scénario: Échec d'un connecteur et mode dégradé (REQ-M5-027)
    Soit le connecteur S05 en échec 2 fois de suite
    Alors une alerte « connector_failure » est créée
    Quand un utilisateur « regulatory_affairs » téléverse le fichier XLSX de la GSUR
    Alors l'exécution est enregistrée avec le statut « manual » et un SearchRecord attribué à cet utilisateur

  Scénario: Classement d'un projet de règlement (REQ-M5-026)
    Soit un avis de la Partie I qui modifie le RSD, avec une date limite de commentaires dans 25 jours
    Quand le connecteur S11 le détecte
    Alors l'élément reçoit un score de 2 + 2 + 1 = 5 si sa portée vaut 2, et l'impact « high »
    Et une échéance « M5_REGCHANGE_COMMENT » est créée 7 jours avant la date limite

  Scénario: Changement de frais détecté (REQ-M5-004, REQ-M5-028)
    Soit la page des frais d'examen modifiée avec un nouveau montant pour la présentation administrative
    Quand le connecteur S14 la détecte
    Alors une version « proposed » du frais HC_FEE_ADMIN_SUB est créée
    Et elle n'est pas utilisée dans les calculs tant qu'une 2e personne ne l'a pas vérifiée

  Scénario: Glissement d'un jalon et recalcul de la VAN (REQ-M5-027)
    Soit la référence de VAN « model_d » de base à 22,9 M$
    Quand la prévision du jalon D15 passe de fin mai 2028 à fin novembre 2028
    Alors le lancement des trois produits TDAH passe du mois 18 au mois 24
    Et une nouvelle exécution M5NpvRun est enregistrée avec un écart négatif
    Et une alerte « npv_delta » est créée

  Scénario: Reproduction des valeurs de contrôle du modèle (REQ-M5-027)
    Quand le moteur de VAN s'exécute avec les paramètres de model_d.py
    Alors la VAN de base vaut 22,9, la récupération 2030 et la VAN prudente −1,2, à ± 0,05 près
    Et la VAN avec tous les lancements retardés de 6 mois vaut 19,4

  Scénario: Import initial idempotent (REQ-M5-027)
    Soit les fichiers de la liste du §5.4 importés une première fois
    Quand je relance l'import avec les mêmes fichiers et la même version de mappage
    Alors aucune entité n'est créée
    Et le rapport d'import indique 0 création et 0 anomalie nouvelle

  Scénario: Renouvellement de la licence RSD (REQ-M5-013)
    Soit une licence RSD délivrée le 2028-03-31 qui expire le 2031-03-31
    Alors une tâche de préparation s'ouvre le 2030-10-02
    Et l'échéance « M5_RSD_RENEWAL_PREP » tombe le 2030-12-01

  Scénario: Rapport mensuel signé et attribution LGO (REQ-M5-024)
    Soit le rapport de la période 2027-03 généré et rédigé
    Quand il est signé « approved »
    Alors le PDF/A contient la mention « Contient de l'information visée par la Licence du gouvernement ouvert – Canada »
    Et la version signée est immuable
```

---

## 14. Lots de travail pour agents Claude Code

Branches : `feat/m5-<NN>`. « // » = parallélisable avec les autres lots de la même vague dès que les dépendances sont livrées. Chaque lot respecte la définition de « terminé » (`CLAUDE.md` §4).

| ID | Titre | Description courte | Dépend de | Fichiers possédés | Estimation (jours-agent) | Critères de fin |
|---|---|---|---|---|---|---|
| **Vague 0** | | | | | | |
| M5-01 | Schéma Prisma M5 | Tout le §5.1 ; migration initiale ; index ; chiffrement des PII | M0 core.prisma | `packages/db/schema/m5.prisma`, `packages/db/migrations/*_m5_init/**` | 2 | Migration verte ; contraintes testées ; aucune table d'un autre module modifiée |
| M5-02 | Demandes de contrat | CR-M5-01 à CR-M5-04 : schémas Zod, événements, règles d'échéance, rôle | — | `docs/contract-requests/2026-11-28-m5-*.md`, propositions dans `docs/specs/m5/contracts/**` | 1 | Demandes acceptées par M0 et version publiée de `packages/contracts` |
| **Vague 1** (// entre eux) | | | | | | |
| M5-03 | Référentiel des normes et frais | API, versionnement, vérification à 4 yeux, calcul du frais attendu (PME, crédit, date d'effet), graine du §5.6 | M5-01, M5-02 | `apps/api/src/m5-regwatch/reference/**`, `packages/db/seed/m5/reference/**` | 1,5 | Tests des calculs (dont 393,38 $) ; double vérification bloquante |
| M5-04 | Règles d'échéance et horloges de norme | Gestionnaires des règles du §6 ; horloges de famille B (arrêt, reprise, dépassement) | M5-02, M0 deadlines | `apps/api/src/m5-regwatch/deadlines/**`, `apps/worker/src/m5/clocks/**` | 2 | Couverture ≥ 80 % ; cas limites du §12-4 |
| M5-05 | Autorisations : API et machine à états | CRUD, transitions et contrôles bloquants du §3.2, gabarits du §5.3 | M5-01, M5-03 | `apps/api/src/m5-regwatch/authorizations/**` | 2,5 | Gherkin « Dépôt bloqué », « PME expirée » verts |
| M5-06 | Pipeline des concédants | Fiches, étapes, diligence, offres, comparaison, contacts PII, filtrage des champs financiers | M5-01 | `apps/api/src/m5-regwatch/licensors/**` | 2 | RBAC des champs financiers testé ; PII masquées |
| M5-07 | Cadre `SourceConnector` | Interface, moteur BullMQ, client HTTP protégé, stockage brut, `SearchRecord` par exécution, disjoncteur, mode manuel, santé | M5-01, M5-02 | `apps/worker/src/m5/runner/**`, `apps/api/src/m5-regwatch/sources/**` | 3 | Connecteur factice de bout en bout ; échec partiel sans écriture ; mode manuel |
| M5-08 | Registre des recherches | API `/searches`, formulaire de recherche manuelle, preuves WORM, liens, revalidation à 90 j | M5-01, M5-02 | `apps/api/src/m5-regwatch/searches/**` | 1,5 | Hachage revérifié à la lecture ; `M5_FACT_REVALIDATION_90D` |
| **Vague 2** (connecteurs : un agent par lot, tous //) | | | | | | |
| M5-10 | Connecteur `dpd_api` (S01) | §11.3 | M5-07 | `apps/worker/src/m5/connectors/dpd_api/**` | 2 | Jeux figés ; alertes `new_din`, `din_status_change`, `label_update` |
| M5-11 | Connecteur `dpd_extract` (S02) + réconciliation | §11.3, §12-2 | M5-07 | `…/connectors/dpd_extract/**` | 1,5 | Réconciliation ≥ 99 % sur jeu figé |
| M5-12 | Connecteur `noc` (S03 + S04) | §11.3 | M5-07 | `…/connectors/noc/**` | 1,5 | Nouveaux AC détectés ; détail API |
| M5-13 | Connecteur `gsur` (S05) | §11.3 | M5-07 | `…/connectors/gsur/**` | 1 | Ajouts et disparitions ; Gherkin GSUR |
| M5-14 | Connecteur `patent` (S06) | §11.3 ; champs depuis dataTypes.txt | M5-07 | `…/connectors/patent/**` | 1 | Chargement des 3 tables |
| M5-15 | Connecteur `rdi` (S07) | Extraction PDF + secours manuel | M5-07 | `…/connectors/rdi/**` | 1,5 | Contrôle du nombre de lignes et de la date « Updated » |
| M5-16 | Connecteur `recalls` (S09) | §11.3 | M5-07 | `…/connectors/recalls/**` | 1 | Gherkin « Rappel de type I » |
| M5-17 | Connecteur `shortages` (S10) | Authentification, débit, recherche par DIN | M5-07 | `…/connectors/shortages/**` | 1,5 | Jeton renouvelé ; 429 géré ; URL de base configurable (à confirmer) |
| M5-18 | Connecteur `cv_extract` (S08) | Téléchargement en continu vers le stockage objet, événement à M2 | M5-07 | `…/connectors/cv_extract/**` | 1 | Aucun chargement de PII en tables M5 |
| M5-19 | Connecteur `gazette` (S11) | RSS + HTML, extraction des dates | M5-07 | `…/connectors/gazette/**` | 1 | Dates d'entrée en vigueur et de commentaires extraites sur jeux figés |
| M5-20 | Connecteur `hc_announcements` (S12) | HTML + Atom + RSS, dédoublonnage | M5-07 | `…/connectors/hc_announcements/**` | 1 | Dédoublonnage par URL |
| M5-21 | Connecteur `justice_xml` (S13) | XML, diff par article suivi | M5-07 | `…/connectors/justice_xml/**` | 1,5 | Diff d'article sur 2 versions figées |
| M5-22 | Connecteur `html_watch` + configuration S14 | Générique ; extraction des tableaux de frais et de normes, qui donne une proposition | M5-07, M5-03 | `…/connectors/html_watch/**`, `…/connectors/configs/s14.json` | 2 | Gherkin « Changement de frais » |
| M5-23 | Configuration RAMQ (S15) | Sélecteurs, infolettres, mode manuel par défaut | M5-22 | `…/connectors/configs/s15.json`, `…/connectors/html_watch/parsers/ramq.ts` | 1 | Jeux figés ; bascule manuelle testée |
| M5-24 | Configuration INESSS (S16) | Avis au ministre, recherche de nos molécules | M5-22 | `…/configs/s16.json`, `…/parsers/inesss.ts` | 1 | Molécule citée = `high` |
| M5-25 | Configuration APP et LégisQuébec (S17, S18) | Pages et communiqués | M5-22 | `…/configs/s17.json`, `s18.json` | 0,5 | Jeux figés |
| **Vague 2 bis** (// avec les connecteurs) | | | | | | |
| M5-26 | Correspondance et alertes | Liste de veille, correspondance (ingrédient, société, DIN), gravité (§3.4), dédoublonnage, triage, tâches | M5-07 | `apps/api/src/m5-regwatch/watch/**` | 2,5 | Une alerte par `dedupKey` ; règles de gravité testées |
| M5-27 | Veille réglementaire : impact et tâches | Score (§3.5), workflow, tâches, signature QA, événements aux modules | M5-07, M5-04 | `apps/api/src/m5-regwatch/regchange/**` | 2 | Gherkin « Projet de règlement » |
| M5-28 | Jalons : référence, prévision, écart | Passe avant (CPM), conversion des mois, liaison aux autorisations, benchmarks, instantanés, gel signé | M5-01, M5-05 | `apps/api/src/m5-regwatch/milestones/**` | 3 | Gherkin « Conversion des mois » ; propagation testée sur le plan D |
| M5-29a | Import : plans de référence | `timeline.json` + création de `scenario_d_baseline.json` (§5.5) + données de R2 | M5-28 | `packages/db/seed/m5/baselines/**`, `apps/api/src/m5-regwatch/import/baselines/**` | 1,5 | 53 + 25 jalons ; idempotent |
| M5-29b | Import : faits, frais, recherches, questions | `revision.md` (E, A, annexe), R1 (B, C, D) | M5-03, M5-08 | `apps/api/src/m5-regwatch/import/facts/**` | 1,5 | 37 codes BDPP ; 13 questions ; verdicts mappés |
| M5-29c | Import : produits, teneurs, concédants, veille | README, NOTES (§5.7, benchmarks), corrections R1 B-4 | M5-06, M5-26 | `apps/api/src/m5-regwatch/import/portfolio/**` | 1,5 | 10 produits, 29 teneurs, aucun DIN « 00000000 » |
| M5-29d | Import : documents antérieurs | Trousse (PDF, PNG, PPTX), `agent2_etapes.md` via l'`ImportBatch` de M0 | M0 import | `apps/api/src/m5-regwatch/import/documents/**` | 0,5 | Procès-verbal de transfert signé |
| M5-30 | Moteur de VAN | Port TS de `model_d.py`, glissement → lancement, valeurs de contrôle, variante R2 derrière flag | M5-01 | `apps/api/src/m5-regwatch/npv/**` | 2 | Toutes les valeurs du §3.6 reproduites |
| **Vague 3** (UI et rapport, // entre eux) | | | | | | |
| M5-31 | Indicateurs | Calcul et instantanés (§9) | M5-05, M5-26, M5-28, M5-30 | `apps/api/src/m5-regwatch/kpi/**` | 1,5 | Séries vérifiées sur données de test |
| M5-32 | Rapport mensuel | Gabarit, génération, signatures, PDF/A, mention LGO | M5-31, M0 documents | `apps/api/src/m5-regwatch/report/**`, `packages/db/seed/m5/templates/**` | 2 | Gherkin « Rapport mensuel » |
| M5-33 | UI E1-E3 | Tableau de bord, fiche produit, fiche autorisation | M5-05 | `apps/web/app/[locale]/(m5)/registration/**` | 3 | Playwright ; WCAG AA ; i18n FR/EN |
| M5-34 | UI E4 (Gantt) | Ligne du temps, comparaison de versions, gel | M5-28 | `…/(m5)/timeline/**` | 2,5 | Rendu de 78 jalons < 1 s |
| M5-35 | UI E5-E6 | Kanban et fiche concédant | M5-06 | `…/(m5)/licensors/**` | 2 | Champs financiers masqués sans permission |
| M5-36 | UI E7-E8 | Veille par molécule, boîte d'alertes | M5-26 | `…/(m5)/watch/**` | 3 | Triage de bout en bout |
| M5-37 | UI E9, E13 | Veille réglementaire, questions aux autorités | M5-27 | `…/(m5)/regulatory/**` | 2 | Signature QA d'un `critical` |
| M5-38 | UI E10-E12, E15 | Registre des recherches, sources, référentiel, assistant d'import | M5-07, M5-08, M5-03 | `…/(m5)/searches/**`, `…/(m5)/sources/**`, `…/(m5)/reference/**`, `…/(m5)/import/**` | 3 | Téléversement manuel de bout en bout |
| M5-39 | UI E14 | Indicateurs et rapport, VAN | M5-31, M5-32 | `…/(m5)/reporting/**` | 1,5 | Recalcul déclenché depuis l'écran |
| **Vague 4** | | | | | | |
| M5-40 | Acceptation et traçabilité | Tous les `.feature` du §13, RBAC de bout en bout, entrée de la matrice M7, CHANGELOG | tous | `apps/api/tests/acceptance/m5/**`, `docs/specs/m5/CHANGELOG.md` | 2 | Chaque REQ-M5 couvert par au moins un test |

Parallélisme : en vague 2, les 16 lots de connecteurs (M5-10 à M5-25) sont indépendants entre eux (M5-23 à M5-25 attendent seulement M5-22) ; M5-26 à M5-30 se font en parallèle avec eux. En vague 3, les UI sont parallèles. Chemin critique du module : M5-01 → M5-07 → M5-26 → M5-31 → M5-32 → M5-40 (≈ 13 jours-agent).

---

## 15. Questions ouvertes

**Santé Canada (reprises de [R1] D, chargées comme `M5AuthorityQuestion`)** : D-1 et D-2 (dépôt et portée de la modification de la LEPP 101061-B ; examen parallèle à la licence RSD) ; D-3 (DIN d'un produit contrôlé avant la licence RSD ; nom de l'étiquette, art. 54) ; D-4 (nouvelle modification de la LEPP pour chaque produit contrôlé ajouté) ; D-5 (division 1 ou 8 : méthadone, testostérone, hydromorphone) ; D-6 (PGR ciblé des opioïdes pour un DIN licencié) ; D-7 (frais d'une modification de la LEPP et des bâtiments étrangers) ; D-8 (classement de la lisdexamfétamine) ; D-9 (licence RSD pour les 9 substances dès le dépôt) ; D-10 (distributeur autorisé sans possession physique, 3PL) ; D-11 (aucun permis si le concédant fabrique au Canada) ; D-12 (formulaires adaptés au RSD et adresse des déclarations) ; D-13 (réduction PME et crédit de 25 % pour une présentation administrative ; 1re facture du droit de vendre).

**Sources et fournisseurs**
1. Pénuries (S10) : URL de base, schéma et conditions d'utilisation de la nouvelle API depuis le 18 janvier 2026 ; création d'un compte de service (adresse générique de Biomed).
2. Canada Vigilance (S08) : fréquence réelle de l'extrait (mensuelle sur la page, trimestrielle dans les données ouvertes).
3. Extraits des AC (S04) et API de la BDPP (S01) : fréquence de mise à jour et licence applicable (LGO pour les API ?).
4. GSUR (S05), registre des brevets (S06), registre des drogues innovantes (S07) : licence de réutilisation ; version française du PDF du registre.
5. RAMQ (S15) : existence de fichiers structurés de la Liste et des mises à jour ; procédure et délai de la reconnaissance du fabricant ; conditions de lecture automatisée du site.
6. APP (S17) : accès au « Generic Categories Report » ; pourcentages d'entrée sous l'entente prolongée ; frais éventuels.
7. Norme de service de la licence RSD : la page dit 270 jours civils, mais ses métadonnées disent « 30 jours ouvrables ».
8. Ligne « Administratif » des normes de rendement : 45 j au total, ou 45 + 45.

**Biomed**
9. Plan D (§5.5) : valeurs de référence et prévisions initiales à valider par le pilote avant le gel (aucun scénario D dans `timeline.json`).
10. Date limite de l'avis annuel de drogue (15 août retenu par prudence) et délai de l'avis de l'art. 26 du RSD (30 j retenu par prudence).
11. Modalités de la LEPP 101061-B (avis de 60 jours pour le stérile ; portée actuelle) : document à verser dans BioVigil.
12. Approbateur du rapport mensuel (RQ ou dirigeant). Le rôle `executive_reader` est créé (CR-M5-03 acceptée).
13. Variante R2 de la VAN (impôts, BFR, érosion au calendrier) : l'activer par défaut ? Taux d'actualisation de Biomed ?
14. Adresse de l'installation inscrite sur la licence RSD (5605, av. De Gaspé, ou 3PL).
15. Résumé automatique par un modèle de langue (`M5_LLM_SUMMARY`) : acceptable pour des données publiques ? (M7, résidence des données).
16. ~~Déclaration d'importation dans les 15 jours : M5 ou M4 ?~~ **Résolu** : M5 (`M5_RSD_IMPORT_DECLARATION_15D`).

**Guide** : ~~`00_LISEZMOI.md` et `03_plan_agents.md` absents~~ **Résolu** (créés le 2026-11-28).

---

## 16. Sources

**Consultées pendant la rédaction (28 novembre 2026)**
- API de la BDPP, guide : https://health-products.canada.ca/api/documentation/dpd-documentation-en.html
- BDPP, extraits : https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/drug-product-database/what-data-extract-drug-product-database.html ; lisez-moi : https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/drug-product-database/read-file-drug-product-database-data-extract.html ; données ouvertes : https://open.canada.ca/data/en/dataset/bf55e42a-63cb-4556-bfd8-44f26e5a36fe
- API des AC : https://health-products.canada.ca/api/documentation/noc-documentation-en.html ; données ouvertes : https://open.canada.ca/data/en/dataset/a661b339-305f-4a41-96a3-2f5b12bcbf55 ; extraits : https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/notice-compliance/database/data-extract.html ; lisez-moi : https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/notice-compliance/database/read-file.html
- Présentations génériques en cours d'examen : https://www.canada.ca/en/health-canada/services/drug-health-product-review-approval/generic-submissions-under-review.html ; avis d'expansion (23 févr. 2024) : https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/notice-expansion-generic-submissions-under-review-list.html
- Registre des brevets, téléchargement : https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/patent-register/database-download.html
- Registre des drogues innovantes : https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/register-innovative-drugs.html
- Canada Vigilance, extrait : https://www.canada.ca/en/health-canada/services/drugs-health-products/medeffect-canada/adverse-reaction-database/canada-vigilance-online-database-data-extract.html ; données ouvertes : https://open.canada.ca/data/en/dataset/9cbaef00-b52c-4a70-9fed-d9aa8263ab74 ; API : https://health-products.canada.ca/api/documentation/cvp-documentation-en.html
- Rappels et avis de sécurité, données ouvertes : https://open.canada.ca/data/en/dataset/d38de914-c94c-429b-8ab1-8776c31643e3 ; fichier : https://recalls-rappels.canada.ca/sites/default/files/opendata-donneesouvertes/SCRSAMDonneesOuvertes.json
- Pénuries, nouveau site (bulletin LEPP 193) : https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/establishment-licences/drug-establishment-licensing-bulletin/new-website-health-product-shortages.html ; site : https://healthproductshortages.ca/ ; API publique (2018) : https://dev02.healthproductshortages.ca/blog/52
- Gazette du Canada, flux RSS : https://gazette.gc.ca/rss/sc-rb-fra.html ; à propos : https://gazette.gc.ca/cg-gc/lm-sp-eng.html
- Annonces sur les produits pharmaceutiques : https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements.html ; flux des nouvelles du GC : https://www.canada.ca/en/news/web-feeds.html ; flux de Santé Canada : https://www.canada.ca/en/health-canada/corporate/social-media-health-canada/rss-feeds.html ; flux Conformité : https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/rss-feeds.html
- Lois de Justice, FAQ : https://laws-lois.justice.gc.ca/eng/FAQ/index.html ; dictionnaire XML : https://laws-lois.justice.gc.ca/eng/XML/
- Normes de rendement : https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/demandes-presentations/lignes-directrices/gestion-presentations-demandes-drogue/normes-rendement.html
- Frais d'examen : https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/financement-frais/frais-egard-medicaments-usage-humain-instruments-medicaux/examen-medicaments-pharmaceutiques-financement-frais-medicaments-produits.html
- Frais de LEPP et de licence de distributeur : https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/financement-frais/frais-egard-medicaments-usage-humain-instruments-medicaux/licence-etablissement-medicaments-financement-frais-medicaments-produits-sante.html
- Norme de service, nouvelle licence de distributeur : https://www.canada.ca/en/health-canada/corporate/about-health-canada/legislation-guidelines/acts-regulations/service-standards-high-volume-regulatory-authorizations/service-standard-issuance-new-dealer-licence-controlled-substances.html
- RAMQ, Liste des médicaments : https://ramq.gouv.qc.ca/fr/professionnels/pharmaciens/medicaments/Pages/liste-medicaments.aspx
- INESSS, calendrier des mises à jour 2026 : https://www.inesss.qc.ca/en/themes/medicaments/manufacturer-information-centre/list-update-schedule-in-2022.html ; avis au ministre : https://www.inesss.qc.ca/en/themes/medicaments/drug-products-undergoing-evaluation-and-evaluated/notices-to-the-minister.html
- APP, cadre des génériques : https://www.pcpacanada.ca/generic-drug-framework ; communiqué du 11 juin 2026 : https://www.newswire.ca/news-releases/the-pan-canadian-pharmaceutical-alliance-and-the-canadian-generic-pharmaceutical-association-extend-agreement-on-pricing-initiative-for-generic-drugs-899641520.html
- Licence du gouvernement ouvert – Canada 2.0 : https://ouvert.canada.ca/fr/licence-du-gouvernement-ouvert-canada

**Consultées par les réviseurs et reprises sans nouvelle vérification (27-28 novembre 2026 ; voir `revision.md`, annexe, et `R1_exactitude.md`)**
- RSD codifié : https://laws-lois.justice.gc.ca/fra/reglements/DORS-2025-242/index.html ; Gazette : https://gazette.gc.ca/rp-pr/p2/2025/2025-12-17/html/sor-dors242-fra.html
- RAD (C.01A.004, C.01A.005, C.01.004, C.01.014.3, C.01.014.9, C.01.017, C.01.051) : https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/ ; DORS/2026-96 : https://gazette.gc.ca/rp-pr/p2/2026/2026-06-17/html/sor-dors96-fra.html
- DORS/2011-79 : https://laws-lois.justice.gc.ca/fra/reglements/DORS-2011-79/TexteComplet.html
- Ligne directrice sur le traitement administratif (s. 2.4.5) : https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/administrative-processing-human-disinfectant-drugs-2019/document.html
- Facturation, paiement et atténuation : https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/frais/examen-presentations-demandes-drogue/facturation-paiement-attenuation.html ; crédit pour normes non tenues : https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/frais/examen-presentations-demandes-drogue/credit-normes-rendement-non-respectees.html
- Droit de vendre : https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/financement-frais/frais-egard-medicaments-usage-humain-instruments-medicaux/droit-vendre-medicaments-financement-frais-medicaments-produits-sante.html
- Politique de licence du BSC : https://www.canada.ca/fr/sante-canada/services/preoccupations-liees-sante/substances-controlees-precurseurs-chimiques/substances-controlees/homologation-trousses-essai/licence-distributeur-drogues-substances-controlees.html ; politique de permis : https://www.canada.ca/fr/sante-canada/services/preoccupations-liees-sante/substances-controlees-precurseurs-chimiques/substances-controlees/demandes-permis-importations-exportation-drogues-substances-controlees-precurseurs.html ; politique de remise : https://www.canada.ca/fr/sante-canada/services/financement/recouvrement-couts-frais-service/licence-distributeur-politique-remise-non-respect-normes-service.html
- CS-GD-016 : https://www.canada.ca/fr/sante-canada/services/preoccupations-liees-sante/substances-controlees-precurseurs-chimiques/substances-controlees/conformite-surveillance/conformite-surveillance-substances-controlees/guide-inspection/lignes-directrices.html
- GUI-0127 : https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/establishment-licences/directives-guidance-documents-policies/management-applications-performance-drug-establishment-licences-0127/document.html ; FRM-0033 : https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/licences-etablissement/formulaires/instructions-licence-etablissement-produits-pharmaceutiques-0033.html
- Ligne directrice sur le RMB(AC) : https://www.canada.ca/content/dam/hc-sc/documents/services/drug-health-product-review-approval/drug-products/guidance-documents/pm-noc-regulations-guid-ld-eng.pdf
- Loi sur l'assurance médicaments : https://www.legisquebec.gouv.qc.ca/fr/document/lc/A-29.01 ; règl. A-29.01, r. 2 : https://www.legisquebec.gouv.qc.ca/fr/document/rc/A-29.01,%20r.%202
- Infolettre RAMQ 242 : https://www.ramq.gouv.qc.ca/SiteCollectionDocuments/professionnels/infolettres/2023/info242-23.pdf ; guide administratif : https://ramq.gouv.qc.ca/SiteCollectionDocuments/professionnels/medicaments/liste-med_2024-07/guide_administratif_liste_med.pdf
- INESSS, tarification : https://www.inesss.qc.ca/thematiques/medicaments/rendez-vous-des-fabricants/tarification.html ; avis aux fabricants du 13 juill. 2026 : https://www.inesss.qc.ca/fileadmin/doc/INESSS/Inscription_medicaments/Avis_fabricants/20260713_Notice_to_manufacturers_Updates_Procedures_Processes.pdf
- Fiches BDPP citées en [R1] B-4 : https://health-products.canada.ca/dpd-bdpp/info?lang=fre&code=<code>

**Documents internes (données initiales, non modifiés)** : `/home/claude/revision.md` (sections A et E, annexe) ; `/home/claude/timeline.json` ; `/home/claude/roi2/model_d.json`, `model_d.py`, `SPEC_refonte.md` ; `/home/claude/trousse_src/Trousse-Nabil-Biomed/README.md`, `NOTES-logique.md` ; `/home/claude/review2/R1_exactitude.md`, `R2_finances_calendrier.md` ; `/home/claude/pv_guide/modules/M0_socle.md` (brouillon, §1 à §3, pour l'alignement sur les services de M0).
