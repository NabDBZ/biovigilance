# M4 — Rappels, pénuries, plaintes qualité et incidents de substances désignées

> Propriétaire : Agent D. Dépend de : M0 (socle). Consommé par : M6 (transmissions), M7 (validation), M1 (cas d'effets indésirables issus des plaintes), M5 (statut des DIN).
> Date de référence : 28 novembre 2026. Toute exigence marquée `à confirmer` est livrée derrière un indicateur de configuration réglé sur la valeur la plus prudente (CLAUDE.md §7).

---

## 1. Objectif et périmètre

Gérer, de la réception à la clôture et avec preuve du respect des délais : (a) les plaintes qualité et l'enquête avec le concédant ou le fabricant ; (b) l'évaluation des risques sanitaires, la décision de rappel, la classification, la stratégie, les avis à Santé Canada (C.01.051), les communications, la réconciliation des retours, les vérifications d'efficacité, le rapport final ; (c) les pénuries, les cessations de vente et l'absence de vente pendant 12 mois (C.01.014.7 à C.01.014.93), avec prévision depuis les données d'approvisionnement ; (d) au titre du RSD : les incidents (pertes, vols, écarts d'inventaire, transactions douteuses), le rapport mensuel, le registre de destruction et les retours ; (e) un tableau de bord de conformité, alimenté par un import des stocks et des ventes de Biomed (fichier ou ERP).
**Hors périmètre :** la déclaration des cas d'effets indésirables (M1 : M4 crée seulement le lien) ; les licences, les permis d'importation et d'exportation et leurs déclarations de 15 jours (M5) ; le transport technique des transmissions (M6 : M4 prépare le contenu et la preuve) ; la gestion d'entrepôt (WMS) et la facturation (ERP de Biomed, source des données importées) ; les instruments médicaux.

---

## 2. Exigences réglementaires

Abréviations : **RAD** = *Règlement sur les aliments et drogues* (C.R.C., ch. 870) ; **RSD** = *Règlement sur les substances désignées* (DORS/2025-242, en vigueur le 1er oct. 2026) ; **LAD** = *Loi sur les aliments et drogues* ; **SC** = Santé Canada ; **BSC** = Bureau des substances contrôlées ; **HPS** = site désigné « Pénuries de produits de santé Canada ». Les URL complètes sont à la section 16 ; le code entre crochets (ex. [S1]) y renvoie.

### 2.1 Rappels (RAD, GUI-0039, POL-0016)

| REQ | Exigence (en clair) | Base | Délai ou fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M4-001 | Quand Biomed décide de rappeler une drogue, elle transmet **par écrit au ministre** : identification du produit, lots, dates de fabrication et de péremption, quantités fabriquées ou importées, vendues, exportées et encore en sa possession, évaluation du risque sanitaire, coordonnées des responsables, dates prévues et motifs du rappel. | RAD C.01.051(1) | **24 h** après la décision | [S1] | confirmé |
| REQ-M4-002 | Fournir une copie de chaque communiqué prévu **avant le lancement** du rappel. Après le lancement, fournir les communiqués additionnels **sur demande**, dans le délai fixé par le ministre. | RAD C.01.051(2) | Avant le lancement ; sur demande | [S1] | confirmé |
| REQ-M4-003 | Présenter le **plan d'action** (stratégie) du rappel et les mesures prévues pour éviter que la situation se reproduise. | RAD C.01.051(3) | **72 h** après la décision | [S1] | confirmé |
| REQ-M4-004 | Transmettre les **résultats** du rappel et les mesures prises ou à prendre pour éviter qu'il se reproduise. | RAD C.01.051(4) | **30 jours** après la fin du rappel | [S1] | confirmé |
| REQ-M4-005 | La partie responsable évalue le risque et attribue la classe : **type I** (conséquences graves ou décès raisonnablement probables), **type II** (conséquences temporaires, ou faible probabilité de conséquences graves), **type III** (aucune conséquence indésirable probable). SC peut réévaluer le risque et recommander des changements. | GUI-0039 ; POL-0016 | Dans l'avis initial (24 h) | [S2], [S5] | confirmé |
| REQ-M4-006 | Déclarer au moyen du formulaire **FRM-0356** (premier avis ou renseignements complémentaires ; champs repris au §10), envoyé à l'**Unité Est de la conformité des produits de santé** (Québec) : 1001, rue Saint-Laurent Ouest, Longueuil (Québec) J4K 1C7 ; **qoc-coq@hc-sc.gc.ca** ; 1-800-561-3350. Pour un risque élevé, SC encourage aussi un avis par téléphone ou par courriel. | GUI-0039 (Références) ; FRM-0356 | 24 h (REQ-M4-001) | [S3], [S4] | confirmé |
| REQ-M4-007 | Aviser les **clients directs**, en français et en anglais, avec : description du produit, type de risque, lots, motif, mesures demandées. Type I : **24 h** après l'avis à SC ; type II : **2 jours ouvrables** ; type III : **3 jours ouvrables**. Modèle de lettre « Rappel urgent de médicament » et formulaire de retour (annexe B). | GUI-0039 ; annexe B | 24 h / 2 j ouvr. / 3 j ouvr. | [S2], [S6] | confirmé |
| REQ-M4-008 | La stratégie précise : échéancier, mise à jour de SC, besoin de communication publique (surtout type I, parfois type II), vérifications d'efficacité, et **chaque niveau de distribution** touché (fabricant, importateur, distributeur, grossiste, détaillant, consommateur, échantillons remis aux professionnels). Si le niveau le plus bas (détaillants, hôpitaux, cliniques, pharmacies) est exclu, une **justification écrite** est exigée. | GUI-0039 | 72 h (REQ-M4-003) | [S2] | confirmé |
| REQ-M4-009 | La partie responsable réalise et **documente** les vérifications d'efficacité (dates, réponses, noms, moyens, formulaires retournés). Type I : il ne devrait rester **aucun non-répondant**. Rapports préliminaires **sur demande** : 5 jours ouvrables (type I), 10 (type II), 15 (type III). | GUI-0039 | Sur demande de SC | [S2] | confirmé |
| REQ-M4-010 | Le **rapport final** indique les quantités récupérées, détruites ou introuvables, la date de fin du rappel, la confirmation que tous les destinataires ont été informés, et un plan de mesures correctives fondé sur la cause fondamentale ; il comprend un **rapprochement final** des produits visés. | GUI-0039 ; POL-0016 | 30 jours (REQ-M4-004) | [S2], [S5] | confirmé |
| REQ-M4-011 | Évaluer la **nécessité médicale** de la drogue rappelée (11 rubriques de l'annexe A) et indiquer dans l'avis initial si le rappel **entraînera une pénurie**. | GUI-0039 annexe A ; FRM-0356 sect. 4 | Avis initial | [S7], [S4] | confirmé |
| REQ-M4-012 | Les produits rappelés et retournés sont **identifiés et entreposés séparément** dans un endroit sécurisé jusqu'à la décision sur leur sort ; une preuve de destruction (certificat) est disponible sur demande. | GUI-0039 | Continu | [S2] | confirmé |
| REQ-M4-013 | Tenir un **système permettant le rappel rapide et complet** de tout lot. Procédure écrite connue de tous, responsables désignés, rappel déclenchable **en tout temps**, évaluation de l'avancement à intervalles réguliers, rapport final ; **rappel simulé** possible si aucun rappel n'a eu lieu. | RAD C.02.012(1)a) ; GUI-0001, C.02.012, interp. 1 | Continu ; simulation (fréquence : `à confirmer`, annuelle par défaut) | [S8], [S9] | confirmé (fréquence à confirmer) |
| REQ-M4-014 | Tenir des **dossiers de vente** qui permettent de retirer le lot du marché (y compris les échantillons remis aux professionnels), et consigner que **tous les clients** qui ont reçu le lot rappelé **ont été avisés**. Conservation : **1 an après la date limite d'utilisation**. | RAD C.02.021, C.02.022 ; GUI-0001, C.02.020 interp. 9 | Continu | [S9] | confirmé |
| REQ-M4-015 | **Rappel ordonné** par le ministre (LAD, art. 21.3) : fournir les renseignements et respecter les délais de l'ordre ; avis écrit du début et de la fin du rappel dans les **24 h**. | LAD 21.3 ; GUI-0039 | 24 h | [S2], [S5] | confirmé |

### 2.2 Plaintes qualité, retours, lien avec la pharmacovigilance (RAD titre 2, GUI-0001)

| REQ | Exigence (en clair) | Base | Délai ou fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M4-016 | Sur réception d'une plainte ou d'un renseignement sur la qualité d'une drogue, ouvrir un **dossier** contenant les résultats de l'enquête et les mesures correctives, et indiquer le responsable du contrôle de la qualité saisi, son lieu de travail et la date d'acheminement. Conservation : **1 an après la date limite d'utilisation** du lot. | RAD C.02.023(1) et (2) | Continu | [S9] | confirmé |
| REQ-M4-017 | Examiner les plaintes selon des **procédures écrites** : consigner tous les détails initiaux, puis mener une enquête approfondie (étendue du défaut, évaluation des risques, communications, cause fondamentale, CAPA). Le responsable du contrôle de la qualité veille à l'enquête et aux mesures correctives. | GUI-0001, C.02.015 interp. 2, 6 et 6.1 | Continu | [S9] | confirmé |
| REQ-M4-018 | Une drogue **retournée** ne peut être remise en vente sans l'approbation du responsable du contrôle de la qualité, après une **évaluation écrite** (raison du retour, nature du produit, conditions d'entreposage et de transport, état, temps écoulé, risque de contrefaçon ou d'altération). Les produits finis retournés du marché sont **détruits par défaut**. | GUI-0001, C.02.014 interp. 2 et 4 | À chaque retour | [S9] | confirmé |
| REQ-M4-019 | Une plainte qui révèle une **réaction indésirable** est transmise à M1 sans délai. Le délai de déclaration d'une réaction grave (au Canada) ou grave et imprévue (à l'étranger) est de **15 jours** à partir de la réception ou de la prise de connaissance, selon la première date : le jour 0 de M1 est la date de réception de la plainte par Biomed. | RAD C.01.017 | Transfert à M1 : immédiat (paramètre interne : 1 jour ouvrable au plus) | [S10] | confirmé |

### 2.3 Pénuries, cessations, absence de vente (RAD C.01.014.7 à C.01.014.93, DORS/2026-96)

| REQ | Exigence (en clair) | Base | Délai ou fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M4-020 | En cas de pénurie ou de probabilité de pénurie, le fabricant titulaire du DIN **affiche sur le site Web désigné, en français et en anglais**, les renseignements a) à l) : nom et coordonnées ; DIN ; marque nominative et nom propre ; ingrédients médicinaux ; ATC (niveau 3, description, et niveau 4, code) ; concentration ; forme posologique ; quantité par emballage ; voie d'administration ; date réelle ou prévue du début ; date prévue de reprise (si prévisible) ; raison réelle ou prévue. | RAD C.01.014.9(1) (mod. DORS/2026-96, art. 5) | — | [S11], [S12] | confirmé |
| REQ-M4-021 | Pénurie prévue dans **plus de 6 mois** : afficher **au moins 6 mois avant** son début prévu. | C.01.014.9(2)a) | ≥ 6 mois avant | [S11] | confirmé |
| REQ-M4-022 | Pénurie prévue dans **6 mois ou moins** : afficher dans les **5 jours** suivant la prévision. | C.01.014.9(2)b) | 5 jours | [S11] | confirmé |
| REQ-M4-023 | Pénurie **non prévue** : afficher dans les **5 jours** suivant le constat. | C.01.014.9(2)c) | 5 jours | [S11] | confirmé |
| REQ-M4-024 | Afficher tout **changement** des renseignements dans les **2 jours** suivant le changement ou son constat (ex. la pénurie prévue débute ; nouvelle date de fin). | C.01.014.9(3) | 2 jours | [S11], [S12] | confirmé |
| REQ-M4-025 | Signaler la **fin** de la pénurie dans les **2 jours** suivant la date à laquelle Biomed peut de nouveau répondre à la demande. | C.01.014.9(4) | 2 jours | [S11] | confirmé |
| REQ-M4-026 | Une pénurie qui résulte d'une **décision de cesser la vente** suit le régime de la cessation, et non C.01.014.9. | C.01.014.9(5) | — | [S11] | confirmé |
| REQ-M4-027 | **Cessation de vente** : afficher, en français et en anglais, les renseignements a) à i) de C.01.014.9(1) + date et raison de la cessation ; **au moins 12 mois avant** si la cessation est dans plus de 12 mois, sinon dans les **5 jours** suivant la décision ; mises à jour dans les **5 jours**. | C.01.014.91(1) à (3) (DORS/2026-96 : préavis porté de 6 à 12 mois) | ≥ 12 mois / 5 j / 5 j | [S12], [S13] | confirmé |
| REQ-M4-028 | Après la cessation, transmettre **au ministre** : DIN, date de cessation, date limite d'utilisation la plus tardive et numéro de lot. L'affichage ne dispense pas de cet avis. | C.01.014.7(1) ; C.01.014.91(4) | **30 jours** après la cessation | [S13] | confirmé |
| REQ-M4-029 | **Absence de vente pendant 12 mois** : aviser le ministre par écrit. | C.01.014.71 | **30 jours** après la fin de la période | [S13], [S12] | confirmé |
| REQ-M4-030 | Le ministre peut demander des renseignements sur une pénurie (existence, cause, effets sur la santé, mesures d'atténuation) ; ils sont fournis selon les délais et les modalités qu'il fixe. | C.01.014.93 | Fixé par le ministre | [S13] | confirmé |
| REQ-M4-031 | Le site désigné est **healthproductshortages.ca** (« Pénuries de produits de santé Canada »), en service depuis le **18 janvier 2026**. Les comptes doivent réinitialiser leur mot de passe tous les **90 jours** ; l'API sert à l'**extraction** des données (aucun dépôt en lot annoncé). Courriel de l'Unité des pénuries : drug.shortages-penurie.de.medicament@hc-sc.gc.ca. Un représentant désigné peut afficher au nom du titulaire s'il a un compte. | Bulletin des licences d'établissement n° 193 ; page « Règlements et lignes directrices » ; GUI-0120 (ébauche) | 90 j (mot de passe) | [S14], [S15], [S16] | confirmé (représentant désigné : à confirmer, GUI-0120 est une ébauche) |
| REQ-M4-032 | Les délais de 5 et 2 jours sont des **jours civils** ; une pénurie commence le jour où le titulaire ne peut plus répondre à la demande. | GUI-0120 (ébauche, modifiée le 2026-07-31) ; page « Règlements et lignes directrices » | — | [S15], [S16] | à confirmer (ébauche) |

### 2.4 Québec : RAMQ, grossistes et établissements

| REQ | Exigence (en clair) | Base | Délai ou fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M4-033 | Sur demande du ministre, le fabricant fournit des renseignements sur ses **stocks et ses commandes en souffrance**. | *Loi sur l'assurance médicaments* (A-29.01), art. 60.0.6 | **24 h** après la demande | [S17] | confirmé |
| REQ-M4-034 | En cas de risque sérieux de rupture, le ministre peut suspendre les ententes d'approvisionnement préférentielles ; le fabricant doit alors **approvisionner tout pharmacien qui en fait la demande**. La Régie peut autoriser un médicament de substitution (art. 60.1). M4 doit pouvoir consigner ces avis et leurs effets. | A-29.01, art. 60.0.5 et 60.1 | Pendant l'avis | [S17] | confirmé |
| REQ-M4-035 | L'engagement du fabricant (annexe I du règlement A-29.01, r. 2) **ne contient aucune clause** sur l'avis d'une rupture, d'un retrait ou d'un rappel ; il prévoit un préavis de **60 jours** pour mettre fin à l'engagement et le maintien du prix garanti pendant la validité de la Liste. Le signalement d'une rupture à la RAMQ, tel qu'il est décrit sur son site, se fait par le pharmacien, par téléphone. Le mode d'avis des fabricants, l'effet d'une cessation sur l'engagement et les avis contractuels aux grossistes et au CAG (hôpitaux) sont **à confirmer**. Par prudence, M4 prévoit un avis à la RAMQ et aux clients pour toute pénurie, cessation ou rappel touchant un DIN inscrit. | A-29.01, r. 2, annexe I, par. 1 et 7 ; page RAMQ « Nous informer d'une rupture de stock » | Préavis de 60 j (fin de l'engagement) | [S18], [S19] | à confirmer |

### 2.5 Substances désignées (RSD, CS-GD-016)

| REQ | Exigence (en clair) | Base | Délai ou fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M4-040 | **Vol** de substance désignée : rapport à un **corps policier**. | RSD 68(2)b)(i) | **24 h** après la prise de connaissance | [S20], [S22] | confirmé |
| REQ-M4-041 | **Vol** : rapport écrit de confirmation au **ministre**. | RSD 68(2)b)(ii) | **72 h** après la prise de connaissance | [S20], [S22] | confirmé |
| REQ-M4-042 | **Perte inexpliquée** : rapport écrit au ministre. | RSD 68(2)a) | **72 h** après la prise de connaissance | [S20], [S22] | confirmé |
| REQ-M4-043 | Le **mandataire** (ex. 3PL, transporteur) avise **immédiatement** Biomed d'une perte ou d'un vol. | RSD 68(1) | Immédiat | [S20] | confirmé |
| REQ-M4-044 | Perte ou vol d'une **licence ou d'un permis** : rapport écrit au ministre (licences : cds-sdc@hc-sc.gc.ca ; permis : permitspermis@hc-sc.gc.ca, selon CS-GD-016). | RSD art. 67 | **72 h** | [S20], [S22] | confirmé (adresses : à confirmer, cf. revision.md E-1) |
| REQ-M4-045 | **Transaction douteuse** (soupçon raisonnable de détournement) : rapport détaillé au ministre (Section de la conformité nationale, compliance-conformite@hc-sc.gc.ca) ; ne pas faire la transaction ; ne pas révéler le rapport au client ; conserver l'enquête 2 ans. | RSD 69(1) et (3) ; CS-GD-016 | **72 h** | [S20], [S22] | confirmé |
| REQ-M4-046 | **Perte explicable** : consigner la date de connaissance, la substance ou le produit, la quantité et l'explication ; ne pas la déclarer séparément, mais l'inclure dans le rapport mensuel. Les **seuils** de perte explicable sont établis, justifiés par des données et documentés. | RSD art. 83 et 85(1)d) ; CS-GD-016 | Continu ; mensuel | [S21], [S22] | confirmé |
| REQ-M4-047 | Tout **écart d'inventaire** fait l'objet d'une enquête interne (comparer l'inventaire théorique et l'inventaire physique) ; l'écart au-delà du seuil normal est traité comme une perte inexpliquée (72 h) ; le rapport d'enquête est conservé **2 ans**. | CS-GD-016 | 72 h si inexpliqué | [S22] | confirmé |
| REQ-M4-048 | Canal de déclaration des pertes et vols : **Portail des services électroniques des substances désignées** (recommandé ; seule la « personne officielle » peut soumettre ; aucune pièce jointe ; modification après l'examen par SC), ou **formulaire PDF** « Formulaire de déclaration de la perte ou du vol » envoyé à **ocs.reporting-rapporter.bsc@hc-sc.gc.ca**. Ne jamais inscrire de renseignements personnels de patients. | Page « Perte ou vol » (mod. 2026-06-19) ; CS-GD-016 | — | [S23], [S22] | confirmé |
| REQ-M4-049 | **Perte en transit** : déclarée par le **distributeur expéditeur** si la livraison n'est pas terminée, avec sa propre enquête interne. | CS-GD-016 | 72 h / 24 h | [S22] | confirmé |
| REQ-M4-050 | **Rapport mensuel** au ministre sur les substances des annexes 1 à 4 et leurs mélanges ou produits finis **reçus, produits, vendus, importés, exportés, détruits ou utilisés** pendant le mois, l'**inventaire physique** de fin de mois et les **pertes explicables**. | RSD 85(1)a) à d) | **15 jours** après la fin du mois | [S21] | confirmé |
| REQ-M4-051 | Utiliser le **modèle de la Section de surveillance nationale** (envoyé en janvier ou dans le mois suivant l'obtention de la licence) ; rapport **« néant »** (page couverture seulement) s'il n'y a aucune activité ; envoi à **ocscontrolleddrugsreport-rapportsustancescontrolleesbsc@hc-sc.gc.ca** ; rapprochement mensuel et annuel ; en cas d'écart, enquêter et **soumettre de nouveau** un rapport révisé. Les pertes inexpliquées et les vols n'y figurent pas (déclarés selon l'art. 68). | CS-GD-016 ; revision.md C-10 | Le 15 du mois suivant | [S22] | confirmé (format du modèle : à confirmer) |
| REQ-M4-052 | **Inventaire physique à la fin de chaque mois** (dernier jour, ou avant les transactions du mois suivant), par **dénombrement réel ou pesée**, et non à partir du stock théorique ; registre signé et daté. Les réceptions sont comptées et ajoutées à l'inventaire le jour même, ou dans les **24 h** si le volume l'exige. | CS-GD-016 | Mensuel ; 24 h | [S22] | confirmé |
| REQ-M4-053 | **Rapport final** quand la licence expire sans renouvellement ou est révoquée, avec l'inventaire physique à cette date. | RSD 85(2) | **3 mois** | [S21] | confirmé |
| REQ-M4-054 | **Registres** : commande et réception (75), vente (76), entreposage (78), commandes écrites (79), livraison et transport (80), importation et exportation (81-82), pertes explicables (83), destruction (84) ; méthode de consignation vérifiable **en tout temps** (86) ; conservation **2 ans** (87) ; accessibles **à l'installation** visée par la licence, ou au Canada pour un ancien titulaire (88) ; documents complets, lisibles, indélébiles (89) ; fournis au ministre sur demande (90). | RSD art. 75 à 90 | 2 ans | [S20], [S21] | confirmé |
| REQ-M4-055 | **Destruction** : autorisation préalable du ministre ; demande (adresse, n° de licence, date prévue, méthode, quantités, etc.) **signée** et accompagnée d'une attestation ; selon CS-GD-016 : inventaire, valeur marchande, DIN, attestation du **RQ ou d'un RQS**, envoi à **destructions@hc-sc.gc.ca**. | RSD art. 71 à 74 ; CS-GD-016 | Avant toute destruction | [S20], [S22] | confirmé |
| REQ-M4-056 | Destruction **à l'installation** : méthode conforme aux lois environnementales ; **2 témoins** qualifiés qui travaillent pour Biomed, dont au moins un **RP, RQ ou RQS** ; **déclaration commune** signée et datée (nom et titre en lettres moulées, adresse, date, méthode, substance et quantité). | RSD art. 71 ; CS-GD-016 | À chaque destruction | [S20], [S22] | confirmé |
| REQ-M4-057 | Destruction **hors de l'installation** : entreprise spécialisée (ou vente à un distributeur autorisé spécialisé en destruction), transport sécurisé, **présence du RQ ou d'un RQS**, déclaration fournie immédiatement ; Biomed demeure responsable jusqu'à la destruction complète. | RSD art. 72 ; CS-GD-016 | Déclaration : immédiate | [S20], [S22] | confirmé |
| REQ-M4-058 | Consigner chaque destruction (personnes présentes, adresse, date, méthode, substances et quantités) et la déclarer dans le rapport mensuel. Conserver la déclaration **2 ans**. | RSD 84 et 85(1)a) ; CS-GD-016 | Continu | [S21], [S22] | confirmé |
| REQ-M4-059 | **Retour d'un pharmacien** : il peut vendre ou fournir la substance au **distributeur autorisé qui la lui a vendue**, après avoir reçu de ce distributeur une **commande écrite signée et datée** (coordonnées des deux parties, date, substance ou produit fini et quantité, mention s'il s'agit d'une destruction). Retour d'un **autre distributeur** : commande écrite de Biomed (art. 56). Retour d'un **hôpital** ou d'un **praticien** : disposition non vérifiée (art. 128 et 158). | RSD art. 92(1) et (3) ; art. 56 ; CS-GD-016 | Avant chaque retour | [S24], [S25], [S22] | confirmé (pharmacien, distributeur) ; à confirmer (hôpital, praticien) |
| REQ-M4-060 | Les **retours à un fournisseur** (concédant, autre distributeur) sont consignés comme des ventes ou fournitures (art. 76) ; les retours, les substances à détruire et les échantillons conservés figurent dans l'**inventaire perpétuel** et dans le rapport mensuel. | RSD art. 76 ; CS-GD-016 | Continu | [S25], [S22] | confirmé |
| REQ-M4-061 | **Ventes** seulement aux personnes permises (autre distributeur autorisé, pharmacien, praticien, hôpital, personne exemptée, ministre, laboratoire public : art. 50) et seulement sur **commande écrite signée et datée** reçue au préalable (art. 56 à 62) ; ventes multiples sur 6 mois (63) ; vérification du nom, du titre et de la signature (64). M4 **contrôle a posteriori** les ventes importées. | RSD art. 50, 56 à 64 | À chaque vente | [S25] | confirmé |
| REQ-M4-062 | Aucune opération à l'installation sans la **présence du RQ ou d'un RQS** (réception d'un retour, destruction, inventaire). | RSD art. 53 | Continu | [S25] | confirmé |
| REQ-M4-063 | **Transport** d'un retour ou d'un envoi à destruction : contenant discret, scellé et inviolable, mesures de sécurité raisonnables, suivi jusqu'à la réception. | RSD art. 65 | À chaque envoi | [S25] | confirmé |

### 2.6 Exigences transverses

| REQ | Exigence (en clair) | Base | Délai ou fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M4-070 | Les renseignements personnels (déclarant d'une plainte, patient, coordonnées individuelles) sont chiffrés, masqués et exclus des journaux et des déclarations de perte ou de vol. | Loi 25 ; LPRPDE ; page « Perte ou vol » | Continu | [S23] | confirmé |
| REQ-M4-071 | Conservation : au moins le plus long de « 1 an après la DLU » (BPF : distribution, plaintes) et de « 2 ans » (RSD). **Aucune purge automatique** dans M4 ; la purge relève de la procédure de M7. | RAD C.02.021 à C.02.023 ; RSD art. 87 | — | [S9], [S21] | confirmé (politique de Biomed : à confirmer par M7) |

---

## 3. Processus métier

### 3.1 Étapes

**A. Plainte qualité**
1. Réception (formulaire web interne, courriel, téléphone, grossiste, concédant). **Jour 0 = `received_at`** (premier contact chez Biomed, y compris chez un mandataire). Numéro `BIO-PQ-AAAA-NNNNNN`.
2. Triage (1 jour ouvrable au plus, paramètre SOP) : catégorie ; **réaction indésirable ?** → événement `supply.complaint.adverse_event_detected` et création du cas dans M1 avec le même jour 0 (REQ-M4-019) ; **substance désignée et soupçon de vol, de manipulation ou de contrefaçon ?** → ouverture d'un incident RSD lié (§3.1 E) ; **défaut critique** → évaluation des risques sanitaires immédiate (B).
3. Enquête : avis au concédant ou au fabricant selon l'entente qualité (délai contractuel enregistré par partenaire), demande d'échantillon, revue des dossiers de lot, plaintes similaires (tendance par lot et par DIN).
4. Réponse du concédant, cause fondamentale, CAPA, approbation du responsable AQ (signature `approved`), réponse au plaignant, clôture.

**B. Évaluation des risques sanitaires (ERS)** — sources : plainte, écart, avis du concédant, demande de SC, mesure étrangère (M2).
1. Description du danger, population exposée, probabilité, gravité, quantités sur le marché (depuis l'import).
2. Proposition de classe I, II ou III ou « pas de rappel » (REQ-M4-005), nécessité médicale (11 rubriques de l'annexe A) et risque de pénurie (REQ-M4-011).
3. Revue médicale (`medical_reviewer`), décision signée par le responsable AQ. **La signature de la décision de rappel fixe le jour 0 du rappel (`decision_at`)**.

**C. Rappel**
1. Décision → planification automatique des échéances 24 h, 72 h, avis aux clients et prélancement (§6).
2. Biomed prépare le FRM-0356 (prérempli depuis l'ERS, les lots et l'import) et l'envoie par M6 à qoc-coq@hc-sc.gc.ca ; appel téléphonique consigné pour un type I (REQ-M4-006).
3. Elle prépare la stratégie (niveaux, justification si le niveau détaillant est exclu, communication publique, vérifications d'efficacité) et l'envoie dans les 72 h (REQ-M4-003, -008).
4. Elle génère la **liste des destinataires** à partir des ventes importées (clients, lots, quantités, période ; échantillons ; produits en transit) (REQ-M4-014).
5. Elle envoie à SC la copie des communications (lettre de rappel FR/EN, formulaire de retour, avis à la RAMQ, communiqué public au besoin). **Le lancement est bloqué tant que cette copie n'est pas transmise** (REQ-M4-002).
6. Lancement : envoi aux destinataires dans le délai de la classe (REQ-M4-007), accusés de réception, relances des non-répondants.
7. Retours : autorisation (pour une substance désignée : commande écrite de Biomed, REQ-M4-059), réception en présence du RQ ou d'un RQS, quarantaine séparée (REQ-M4-012), réconciliation par lot (distribué / retourné / détruit / introuvable).
8. Vérifications d'efficacité, rapports préliminaires sur demande de SC (REQ-M4-009).
9. Fin du rappel (`ended_at`) : critères atteints (type I : zéro non-répondant ou dérogation signée) → échéance de 30 jours du rapport final (REQ-M4-004, -010).
10. Destruction des produits récupérés (F) ; clôture AQ après la CAPA.

**D. Pénurie et cessation**
1. Imports quotidiens : stocks, ventes, commandes en souffrance, prévisions d'approvisionnement du concédant → calcul de couverture par DIN (§11.3).
2. **Signal** quand la date de rupture projetée < horizon (26 semaines) ou quand un avis du concédant annonce une rupture → tâche au responsable des affaires réglementaires.
3. Confirmation (ou rejet justifié et audité). **Jour 0 = date du signal** par défaut (indicateur `m4.shortage.day0FromSignal = true`, valeur prudente), sinon date de confirmation.
4. Choix automatique de la règle (> 6 mois, ≤ 6 mois, non prévue) ; préparation des champs a) à l) en FR et en EN ; affichage sur HPS (mode manuel avec preuve : n° de déclaration HPS, capture horodatée) ; avis aux grossistes, aux hôpitaux (CAG) et à la RAMQ (REQ-M4-035).
5. Mises à jour (2 jours) : début réel, nouvelle date de fin, raison ; fin (2 jours).
6. Cessation : décision signée → règle de 12 mois ou de 5 jours → mises à jour (5 jours) → date effective → avis au ministre (30 jours, C.01.014.7) → statut du DIN signalé à M5.
7. Absence de vente : surveillance de la dernière vente par DIN ; alerte à 10 mois ; à 12 mois, échéance de 30 jours (C.01.014.71).
8. Demande du ministre (C.01.014.93) ou de la RAMQ (24 h, art. 60.0.6) : échéance saisie à la réception, réponse générée depuis les données de stocks.

**E. Incident RSD**
1. Détection (inventaire, réception, mandataire, transport, client, plainte). **Jour 0 = `knowledge_at`**, horodatage à la minute, obligatoire ; il ne peut pas être postérieur à la création de l'enregistrement. Si le mandataire a découvert l'incident plus tôt, le jour 0 est la découverte par le mandataire (indicateur `m4.rsd.day0FromAgentDiscovery = true`, à confirmer).
2. Qualification : vol, perte inexpliquée, perte explicable, écart d'inventaire, perte en transit, perte de licence ou de permis, transaction douteuse. Tant que la nature n'est pas établie, **les échéances 24 h et 72 h courent** (indicateur `m4.rsd.treatUndeterminedAsTheft = true` : la règle de la police de 24 h est programmée jusqu'à la qualification).
3. Vol : rapport à la police (n° de dossier, service, agent, heure) ; rapport au ministre (portail SSCP ou PDF par courriel) ; preuve jointe.
4. Enquête interne, rapprochement, CAPA ; modification de la déclaration si le produit est retrouvé (après l'examen par SC).
5. Perte explicable (sous le seuil documenté) : consignation (art. 83), inclusion au rapport mensuel.
6. **Frontière M1 ↔ M4 (INT-05, `04_registres_transverses.md` §1)** : M1 ne déclare jamais un vol, une perte ou un détournement. À la réception de `icsr.case.special_situation_flagged` portant `diversion`, `theft`, `loss` ou `counterfeit` sur une substance désignée, M4 crée immédiatement un incident `detected` (type `undetermined`) avec `knowledge_at = intakeReceivedAt` (connaissance par Biomed ou son mandataire), lie le cas ou l'intake M1 (`sourceRef`) et émet `supply.rsd_incident.detected` (accusé attendu par la règle `M1_RSD_ALERT_TO_M4`). Les échéances 24 h et 72 h courent dès cette création. Le `qp_rsd` qualifie : si l'événement ne vise aucun stock de Biomed ni de son mandataire (ex. vol chez un pharmacien, qui déclare lui-même), il clôt l'incident `not_applicable` avec justification signée ; les échéances passent alors à `waived` (signature `approved` du `qp_rsd`). `icsr.case.quality_issue_flagged` crée de même une plainte qualité `received` liée au cas.

**F. Rapport mensuel, inventaire, destruction, retours RSD**
1. Le dernier jour du mois : tâche d'inventaire physique (dénombrement, deux signataires, RQ ou RQS présent).
2. Import de clôture du mois (`period_closed = true`) → génération du brouillon : solde d'ouverture + mouvements = théorique ; comparaison avec le physique ; écarts → incidents.
3. Revue, signature du RQ (`authored` + `submitted`), envoi par M6 avant le 15 ; rapport « néant » s'il n'y a aucune activité ; resoumission versionnée si un écart est découvert plus tard.
4. Destruction : lot en attente → demande signée par le RQ ou un RQS → envoi à destructions@ → autorisation → exécution (témoins) → déclaration commune signée → registre et rapport mensuel.
5. Retours RSD : demande du client → **commande écrite de Biomed** (art. 92(3) ou 56) signée → transport (art. 65) → réception comptée le jour même (24 h au plus) → quarantaine → décision AQ → remise en stock ou destruction.

### 3.2 Machines à états

**Plainte (`M4Complaint.status`)**

| État | Événement | État suivant | Rôle autorisé | Contrôle |
|---|---|---|---|---|
| `received` | triage | `triaged` | `qa`, `pv_specialist` | Catégorie, drapeaux EI/RSD/critique obligatoires |
| `triaged` | ouverture de l'enquête | `investigating` | `qa` | Si EI = vrai : `m1_case_id` présent ou événement émis |
| `investigating` | réponse du concédant | `licensor_responded` | `qa` | Pièce jointe obligatoire |
| `investigating`, `licensor_responded` | ERS demandée | `under_hha` | `qa` | ERS liée créée |
| `licensor_responded`, `under_hha` | CAPA définie | `capa` | `qa` | Cause fondamentale saisie |
| `capa` | approbation AQ | `closed` | `qa` (responsable AQ) | Signature `approved` ; réponse au plaignant consignée |
| tout état sauf `closed` | annulation (doublon) | `cancelled` | `qa` | Raison + audit ; jamais de suppression |

**Rappel (`M4Recall.status`)**

```mermaid
stateDiagram-v2
  [*] --> decided: ERS signée (décision = rappel)
  decided --> hc_notified: FRM-0356 initial transmis (≤ 24 h)
  hc_notified --> ready_to_launch: stratégie transmise (≤ 72 h) ET copie des communications transmise
  ready_to_launch --> in_progress: lancement (avis aux clients)
  in_progress --> ended: critères de fin atteints
  ended --> final_report_submitted: rapport final transmis (≤ 30 j)
  final_report_submitted --> closed: clôture AQ (CAPA liée)
  decided --> cancelled: annulation justifiée (SC avisé)
  hc_notified --> cancelled: annulation justifiée (SC avisé)
```

| État | Événement | État suivant | Rôle autorisé | Contrôle |
|---|---|---|---|---|
| — | signature de l'ERS (décision = rappel) | `decided` | `qa` (responsable AQ) | Classe proposée, lots, nécessité médicale, risque de pénurie renseignés ; échéances programmées |
| `decided` | transmission du FRM-0356 initial | `hc_notified` | `qa`, `regulatory_affairs` | `Submission` M6 `sent`, horodatée |
| `hc_notified` | stratégie + copie des communications transmises | `ready_to_launch` | `qa` | Deux `M4RecallHcReport` (`strategy_72h`, `comms_prelaunch`) envoyés ; justification si le niveau détaillant est exclu |
| `ready_to_launch` | lancement | `in_progress` | `qa` | **Bloqué** sans `comms_prelaunch` envoyé (REQ-M4-002) ; liste des destinataires gelée (version signée) |
| `in_progress` | fin du rappel | `ended` | `qa` (responsable AQ) | Type I : 0 non-répondant, sinon dérogation signée ; réconciliation calculée |
| `ended` | rapport final transmis | `final_report_submitted` | `qa`, `regulatory_affairs` | Champs de REQ-M4-010 complets |
| `final_report_submitted` | clôture | `closed` | `qa` (responsable AQ) | CAPA liée ; produits récupérés détruits ou en destruction planifiée |
| `decided`, `hc_notified` | annulation | `cancelled` | `qa` (responsable AQ) | Avis complémentaire à SC (FRM-0356 « renseignements complémentaires ») |

Rappel **ordonné** (`ordered_by_minister = true`) : mêmes états, plus les échéances `M4_RECALL_ORDERED_START_24H` et `M4_RECALL_ORDERED_END_24H`.

**Pénurie (`M4Shortage.status`)**

| État | Événement | État suivant | Rôle autorisé | Contrôle |
|---|---|---|---|---|
| — | signal calculé ou avis du concédant | `signal` | système | Jour 0 provisoire = `signal_at` |
| `signal` | confirmation | `confirmed` | `regulatory_affairs` | Règle choisie automatiquement (§6) |
| `signal` | rejet | `dismissed` | `regulatory_affairs` + `qa` | Justification signée (`reviewed`), audit |
| `confirmed` | affichage HPS | `posted_anticipated` ou `posted_actual` | `regulatory_affairs` | N° HPS + preuve ; champs a) à l) FR et EN complets |
| `posted_anticipated` | début réel | `posted_actual` | `regulatory_affairs` | Mise à jour ≤ 2 j |
| `posted_*` | changement | (même état) | `regulatory_affairs` | `M4ShortageUpdate` ≤ 2 j |
| `posted_anticipated` | pénurie évitée | `avoided` | `regulatory_affairs` | Mise à jour HPS ≤ 2 j |
| `posted_actual` | capacité de répondre à la demande | `resolved` | `regulatory_affairs` | Mise à jour HPS ≤ 2 j |
| `confirmed` | requalification en cessation | `converted_to_discontinuation` | `regulatory_affairs` | C.01.014.9(5) ; une cessation est créée |

**Cessation (`M4Discontinuation.status`)** : `decided` → (affichage HPS) `posted` → (date atteinte) `effective` → (avis au ministre ≤ 30 j) `minister_notified` → `closed`. Annulation avant la date effective : `withdrawn` (mise à jour HPS ≤ 5 j).

**Incident RSD (`M4RsdIncident.status`)**

| État | Événement | État suivant | Rôle autorisé | Contrôle |
|---|---|---|---|---|
| — | création | `detected` | `qp_rsd`, `qa` | `knowledge_at` obligatoire ; échéances programmées immédiatement |
| `detected` | qualification | `qualified` | `qp_rsd` | Type ; si perte « explicable » : sous le seuil documenté, sinon refus |
| `qualified` (vol) | rapport à la police | `police_reported` | `qp_rsd` | N° de dossier, service, heure |
| `qualified` (inexpliquée, transaction douteuse, licence), `police_reported` | rapport au ministre | `hc_reported` | `qp_rsd` (personne officielle du portail) | Preuve de soumission ; aucun PII |
| `qualified` (explicable) | consignation | `recorded` | `qp_rsd` | Écriture au registre (art. 83) |
| `hc_reported`, `recorded` | enquête terminée | `investigated` | `qp_rsd`, `qa` | Cause, CAPA |
| `investigated` | clôture | `closed` | `qp_rsd` | Signature `approved` |
| `detected`, `qualified` | aucun stock de Biomed ni de son mandataire n'est visé (alerte M1, INT-05) | `not_applicable` | `qp_rsd` | Justification signée `approved` ; échéances 24/72 h `waived` ; lien vers le cas M1 conservé |
| `hc_reported`, `investigated` | modification après l'examen par SC | `amendment_submitted` → `investigated` | `qp_rsd` | Explication détaillée |

**Rapport mensuel RSD (`M4RsdMonthlyReport.status`)** : `scheduled` → (import de clôture accepté) `draft_generated` → (écarts) `reconciling` → `ready_for_signature` → (signature du RQ) `signed` → (M6) `submitted` ; `submitted` → (écart découvert) `revision_required` → nouvelle version `resubmitted`. Contrôle : impossible de passer à `ready_for_signature` si un écart > 0 n'est ni expliqué (perte explicable) ni rattaché à un incident.

**Destruction (`M4Destruction.status`)** : `planned` → `request_drafted` → (signature du RQ ou d'un RQS) `request_signed` → (M6) `request_sent` → `authorized` | `refused` → `scheduled` → `performed` → (déclaration commune signée par l'exécutant et les témoins) `declaration_signed` → `recorded` (registre + rapport mensuel). Contrôles : `performed` interdit sans autorisation ; deux témoins distincts, dont au moins une personne ayant une désignation active `PersonRegulatoryRole` ∈ {rp, qp, aqp} (sur place) ; présence du RQ ou d'un RQS (hors site).

**Retour (`M4Return.status`)** : `requested` → (RA ; pour une substance désignée, commande écrite signée par Biomed) `authorized` → `in_transit` → (dénombrement, RQ ou RQS présent pour une substance désignée) `received` → `quarantined` → (évaluation écrite AQ) `qa_decided` → `restocked` | `pending_destruction` | `returned_to_licensor` → (`pending_destruction` → destruction liée `recorded`) `closed`. Par défaut, un retour du marché est dirigé vers `pending_destruction` (REQ-M4-018).

---

## 4. Rôles et permissions

Légende : **C** créer, **L** lire, **M** modifier, **S** signer (signification entre parenthèses), **T** transmettre (via M6), **—** aucun accès. `read_only_auditor` : lecture de tout, y compris le journal d'audit, sans PII démasqué.

| Action | admin_system | pv_head | pv_specialist | qp_rsd | qa | regulatory_affairs | medical_reviewer | read_only_auditor |
|---|---|---|---|---|---|---|---|---|
| Plainte : créer, trier | — | C/L/M | C/L/M | C/L | C/L/M | L | L | L |
| Plainte : approuver la clôture | — | L | L | L | S (approved) | L | L | L |
| Démasquer le PII d'un plaignant | — | L | L | — | L | — | L | — |
| ERS : rédiger | — | L | L | L | C/M/S (authored) | L | C/M | L |
| ERS : revue médicale | — | S (reviewed) | — | — | L | — | S (reviewed) | L |
| Décision de rappel | — | L | L | L | S (approved) | L | L | L |
| Rappel : FRM-0356, stratégie, communications | — | L | L | L | C/M/S/T | C/M/T | L | L |
| Rappel : lancer, terminer, clôturer | — | L | — | L | M/S | L | — | L |
| Rappel : dérogation (non-répondants type I) | — | S (reviewed) | — | — | S (approved) | — | — | L |
| Destinataires, accusés, relances | — | L | L | L | C/M | C/M | — | L |
| Pénurie, cessation : confirmer, rejeter un signal | — | L | — | L | S (reviewed, rejet) | C/M/S | — | L |
| Pénurie, cessation : déclarer à HPS (preuve) | — | L | — | L | L | C/M/T | — | L |
| Décision de cessation | — | L | — | L | L | S (authored) ; approbation du dirigeant hors système (à confirmer) | — | L |
| Réponse au ministre ou à la RAMQ (stocks) | — | L | — | L | L | C/M/T | — | L |
| Incident RSD : créer | — | — | — | C | C | — | — | L |
| Incident RSD : qualifier, déclarer (police, ministre) | — | — | — | C/M/S/T | L | L | — | L |
| Seuils de perte explicable | — | — | — | C/S (authored) | S (approved) | — | — | L |
| Inventaire physique : saisir, signer | — | — | — | C/S | S (reviewed, 2e signataire) | — | — | L |
| Rapport mensuel : générer, rapprocher | — | — | — | C/M | L | L | — | L |
| Rapport mensuel : signer, transmettre | — | — | — | S (authored, submitted)/T | L | — | — | L |
| Destruction : demande | — | — | — | C/S (authored)/T | L | — | — | L |
| Destruction : témoin, déclaration | — | — | — | S (`witnessed`) | S (`witnessed` si `Person` qualifiée) | — | — | L |
| Retour : autoriser, commande écrite RSD | — | — | — | C/S | C/M | — | — | L |
| Retour : décision de disposition | — | — | — | L | S (approved) | — | — | L |
| Import : téléverser, accepter un lot | M (comptes de service) | — | — | L/M (accepter : stocks RSD) | L/M | L/M (accepter : ventes, prévisions) | — | L |
| Paramètres (seuils, horizon, indicateurs) | M (technique) | — | — | M (RSD) | M (qualité) | M (pénuries) | — | L |
| Tableau de bord | — | L | L | L | L | L | L | L |

Contrôles supplémentaires : (1) la signature RSD exige une désignation active `PersonRegulatoryRole` ∈ {qp, aqp} pour le rapport mensuel, la demande de destruction et la commande écrite de retour ; (2) un témoin de destruction ne peut pas être l'exécutant ; les deux témoins sont des personnes distinctes ; (3) séparation des tâches : celui qui saisit l'inventaire physique ne peut pas être le seul signataire du rapprochement.

---

## 5. Modèle de données du module

**Organisation des fichiers.** Schéma Prisma multifichier (`prismaSchemaFolder`) : `packages/db/schema/m4/` contient `m4_imports.prisma`, `m4_complaints.prisma`, `m4_recalls.prisma`, `m4_shortages.prisma`, `m4_rsd.prisma`, `m4_returns.prisma`. Chaque lot possède son fichier et sa migration (§14).
**Références au socle.** Prisma exige une relation inverse dans `core.prisma`, que M4 ne peut pas modifier. Les références vers `ProductPresentation`, `Partner`, `Organization`, `Substance`, `Person`, `User`, `DocumentVersion`, `Deadline`, `Submission`, `Attachment`, `RegulatoryAuthorization` sont donc des colonnes `String @db.Uuid` suffixées `_id`, avec une **contrainte FK ajoutée en SQL** dans la migration M4 (aucune table de M0 n'est modifiée). Décision M4-00 (04 §1) : M0 n'ajoute pas de relations inverses en v0.x ; ce patron (colonne `…_id` + FK SQL dans la migration du module) est la règle pour tous les modules.
**Installation RSD.** La licence RSD est délivrée par installation : `facility_licence_id` → `RegulatoryAuthorization` (`type = rsd_dealer_licence`).
**Conventions.** `id String @id @default(uuid(7)) @db.Uuid` ; horodatages `@db.Timestamptz(6)` ; `deleted_at`, `deleted_reason` sur toutes les tables réglementées (suppression logique) ; `/// PII` = chiffré au repos (pgcrypto), masqué par défaut ; quantités en **unités** (`Int`) et en **quantité de base** (`Decimal(18,6)`, mg de substance) quand c'est pertinent pour le RSD.

```prisma
// ---------- m4_imports.prisma (lot M4-03) ----------
enum M4ImportKind { inventory_snapshot stock_movements sales customers licensor_supply demand_forecast backorders }
enum M4ImportSource { erp_api sftp_file manual_upload }
enum M4ImportStatus { received validating rejected accepted superseded }

model M4ImportBatch {
  id              String         @id @default(uuid(7)) @db.Uuid
  kind            M4ImportKind
  source          M4ImportSource
  schemaVersion   String         @map("schema_version")       // ex. "m4-import/1.0"
  fileRef         String?        @map("file_ref")             // objet S3 (WORM après acceptation)
  sha256          String         @unique
  periodStart     DateTime       @map("period_start") @db.Timestamptz(6)
  periodEnd       DateTime       @map("period_end") @db.Timestamptz(6)
  periodClosed    Boolean        @default(false) @map("period_closed") // fichier de clôture de mois
  facilityLicenceId String?      @map("facility_licence_id") @db.Uuid // FK RegulatoryAuthorization
  rowCount        Int            @map("row_count")
  errorCount      Int            @default(0) @map("error_count")
  warningCount    Int            @default(0) @map("warning_count")
  status          M4ImportStatus @default(received)
  submittedById   String         @map("submitted_by_id") @db.Uuid   // FK User (compte de service possible)
  acceptedById    String?        @map("accepted_by_id") @db.Uuid
  acceptedAt      DateTime?      @map("accepted_at") @db.Timestamptz(6)
  supersedesId    String?        @map("supersedes_id") @db.Uuid
  receivedAt      DateTime       @default(now()) @map("received_at") @db.Timestamptz(6)
  errors          M4ImportError[]
  @@index([kind, periodEnd])
  @@map("m4_import_batch")
}

model M4ImportError {
  id        String        @id @default(uuid(7)) @db.Uuid
  batchId   String        @map("batch_id") @db.Uuid
  batch     M4ImportBatch @relation(fields: [batchId], references: [id])
  rowNumber Int           @map("row_number")
  field     String?
  code      String        // ex. E_UNKNOWN_DIN, E_NEGATIVE_QTY, W_MISSING_WRITTEN_ORDER
  severity  String        // blocking | warning
  message   String        // sans PII
  @@map("m4_import_error")
}

enum M4CustomerType { wholesaler licensed_dealer pharmacy hospital practitioner exempted_person minister public_lab licensor other }

model M4Customer {
  id                       String         @id @default(uuid(7)) @db.Uuid
  externalId               String         @unique @map("external_id")   // n° client ERP
  type                     M4CustomerType
  legalName                String         @map("legal_name")
  address                  String
  province                 String         @db.Char(2)
  rsdLicenceNumber         String?        @map("rsd_licence_number")      // distributeur autorisé
  professionalLicenceNo    String?        @map("professional_licence_no") // OPQ, CMQ...
  contactName              String?        @map("contact_name")            /// PII
  contactEmail             String?        @map("contact_email")           /// PII
  recallContactEmail       String?        @map("recall_contact_email")    // boîte générique de l'établissement
  ramqWholesaler           Boolean        @default(false) @map("ramq_wholesaler")
  lastVerifiedAt           DateTime?      @map("last_verified_at") @db.Timestamptz(6)
  active                   Boolean        @default(true)
  deletedAt                DateTime?      @map("deleted_at") @db.Timestamptz(6)
  @@map("m4_customer")
}

model M4Lot {
  id                    String    @id @default(uuid(7)) @db.Uuid
  productPresentationId String    @map("product_presentation_id") @db.Uuid // FK ProductPresentation (DIN)
  lotNumber             String    @map("lot_number")
  manufacturedAt        DateTime? @map("manufactured_at") @db.Date
  expiresAt             DateTime  @map("expires_at") @db.Date
  licensorPartnerId     String?   @map("licensor_partner_id") @db.Uuid    // FK Partner
  qtyManufacturedOrImported Int?  @map("qty_manufactured_or_imported")
  @@unique([productPresentationId, lotNumber])
  @@map("m4_lot")
}

enum M4MovementType { receipt import sale export return_in return_out destruction loss_explained loss_unexplained theft adjustment sample quarantine_in quarantine_out transfer_out transfer_in }

model M4StockMovement {   // immuable : aucune mise à jour, correction = mouvement inverse
  id                 String         @id @default(uuid(7)) @db.Uuid
  batchId            String         @map("batch_id") @db.Uuid
  erpMovementId      String         @map("erp_movement_id")
  type               M4MovementType
  occurredAt         DateTime       @map("occurred_at") @db.Timestamptz(6)
  facilityLicenceId  String?        @map("facility_licence_id") @db.Uuid
  lotId              String         @map("lot_id") @db.Uuid
  qtyUnits           Int            @map("qty_units")              // signé : + entrée, − sortie
  qtyBase            Decimal?       @map("qty_base") @db.Decimal(18, 6) // mg de substance (calculé)
  customerId         String?        @map("customer_id") @db.Uuid
  documentRef        String?        @map("document_ref")           // facture, bon de livraison
  writtenOrderRef    String?        @map("written_order_ref")      // RSD art. 56-62
  writtenOrderDate   DateTime?      @map("written_order_date") @db.Date
  correctionOfId     String?        @map("correction_of_id") @db.Uuid
  @@unique([erpMovementId, type])
  @@index([lotId, occurredAt])
  @@map("m4_stock_movement")
}

model M4InventorySnapshot {
  id                String   @id @default(uuid(7)) @db.Uuid
  batchId           String?  @map("batch_id") @db.Uuid
  facilityLicenceId String?  @map("facility_licence_id") @db.Uuid
  asOf              DateTime @map("as_of") @db.Timestamptz(6)
  isPhysicalCount   Boolean  @default(false) @map("is_physical_count") // dénombrement réel (RSD)
  countedById       String?  @map("counted_by_id") @db.Uuid    // FK Person
  verifiedById      String?  @map("verified_by_id") @db.Uuid   // FK Person
  signedDocVersionId String? @map("signed_doc_version_id") @db.Uuid
  lines             M4InventoryLine[]
  @@map("m4_inventory_snapshot")
}

model M4InventoryLine {
  id             String              @id @default(uuid(7)) @db.Uuid
  snapshotId     String              @map("snapshot_id") @db.Uuid
  snapshot       M4InventorySnapshot @relation(fields: [snapshotId], references: [id])
  lotId          String              @map("lot_id") @db.Uuid
  location       String              // available | vault | cage | quarantine | returns | pending_destruction | in_transit
  qtyTheoretical Int?                @map("qty_theoretical")
  qtyPhysical    Int?                @map("qty_physical")
  qtyBase        Decimal?            @map("qty_base") @db.Decimal(18, 6)
  @@unique([snapshotId, lotId, location])
  @@map("m4_inventory_line")
}

model M4SupplyForecast {      // fourni par le concédant
  id                    String   @id @default(uuid(7)) @db.Uuid
  batchId               String   @map("batch_id") @db.Uuid
  productPresentationId String   @map("product_presentation_id") @db.Uuid
  licensorPartnerId     String   @map("licensor_partner_id") @db.Uuid
  expectedReceiptWeek   DateTime @map("expected_receipt_week") @db.Date
  qtyUnits              Int      @map("qty_units")
  status                String   // planned | confirmed | shipped | delayed | cancelled
  delayReason           String?  @map("delay_reason")
  @@map("m4_supply_forecast")
}

model M4DemandForecast {
  id                    String   @id @default(uuid(7)) @db.Uuid
  batchId               String   @map("batch_id") @db.Uuid
  productPresentationId String   @map("product_presentation_id") @db.Uuid
  weekStart             DateTime @map("week_start") @db.Date
  qtyUnits              Int      @map("qty_units")
  @@unique([productPresentationId, weekStart, batchId])
  @@map("m4_demand_forecast")
}

// ---------- m4_complaints.prisma (lot M4-05) ----------
enum M4ComplaintStatus { received triaged investigating licensor_responded under_hha capa closed cancelled }
enum M4ComplaintCategory { quality_defect packaging labelling foreign_matter stability lack_of_effect counterfeit_suspected tampering_suspected missing_or_short_shipment temperature_excursion other }

model M4Complaint {
  id                    String              @id @default(uuid(7)) @db.Uuid
  number                String              @unique             // BIO-PQ-2027-000001
  receivedAt            DateTime            @map("received_at") @db.Timestamptz(6) // jour 0
  channel               String              // email | phone | web | wholesaler | licensor | hc
  reporterType          String              @map("reporter_type") // pharmacist | hospital | patient | wholesaler | hcp | other
  reporterName          String?             @map("reporter_name")    /// PII
  reporterContact       String?             @map("reporter_contact") /// PII
  productPresentationId String              @map("product_presentation_id") @db.Uuid
  lotId                 String?             @map("lot_id") @db.Uuid
  category              M4ComplaintCategory
  description           String                                  /// PII (texte libre)
  hasAdverseEvent       Boolean             @map("has_adverse_event")
  m1CaseId              String?             @map("m1_case_id") @db.Uuid
  rsdRelevant           Boolean             @default(false) @map("rsd_relevant")
  rsdIncidentId         String?             @map("rsd_incident_id") @db.Uuid
  critical              Boolean             @default(false)
  licensorPartnerId     String?             @map("licensor_partner_id") @db.Uuid
  licensorNotifiedAt    DateTime?           @map("licensor_notified_at") @db.Timestamptz(6)
  licensorReference     String?             @map("licensor_reference")
  qcResponsiblePersonId String?             @map("qc_responsible_person_id") @db.Uuid // C.02.023(1)b)
  qcForwardedAt         DateTime?           @map("qc_forwarded_at") @db.Timestamptz(6)
  rootCause             String?             @map("root_cause")
  capaRef               String?             @map("capa_ref")
  hhaId                 String?             @map("hha_id") @db.Uuid
  status                M4ComplaintStatus   @default(received)
  closedAt              DateTime?           @map("closed_at") @db.Timestamptz(6)
  closureDocVersionId   String?             @map("closure_doc_version_id") @db.Uuid
  retentionUntil        DateTime?           @map("retention_until") @db.Date // DLU + 1 an (REQ-M4-016)
  deletedAt             DateTime?           @map("deleted_at") @db.Timestamptz(6)
  deletedReason         String?             @map("deleted_reason")
  @@index([productPresentationId, lotId])
  @@map("m4_complaint")
}

enum M4HhaDecision { recall no_recall monitor }
enum M4RecallClass { I II III }

model M4HealthHazardAssessment {
  id                  String         @id @default(uuid(7)) @db.Uuid
  number              String         @unique                     // BIO-ERS-2027-0001
  sourceType          String         @map("source_type")         // complaint | deviation | licensor_notice | hc_request | foreign_action
  sourceId            String?        @map("source_id") @db.Uuid
  hazard              String
  exposedPopulation   String         @map("exposed_population")
  probability         String         // low | medium | high
  severity            String         // minor | moderate | serious | life_threatening
  proposedClass       M4RecallClass? @map("proposed_class")
  medicalNecessity    Json           @map("medical_necessity")   // 11 rubriques de l'annexe A
  shortageRisk        Boolean        @map("shortage_risk")
  decision            M4HhaDecision?
  decidedAt           DateTime?      @map("decided_at") @db.Timestamptz(6) // = jour 0 du rappel
  documentVersionId   String?        @map("document_version_id") @db.Uuid // signée
  @@map("m4_health_hazard_assessment")
}

// ---------- m4_recalls.prisma (lot M4-08) ----------
enum M4RecallStatus { decided hc_notified ready_to_launch in_progress ended final_report_submitted closed cancelled }
enum M4DistributionLevel { importer distributor wholesaler retail_pharmacy hospital clinic practitioner consumer samples export }
enum M4HcReportType { initial_24h additional_info comms_prelaunch additional_comms strategy_72h preliminary_effectiveness final_30d ordered_start ordered_end }

model M4Recall {
  id                    String           @id @default(uuid(7)) @db.Uuid
  number                String           @unique                // BIO-RAP-2027-0001
  hhaId                 String           @map("hha_id") @db.Uuid
  recallClass           M4RecallClass    @map("recall_class")
  hcAssignedClass       M4RecallClass?   @map("hc_assigned_class")
  levels                M4DistributionLevel[]
  retailExclusionJustification String?   @map("retail_exclusion_justification")
  reason                String
  problemIdentifiedAt   DateTime         @map("problem_identified_at") @db.Timestamptz(6)
  decisionAt            DateTime         @map("decision_at") @db.Timestamptz(6)  // jour 0
  plannedStartAt        DateTime         @map("planned_start_at") @db.Timestamptz(6)
  startedAt             DateTime?        @map("started_at") @db.Timestamptz(6)
  plannedEndAt          DateTime         @map("planned_end_at") @db.Timestamptz(6)
  endedAt               DateTime?        @map("ended_at") @db.Timestamptz(6)
  orderedByMinister     Boolean          @default(false) @map("ordered_by_minister")
  orderReceivedAt       DateTime?        @map("order_received_at") @db.Timestamptz(6)
  publicCommunication   Boolean          @default(false) @map("public_communication")
  causesShortage        Boolean          @map("causes_shortage")
  shortageId            String?          @map("shortage_id") @db.Uuid
  hcReference           String?          @map("hc_reference")
  hcPhoneNotifiedAt     DateTime?        @map("hc_phone_notified_at") @db.Timestamptz(6)
  type1WaiverDocVersionId String?        @map("type1_waiver_doc_version_id") @db.Uuid
  capaRef               String?          @map("capa_ref")
  status                M4RecallStatus   @default(decided)
  closedAt              DateTime?        @map("closed_at") @db.Timestamptz(6)
  lots                  M4RecallLot[]
  hcReports             M4RecallHcReport[]
  consignees            M4RecallConsignee[]
  communications        M4RecallCommunication[]
  effectivenessChecks   M4EffectivenessCheck[]
  @@map("m4_recall")
}

model M4RecallLot {
  id                 String   @id @default(uuid(7)) @db.Uuid
  recallId           String   @map("recall_id") @db.Uuid
  recall             M4Recall @relation(fields: [recallId], references: [id])
  lotId              String   @map("lot_id") @db.Uuid
  qtyManufacturedOrImported Int @map("qty_manufactured_or_imported")
  qtyDistributedCa   Int      @map("qty_distributed_ca")
  qtyExported        Int      @map("qty_exported")
  qtyOnHandAtDecision Int     @map("qty_on_hand_at_decision")
  distributionFrom   DateTime @map("distribution_from") @db.Date
  distributionTo     DateTime? @map("distribution_to") @db.Date
  // réconciliation (calculée, figée au rapport final)
  qtyReturned        Int      @default(0) @map("qty_returned")
  qtyDestroyed       Int      @default(0) @map("qty_destroyed")
  qtyConsumedOrUnrecoverable Int @default(0) @map("qty_consumed_or_unrecoverable")
  qtyUnaccounted     Int      @default(0) @map("qty_unaccounted")
  @@unique([recallId, lotId])
  @@map("m4_recall_lot")
}

model M4RecallHcReport {
  id                String         @id @default(uuid(7)) @db.Uuid
  recallId          String         @map("recall_id") @db.Uuid
  recall            M4Recall       @relation(fields: [recallId], references: [id])
  type              M4HcReportType
  deadlineId        String?        @map("deadline_id") @db.Uuid      // FK Deadline
  documentVersionId String         @map("document_version_id") @db.Uuid
  submissionId      String?        @map("submission_id") @db.Uuid    // FK Submission (M6)
  sentAt            DateTime?      @map("sent_at") @db.Timestamptz(6)
  hcRequestReceivedAt DateTime?    @map("hc_request_received_at") @db.Timestamptz(6) // pour les demandes
  @@map("m4_recall_hc_report")
}

model M4RecallConsignee {
  id                 String              @id @default(uuid(7)) @db.Uuid
  recallId           String              @map("recall_id") @db.Uuid
  recall             M4Recall            @relation(fields: [recallId], references: [id])
  customerId         String              @map("customer_id") @db.Uuid
  level              M4DistributionLevel
  shippedByLot       Json                @map("shipped_by_lot")   // [{lotId, qtyUnits, firstShip, lastShip}]
  notifiedAt         DateTime?           @map("notified_at") @db.Timestamptz(6)
  notificationChannel String?            @map("notification_channel") // email | fax | phone | courier | edi
  ackReceivedAt      DateTime?           @map("ack_received_at") @db.Timestamptz(6)
  response           String?             // has_stock | no_stock | returned | sub_distributed
  qtyReportedOnHand  Int?                @map("qty_reported_on_hand")
  qtyReturned        Int                 @default(0) @map("qty_returned")
  followUpCount      Int                 @default(0) @map("follow_up_count")
  lastFollowUpAt     DateTime?           @map("last_follow_up_at") @db.Timestamptz(6)
  returnFormAttachmentId String?         @map("return_form_attachment_id") @db.Uuid
  @@unique([recallId, customerId])
  @@map("m4_recall_consignee")
}

model M4RecallCommunication {
  id                String   @id @default(uuid(7)) @db.Uuid
  recallId          String   @map("recall_id") @db.Uuid
  recall            M4Recall @relation(fields: [recallId], references: [id])
  audience          String   // consignees | hc | ramq | public | licensor | cag | wholesalers
  language          String   @db.Char(2)                // fr | en
  documentVersionId String   @map("document_version_id") @db.Uuid
  copySentToHcAt    DateTime? @map("copy_sent_to_hc_at") @db.Timestamptz(6) // REQ-M4-002
  sentAt            DateTime? @map("sent_at") @db.Timestamptz(6)
  @@map("m4_recall_communication")
}

model M4EffectivenessCheck {
  id            String   @id @default(uuid(7)) @db.Uuid
  recallId      String   @map("recall_id") @db.Uuid
  recall        M4Recall @relation(fields: [recallId], references: [id])
  performedAt   DateTime @map("performed_at") @db.Timestamptz(6)
  performedById String   @map("performed_by_id") @db.Uuid
  method        String   // ack_tracking | phone_survey | site_visit | third_party
  consigneesTotal Int    @map("consignees_total")
  notified      Int
  responded     Int
  nonResponders Int      @map("non_responders")
  result        String   // on_track | at_risk | complete
  notes         String?
  @@map("m4_effectiveness_check")
}

model M4MockRecall {   // rappel simulé (REQ-M4-013)
  id            String   @id @default(uuid(7)) @db.Uuid
  performedAt   DateTime @map("performed_at") @db.Timestamptz(6)
  lotId         String   @map("lot_id") @db.Uuid
  hoursToFullTraceability Decimal @map("hours_to_full_traceability") @db.Decimal(6, 2)
  findings      String
  documentVersionId String @map("document_version_id") @db.Uuid
  @@map("m4_mock_recall")
}

// ---------- m4_shortages.prisma (lot M4-13) ----------
enum M4ShortageStatus { signal dismissed confirmed posted_anticipated posted_actual avoided resolved converted_to_discontinuation }
enum M4ShortageRule { anticipated_gt_6m anticipated_le_6m unanticipated }

model M4ShortageSignal {
  id                    String   @id @default(uuid(7)) @db.Uuid
  productPresentationId String   @map("product_presentation_id") @db.Uuid
  computedAt            DateTime @map("computed_at") @db.Timestamptz(6)
  source                String   // forecast | licensor_notice | recall | manual | backorder
  weeksOfCover          Decimal  @map("weeks_of_cover") @db.Decimal(8, 2)
  projectedStockoutDate DateTime? @map("projected_stockout_date") @db.Date
  inputsHash            String   @map("inputs_hash")          // lots d'import utilisés
  @@map("m4_shortage_signal")
}

model M4Shortage {
  id                    String           @id @default(uuid(7)) @db.Uuid
  number                String           @unique              // BIO-PEN-2027-0001
  productPresentationId String           @map("product_presentation_id") @db.Uuid
  signalId              String?          @map("signal_id") @db.Uuid
  signalAt              DateTime?        @map("signal_at") @db.Timestamptz(6)
  determinedAt          DateTime?        @map("determined_at") @db.Timestamptz(6) // prévision
  identifiedAt          DateTime?        @map("identified_at") @db.Timestamptz(6) // constat (non prévue)
  rule                  M4ShortageRule?
  anticipatedStartDate  DateTime?        @map("anticipated_start_date") @db.Date
  actualStartDate       DateTime?        @map("actual_start_date") @db.Date
  estimatedEndDate      DateTime?        @map("estimated_end_date") @db.Date
  actualEndDate         DateTime?        @map("actual_end_date") @db.Date // capacité de répondre
  reasonCode            String?          @map("reason_code")   // liste HPS (à confirmer)
  reasonFr              String?          @map("reason_fr")
  reasonEn              String?          @map("reason_en")
  tier3                 Boolean          @default(false)
  hpsReportId           String?          @map("hps_report_id")
  postedAt              DateTime?        @map("posted_at") @db.Timestamptz(6)
  postingEvidenceId     String?          @map("posting_evidence_id") @db.Uuid // Attachment (capture)
  recallId              String?          @map("recall_id") @db.Uuid
  dismissJustification  String?          @map("dismiss_justification")
  status                M4ShortageStatus @default(signal)
  updates               M4ShortageUpdate[]
  @@map("m4_shortage")
}

model M4ShortageUpdate {
  id                 String     @id @default(uuid(7)) @db.Uuid
  shortageId         String     @map("shortage_id") @db.Uuid
  shortage           M4Shortage @relation(fields: [shortageId], references: [id])
  changeType         String     @map("change_type") // start_actual | end_date_changed | reason_changed | resolved | avoided | other
  changeIdentifiedAt DateTime   @map("change_identified_at") @db.Timestamptz(6) // jour 0 (2 j)
  postedAt           DateTime?  @map("posted_at") @db.Timestamptz(6)
  payload            Json
  postingEvidenceId  String?    @map("posting_evidence_id") @db.Uuid
  @@map("m4_shortage_update")
}

enum M4DiscontinuationStatus { decided posted effective minister_notified closed withdrawn }

model M4Discontinuation {
  id                    String   @id @default(uuid(7)) @db.Uuid
  number                String   @unique                       // BIO-CES-2027-0001
  productPresentationId String   @map("product_presentation_id") @db.Uuid
  decisionAt            DateTime @map("decision_at") @db.Timestamptz(6)  // jour 0 (5 j)
  discontinuationDate   DateTime @map("discontinuation_date") @db.Date
  reasonFr              String   @map("reason_fr")
  reasonEn              String   @map("reason_en")
  hpsReportId           String?  @map("hps_report_id")
  postedAt              DateTime? @map("posted_at") @db.Timestamptz(6)
  latestExpiryDate      DateTime? @map("latest_expiry_date") @db.Date   // C.01.014.7(1)c)
  latestExpiryLot       String?  @map("latest_expiry_lot")
  ministerNoticeSubmissionId String? @map("minister_notice_submission_id") @db.Uuid
  status                M4DiscontinuationStatus @default(decided)
  @@map("m4_discontinuation")
}

model M4NoSaleWatch {        // C.01.014.71
  id                    String   @id @default(uuid(7)) @db.Uuid
  productPresentationId String   @unique @map("product_presentation_id") @db.Uuid
  lastSaleAt            DateTime? @map("last_sale_at") @db.Date
  periodEndAt           DateTime? @map("period_end_at") @db.Date   // last_sale + 12 mois
  noticeSubmissionId    String?  @map("notice_submission_id") @db.Uuid
  resumedSaleAt         DateTime? @map("resumed_sale_at") @db.Date
  @@map("m4_no_sale_watch")
}

model M4AuthorityRequest {   // C.01.014.93, A-29.01 art. 60.0.6, demandes de SC sur un rappel
  id                String   @id @default(uuid(7)) @db.Uuid
  authority         String   // HC_ROEB | HC_SHORTAGES | MSSS_RAMQ
  basis             String   // C.01.014.93 | A-29.01_60.0.6 | C.01.051(2) | GUI-0039_prelim
  receivedAt        DateTime @map("received_at") @db.Timestamptz(6)
  dueAt             DateTime @map("due_at") @db.Timestamptz(6)
  entityRef         String?  @map("entity_ref")
  responseDocVersionId String? @map("response_doc_version_id") @db.Uuid
  submissionId      String?  @map("submission_id") @db.Uuid
  @@map("m4_authority_request")
}

// ---------- m4_rsd.prisma (lots M4-15, M4-16, M4-17) ----------
enum M4RsdIncidentType { theft unexplained_loss explained_loss inventory_discrepancy transit_loss licence_permit_loss suspicious_transaction undetermined }
enum M4RsdIncidentStatus { detected qualified police_reported hc_reported recorded investigated amendment_submitted closed not_applicable }   // not_applicable : INT-05

model M4RsdIncident {
  id                  String              @id @default(uuid(7)) @db.Uuid
  number              String              @unique              // BIO-RSD-INC-2027-0001
  facilityLicenceId   String              @map("facility_licence_id") @db.Uuid
  type                M4RsdIncidentType   @default(undetermined)
  knowledgeAt         DateTime            @map("knowledge_at") @db.Timestamptz(6)  // jour 0
  agentDiscoveredAt   DateTime?           @map("agent_discovered_at") @db.Timestamptz(6)
  agentPartnerId      String?             @map("agent_partner_id") @db.Uuid    // mandataire (68(1))
  inTransit           Boolean             @default(false) @map("in_transit")
  carrierName         String?             @map("carrier_name")
  trackingNumber      String?             @map("tracking_number")
  counterpartyCustomerId String?          @map("counterparty_customer_id") @db.Uuid
  description         String              // aucun PII de patient (REQ-M4-048)
  explanation         String?             // perte explicable (art. 83 d))
  thresholdId         String?             @map("threshold_id") @db.Uuid
  policeService       String?             @map("police_service")
  policeFileNumber    String?             @map("police_file_number")
  policeReportedAt    DateTime?           @map("police_reported_at") @db.Timestamptz(6)
  hcChannel           String?             @map("hc_channel")    // portal | pdf_email | email
  hcReportedAt        DateTime?           @map("hc_reported_at") @db.Timestamptz(6)
  hcReference         String?             @map("hc_reference")
  submissionId        String?             @map("submission_id") @db.Uuid
  rootCause           String?             @map("root_cause")
  capaRef             String?             @map("capa_ref")
  complaintId         String?             @map("complaint_id") @db.Uuid
  status              M4RsdIncidentStatus @default(detected)
  closedAt            DateTime?           @map("closed_at") @db.Timestamptz(6)
  lines               M4RsdIncidentLine[]
  @@map("m4_rsd_incident")
}

model M4RsdIncidentLine {
  id          String        @id @default(uuid(7)) @db.Uuid
  incidentId  String        @map("incident_id") @db.Uuid
  incident    M4RsdIncident @relation(fields: [incidentId], references: [id])
  substanceId String        @map("substance_id") @db.Uuid
  lotId       String?       @map("lot_id") @db.Uuid
  qtyUnits    Int           @map("qty_units")
  qtyBase     Decimal       @map("qty_base") @db.Decimal(18, 6)
  @@map("m4_rsd_incident_line")
}

model M4ExplainedLossThreshold {   // CS-GD-016
  id                    String   @id @default(uuid(7)) @db.Uuid
  scope                 String   // operation (reception, picking, count, destruction) + substance ou DIN
  productPresentationId String?  @map("product_presentation_id") @db.Uuid
  maxPercent            Decimal  @map("max_percent") @db.Decimal(6, 4)
  maxUnits              Int?     @map("max_units")
  justificationDocVersionId String @map("justification_doc_version_id") @db.Uuid // données à l'appui
  validFrom             DateTime @map("valid_from") @db.Date
  validTo               DateTime? @map("valid_to") @db.Date
  @@map("m4_explained_loss_threshold")
}

enum M4MonthlyReportStatus { scheduled draft_generated reconciling ready_for_signature signed submitted revision_required resubmitted }

model M4RsdMonthlyReport {
  id                String                 @id @default(uuid(7)) @db.Uuid
  number            String                 @unique   // BIO-RSD-RM-2027-01-<installation>
  facilityLicenceId String                 @map("facility_licence_id") @db.Uuid
  period            String                 // AAAA-MM
  isFinal           Boolean                @default(false) @map("is_final")  // 85(2)
  isNil             Boolean                @default(false) @map("is_nil")
  version           Int                    @default(1)
  revisionOfId      String?                @map("revision_of_id") @db.Uuid
  sourceBatchIds    String[]               @map("source_batch_ids") @db.Uuid
  physicalCountId   String?                @map("physical_count_id") @db.Uuid // M4InventorySnapshot
  templateVersion   String                 @map("template_version")   // modèle SSN
  documentVersionId String?                @map("document_version_id") @db.Uuid
  deadlineId        String?                @map("deadline_id") @db.Uuid
  submissionId      String?                @map("submission_id") @db.Uuid
  submittedAt       DateTime?              @map("submitted_at") @db.Timestamptz(6)
  status            M4MonthlyReportStatus  @default(scheduled)
  lines             M4RsdMonthlyReportLine[]
  @@unique([facilityLicenceId, period, version])
  @@map("m4_rsd_monthly_report")
}

model M4RsdMonthlyReportLine {
  id                    String             @id @default(uuid(7)) @db.Uuid
  reportId              String             @map("report_id") @db.Uuid
  report                M4RsdMonthlyReport @relation(fields: [reportId], references: [id])
  substanceId           String             @map("substance_id") @db.Uuid
  productPresentationId String?            @map("product_presentation_id") @db.Uuid // produit fini (85(1)b))
  unit                  String             // units | mg
  opening               Decimal            @db.Decimal(18, 6)
  received              Decimal            @db.Decimal(18, 6)
  produced              Decimal            @db.Decimal(18, 6)
  sold                  Decimal            @db.Decimal(18, 6)
  imported              Decimal            @db.Decimal(18, 6)
  exported              Decimal            @db.Decimal(18, 6)
  destroyed             Decimal            @db.Decimal(18, 6)
  used                  Decimal            @db.Decimal(18, 6)
  explainedLosses       Decimal            @map("explained_losses") @db.Decimal(18, 6)
  unexplainedOrTheft    Decimal            @map("unexplained_or_theft") @db.Decimal(18, 6) // non déclaré au rapport (art. 68) ; rapprochement seulement
  closingTheoretical    Decimal            @map("closing_theoretical") @db.Decimal(18, 6)
  physicalCount         Decimal            @map("physical_count") @db.Decimal(18, 6)
  variance              Decimal            @db.Decimal(18, 6)
  varianceIncidentIds   String[]           @map("variance_incident_ids") @db.Uuid
  @@map("m4_rsd_monthly_report_line")
}

enum M4DestructionStatus { planned request_drafted request_signed request_sent authorized refused scheduled performed declaration_signed recorded }

model M4Destruction {
  id                    String              @id @default(uuid(7)) @db.Uuid
  number                String              @unique             // BIO-DES-2027-0001
  facilityLicenceId     String              @map("facility_licence_id") @db.Uuid
  mode                  String              // onsite | offsite_vendor | sale_to_destruction_dealer
  vendorPartnerId       String?             @map("vendor_partner_id") @db.Uuid
  method                String
  plannedAt             DateTime            @map("planned_at") @db.Timestamptz(6)
  requestDocVersionId   String?             @map("request_doc_version_id") @db.Uuid   // signé RQ/RQS
  requestSubmissionId   String?             @map("request_submission_id") @db.Uuid
  hcAuthorizationRef    String?             @map("hc_authorization_ref")
  authorizedAt          DateTime?           @map("authorized_at") @db.Timestamptz(6)
  performedAt           DateTime?           @map("performed_at") @db.Timestamptz(6)
  performerName         String?             @map("performer_name")
  witness1PersonId      String?             @map("witness1_person_id") @db.Uuid
  witness2PersonId      String?             @map("witness2_person_id") @db.Uuid
  vendorWitnessName     String?             @map("vendor_witness_name")   // hors site (art. 72)
  qpPresentPersonId     String?             @map("qp_present_person_id") @db.Uuid
  declarationDocVersionId String?           @map("declaration_doc_version_id") @db.Uuid
  status                M4DestructionStatus @default(planned)
  lines                 M4DestructionLine[]
  @@map("m4_destruction")
}

model M4DestructionLine {
  id            String        @id @default(uuid(7)) @db.Uuid
  destructionId String        @map("destruction_id") @db.Uuid
  destruction   M4Destruction @relation(fields: [destructionId], references: [id])
  lotId         String        @map("lot_id") @db.Uuid
  qtyUnits      Int           @map("qty_units")
  qtyBase       Decimal?      @map("qty_base") @db.Decimal(18, 6)
  marketValueCad Decimal?     @map("market_value_cad") @db.Decimal(14, 2)
  origin        String        // return | recall | expired | damaged | quarantine | sample
  returnId      String?       @map("return_id") @db.Uuid
  recallId      String?       @map("recall_id") @db.Uuid
  @@map("m4_destruction_line")
}

// ---------- m4_returns.prisma (lot M4-14) ----------
enum M4ReturnStatus { requested authorized in_transit received quarantined qa_decided restocked pending_destruction returned_to_licensor closed }

model M4WrittenOrder {   // commande écrite émise par Biomed pour un retour (RSD 92(3), 56)
  id                String   @id @default(uuid(7)) @db.Uuid
  number            String   @unique                     // BIO-CMD-2027-000001
  counterpartyId    String   @map("counterparty_id") @db.Uuid  // M4Customer
  basis             String   // RSD_92 | RSD_56 | to_confirm_hospital | to_confirm_practitioner
  forDestruction    Boolean  @map("for_destruction")
  orderDate         DateTime @map("order_date") @db.Date
  signedByPersonId  String   @map("signed_by_person_id") @db.Uuid
  documentVersionId String   @map("document_version_id") @db.Uuid
  retentionUntil    DateTime @map("retention_until") @db.Date  // + 2 ans (art. 87 b))
  @@map("m4_written_order")
}

model M4Return {
  id                String         @id @default(uuid(7)) @db.Uuid
  number            String         @unique                // BIO-RET-2027-000001
  type              String         // commercial | recall | expired | damaged | shipping_error
  customerId        String         @map("customer_id") @db.Uuid
  recallId          String?        @map("recall_id") @db.Uuid
  controlled        Boolean        // substance désignée
  writtenOrderId    String?        @map("written_order_id") @db.Uuid  // obligatoire si controlled
  authorizationNo   String?        @map("authorization_no")
  receivedAt        DateTime?      @map("received_at") @db.Timestamptz(6)
  receivedById      String?        @map("received_by_id") @db.Uuid
  qpPresentPersonId String?        @map("qp_present_person_id") @db.Uuid // art. 53
  tamperEvident     Boolean?       @map("tamper_evident")        // art. 65
  qaEvaluation      String?        @map("qa_evaluation")         // C.02.014 interp. 4
  qaDecisionById    String?        @map("qa_decision_by_id") @db.Uuid
  qaDecisionAt      DateTime?      @map("qa_decision_at") @db.Timestamptz(6)
  disposition       String?        // restock | destroy | return_to_licensor
  status            M4ReturnStatus @default(requested)
  lines             M4ReturnLine[]
  @@map("m4_return")
}

model M4ReturnLine {
  id           String   @id @default(uuid(7)) @db.Uuid
  returnId     String   @map("return_id") @db.Uuid
  ret          M4Return @relation(fields: [returnId], references: [id])
  lotId        String   @map("lot_id") @db.Uuid
  qtyDeclared  Int      @map("qty_declared")
  qtyReceived  Int?     @map("qty_received")
  discrepancy  Int?     // ≠ 0 → incident RSD si substance désignée
  @@map("m4_return_line")
}
```

Contraintes en base (SQL dans les migrations) : `CHECK (knowledge_at <= created_at)` sur `m4_rsd_incident` ; `CHECK (witness1_person_id <> witness2_person_id)` ; `CHECK (controlled = false OR written_order_id IS NOT NULL OR status = 'requested')` sur `m4_return` ; déclencheur qui refuse `UPDATE`/`DELETE` sur `m4_stock_movement`, `m4_import_batch` (sauf `status`) et sur toute ligne liée à une version signée.

---

## 6. Règles d'échéance

Fichier : `packages/contracts/deadlines/m4.ts` (propriété M4, schémas validés par M0). Les règles en **heures** sont calculées à la minute près depuis `day0` ; les règles en **jours** se terminent à 23 h 59 (America/Toronto) du dernier jour, en **jours civils** ; les règles en **jours ouvrables** (GUI-0039) sont calculées par défaut en jours civils, ce qui est plus prudent (indicateur `m4.deadlines.businessDays = false`). Les unités `hours`, `business_days`, `months` et les décalages **négatifs** (« au moins N avant », forme `offset_before`), les rappels en fraction du délai (50 %, 75 %) et les listes d'astreinte ont été **acceptés** par M0 (M4-00, 04 §1 ; M0 §6.1).

**Rappels et escalade.** Règles en heures : notification immédiate à la création, puis à 50 %, 75 %, T−2 h et T0, au responsable, au suppléant et à la liste d'astreinte (`m4.oncall.rsd`, `m4.oncall.recall`) ; escalade à T−4 h vers le responsable AQ et le RP (RSD) ou `pv_head` (rappel). Règles en jours : J−5, J−2, J0 (moteur M0), escalade à J−1. Échéance manquée : `core.deadline.missed` → écart qualité créé automatiquement et justification obligatoire (`Deadline.justification`).

| RULE_CODE | Jour 0 | Délai | Calcul | Preuve de respect (`met_at`) | REQ |
|---|---|---|---|---|---|
| `M4_RECALL_HC_INITIAL_24H` | `M4Recall.decisionAt` | 24 h | day0 + 24 h | `Submission.sent_at` du FRM-0356 initial (M6) | 001, 006 |
| `M4_RECALL_COMMS_PRELAUNCH` | `decisionAt` | Avant `plannedStartAt` | due = `plannedStartAt` ; **verrou** du lancement | `copySentToHcAt` de chaque communication | 002 |
| `M4_RECALL_HC_STRATEGY_72H` | `decisionAt` | 72 h | day0 + 72 h | `Submission.sent_at` (stratégie + mesures préventives) | 003, 008 |
| `M4_RECALL_CUSTOMER_NOTICE_T1_24H` | `sent_at` du FRM-0356 initial | 24 h | si classe I | `notifiedAt` de **tous** les destinataires | 007 |
| `M4_RECALL_CUSTOMER_NOTICE_T2_2BD` | idem | 2 jours ouvrables (civils par défaut) | si classe II | idem | 007 |
| `M4_RECALL_CUSTOMER_NOTICE_T3_3BD` | idem | 3 jours ouvrables (civils par défaut) | si classe III | idem | 007 |
| `M4_RECALL_HC_ADDITIONAL_COMMS` | `hcRequestReceivedAt` | Fixé par le ministre | due saisi | `Submission.sent_at` | 002 |
| `M4_RECALL_PRELIM_REPORT_T1_5BD` / `_T2_10BD` / `_T3_15BD` | `hcRequestReceivedAt` | 5 / 10 / 15 jours ouvrables (civils par défaut) | selon la classe | `Submission.sent_at` | 009 |
| `M4_RECALL_FOLLOWUP_NONRESPONDER` | `notifiedAt` du destinataire | Paramètre SOP (défaut : 2 j, 5 j, 10 j) | relances successives | `lastFollowUpAt` | 009 |
| `M4_RECALL_FINAL_REPORT_30D` | `M4Recall.endedAt` | 30 jours | day0 + 30 j | `Submission.sent_at` (rapport final) | 004, 010 |
| `M4_RECALL_ORDERED_START_24H` | début du rappel ordonné | 24 h | si `orderedByMinister` | `Submission.sent_at` | 015 |
| `M4_RECALL_ORDERED_END_24H` | fin du rappel ordonné | 24 h | idem | `Submission.sent_at` | 015 |
| `M4_RECALL_MOCK_ANNUAL` | dernier rappel réel ou simulé | 12 mois (à confirmer) | récurrent | `M4MockRecall.performedAt` | 013 |
| `M4_COMPLAINT_TRIAGE_1BD` *(SOP)* | `M4Complaint.receivedAt` | 1 jour ouvrable | civil par défaut | passage à `triaged` | 017 |
| `M4_COMPLAINT_AE_HANDOFF_1D` *(SOP)* | `receivedAt` | 1 jour | si `hasAdverseEvent` | `m1CaseId` renseigné | 019 |
| `M4_COMPLAINT_INVESTIGATION_30D` *(SOP)* | `receivedAt` | 30 jours (paramètre) | — | `status = capa` ou prolongation justifiée | 017 |
| `M4_SHORTAGE_ANTICIPATED_GT6M` | `anticipatedStartDate` | ≥ 6 mois avant | due = `anticipatedStartDate` − 6 mois (au jour précédent si le jour n'existe pas) ; s'applique si `anticipatedStartDate − day0Prévision > 6 mois` | `M4Shortage.postedAt` + preuve HPS | 021 |
| `M4_SHORTAGE_ANTICIPATED_LE6M_5D` | `signalAt` (indicateur) sinon `determinedAt` | 5 jours | day0 + 5 j | `postedAt` + preuve | 022 |
| `M4_SHORTAGE_UNANTICIPATED_5D` | `identifiedAt` (constat) | 5 jours | day0 + 5 j | `postedAt` + preuve | 023 |
| `M4_SHORTAGE_UPDATE_2D` | `M4ShortageUpdate.changeIdentifiedAt` | 2 jours | day0 + 2 j ; une échéance par changement | `M4ShortageUpdate.postedAt` | 024 |
| `M4_SHORTAGE_END_2D` | `actualEndDate` (capacité de répondre) | 2 jours | day0 + 2 j | mise à jour `resolved` publiée | 025 |
| `M4_DISCONTINUATION_GT12M` | `discontinuationDate` | ≥ 12 mois avant | due = date − 12 mois ; s'applique si date − `decisionAt` > 12 mois | `postedAt` + preuve | 027 |
| `M4_DISCONTINUATION_LE12M_5D` | `decisionAt` | 5 jours | day0 + 5 j | `postedAt` + preuve | 027 |
| `M4_DISCONTINUATION_UPDATE_5D` | changement constaté | 5 jours | day0 + 5 j | mise à jour publiée | 027 |
| `M4_DISCONTINUATION_MINISTER_30D` | `discontinuationDate` | 30 jours | day0 + 30 j | `ministerNoticeSubmissionId` envoyé | 028 |
| `M4_NO_SALE_12M_MINISTER_30D` | `periodEndAt` = dernière vente + 12 mois | 30 jours | day0 + 30 j ; alerte préventive à dernière vente + 10 mois | `noticeSubmissionId` envoyé | 029 |
| `M4_SHORTAGE_HC_INFO_REQUEST` | `M4AuthorityRequest.receivedAt` | Fixé par le ministre | due saisi | `Submission.sent_at` | 030 |
| ~~`M4_HPS_PASSWORD_ROTATION_90D`~~ | **Retirée (doublon)** : le compte du site des pénuries est une démarche externe de M6 ; règle unique `M6_SHORTAGES_PASSWORD` | — | — | — | 031 |
| `M4_RAMQ_STOCK_INFO_24H` | `M4AuthorityRequest.receivedAt` | 24 h | day0 + 24 h | `Submission.sent_at` | 033 |
| `M4_RSD_THEFT_POLICE_24H` | `M4RsdIncident.knowledgeAt` (ou `agentDiscoveredAt`, indicateur) | 24 h | programmée pour `theft` **et** `undetermined` | `policeReportedAt` + n° de dossier | 040 |
| `M4_RSD_THEFT_MINISTER_72H` | `knowledgeAt` | 72 h | si `theft` ou `undetermined` | `hcReportedAt` + preuve (portail ou courriel) | 041 |
| `M4_RSD_LOSS_MINISTER_72H` | `knowledgeAt` | 72 h | si `unexplained_loss`, `inventory_discrepancy` hors seuil, `transit_loss`, `undetermined` | `hcReportedAt` + preuve | 042, 047, 049 |
| `M4_RSD_LICENCE_PERMIT_LOSS_72H` | `knowledgeAt` | 72 h | si `licence_permit_loss` | `Submission.sent_at` (cds-sdc ou permitspermis) | 044 |
| `M4_RSD_SUSPICIOUS_TX_72H` | `knowledgeAt` | 72 h | si `suspicious_transaction` | `Submission.sent_at` (compliance-conformite) | 045 |
| `M4_RSD_RECEIPT_COUNT_24H` | `occurredAt` d'une réception ou d'un retour | 24 h | inventaire perpétuel mis à jour | mouvement `receipt`/`return_in` importé | 052 |
| `M4_RSD_MONTH_END_COUNT` | dernier jour du mois, 00 h 00 | Avant la première transaction du mois suivant (défaut : 1er jour, 08 h 00) | récurrent par installation | `M4InventorySnapshot` physique signé | 052 |
| `M4_RSD_MONTHLY_REPORT_15D` | dernier jour du mois | 15 jours | due = 15 du mois suivant, 23 h 59 | `M4RsdMonthlyReport.submittedAt` (rapport ou « néant ») | 050, 051 |
| `M4_RSD_MONTHLY_RESUBMISSION` *(SOP)* | découverte de l'écart | 5 jours (paramètre ; à confirmer avec la SSN) | — | version suivante `resubmitted` | 051 |
| `M4_RSD_FINAL_REPORT_3M` | expiration ou révocation de la licence (`RegulatoryAuthorization`) | 3 mois | day0 + 3 mois | `submittedAt` du rapport `isFinal` | 053 |
| `M4_RSD_DESTRUCTION_DECLARATION` | `M4Destruction.performedAt` | Immédiat (défaut : 24 h) | si `offsite_vendor` : déclaration du fournisseur | `declarationDocVersionId` signé | 057 |
| `M4_RSD_PENDING_DESTRUCTION_AGE` *(SOP)* | entrée en `pending_destruction` | 90 jours (paramètre) | alerte de stock en attente | destruction `recorded` | 055 |

Règles de sélection (fonction pure `selectShortageRule(day0, anticipatedStart)`, testée à 100 %) : si `anticipatedStart` est vide → `M4_SHORTAGE_UNANTICIPATED_5D` ; sinon, si `anticipatedStart − day0 > 6 mois` → `M4_SHORTAGE_ANTICIPATED_GT6M` ; sinon `M4_SHORTAGE_ANTICIPATED_LE6M_5D`. Une confirmation tardive qui fait passer sous 6 mois bascule automatiquement vers la règle de 5 jours (jour 0 conservé). Même logique pour la cessation (12 mois).

---

## 7. API

Préfixe : `/api/v1/m4`. Schémas Zod dans `packages/contracts/m4/*`. Toute écriture appelle `audit.record`. Les réponses masquent les champs `PII` sauf avec la permission « démasquer ».

| Méthode | Chemin | Rôle | Entrée | Sortie | Événements émis |
|---|---|---|---|---|---|
| POST | `/imports` | compte de service, `qa`, `qp_rsd`, `regulatory_affairs` | multipart (fichier) ou JSON (§11.3) + `kind`, `schemaVersion`, `periodStart`, `periodEnd`, `periodClosed` | `ImportBatch` (status `validating`) | `supply.import.batch_received` |
| GET | `/imports` · `/imports/:id` · `/imports/:id/errors` | tous (lecture) | filtres | lot, erreurs | — |
| POST | `/imports/:id/accept` | `qp_rsd` (stocks RSD), `regulatory_affairs` (ventes, prévisions), `qa` | `{reason?}` | lot `accepted` | `supply.import.batch_accepted` |
| POST | `/complaints` | `qa`, `pv_specialist`, `pv_head` | `ComplaintCreate` | `Complaint` | `supply.complaint.received` |
| POST | `/complaints/:id/triage` | `qa`, `pv_specialist` | catégorie, `hasAdverseEvent`, `rsdRelevant`, `critical` | `Complaint` | `supply.complaint.triaged`, `supply.complaint.adverse_event_detected` |
| POST | `/complaints/:id/licensor-notice` · `/licensor-response` | `qa` | pièce jointe, dates | `Complaint` | `supply.complaint.licensor_notified` |
| POST | `/complaints/:id/close` | `qa` (responsable AQ) | `esign: EsignProof` | `Complaint` | `supply.complaint.closed` |
| POST | `/hha` · PATCH `/hha/:id` | `qa`, `medical_reviewer` | `HhaInput` (annexe A en JSON) | `Hha` | — |
| POST | `/hha/:id/decide` | `qa` (responsable AQ) | `decision`, `proposedClass`, `esign: EsignProof` | `Hha` (+ `Recall` si rappel) | `supply.hha.decided`, `supply.recall.decided` |
| GET | `/recalls` · `/recalls/:id` | tous | filtres | `Recall` + échéances | — |
| POST | `/recalls/:id/hc-reports` | `qa`, `regulatory_affairs` | `type`, `documentVersionId` | `RecallHcReport` + `Submission` (M6) | `supply.recall.hc_report_prepared` |
| POST | `/recalls/:id/consignees/generate` | `qa` | `{lotIds[], includeSamples, includeInTransit}` | liste générée depuis `M4StockMovement` (ventes) | — |
| POST | `/recalls/:id/consignees/freeze` | `qa` | `esign: EsignProof` | version signée de la liste | — |
| POST | `/recalls/:id/launch` | `qa` | `esign: EsignProof` | `Recall` `in_progress` (409 si la copie des communications n'est pas transmise) | `supply.recall.launched` |
| PATCH | `/recalls/:id/consignees/:cid` | `qa`, `regulatory_affairs` | avis, accusé, réponse, quantités | `Consignee` | `supply.recall.consignee_updated` |
| POST | `/recalls/:id/effectiveness-checks` | `qa` | `EffectivenessCheckInput` | `EffectivenessCheck` | — |
| GET | `/recalls/:id/reconciliation` | tous | — | par lot : distribué, retourné, détruit, introuvable | — |
| POST | `/recalls/:id/end` | `qa` (responsable AQ) | `endedAt`, dérogation éventuelle, `esign: EsignProof` | `Recall` `ended` | `supply.recall.ended` |
| POST | `/recalls/:id/close` | `qa` (responsable AQ) | `capaRef`, `esign: EsignProof` | `Recall` `closed` | `supply.recall.closed` |
| POST | `/mock-recalls` | `qa` | lot, résultats | `MockRecall` | — |
| GET | `/shortage-signals` | `regulatory_affairs`, `qa` | filtres DIN, horizon | signaux | — |
| POST | `/shortages` | `regulatory_affairs` | depuis un signal ou manuel | `Shortage` | `supply.shortage.confirmed` |
| POST | `/shortages/:id/dismiss` | `regulatory_affairs` + `qa` | justification, `esign: EsignProof` | `Shortage` `dismissed` | `supply.shortage.dismissed` |
| POST | `/shortages/:id/posting` | `regulatory_affairs` | `hpsReportId`, `postedAt`, capture | `Shortage` `posted_*` | `supply.shortage.posted` |
| POST | `/shortages/:id/updates` | `regulatory_affairs` | `changeType`, `changeIdentifiedAt`, charge utile | `ShortageUpdate` (+ échéance 2 j) | `supply.shortage.update_required` |
| POST | `/shortages/:id/updates/:uid/posting` | `regulatory_affairs` | preuve | `ShortageUpdate` | `supply.shortage.updated`, `supply.shortage.resolved` |
| GET | `/shortages/:id/hps-payload?lang=fr\|en` | `regulatory_affairs` | — | champs a) à l) prêts à copier | — |
| POST | `/discontinuations` · `/discontinuations/:id/posting` · `/minister-notice` | `regulatory_affairs` | décision signée, preuve | `Discontinuation` | `supply.discontinuation.decided`, `supply.discontinuation.posted`, `supply.discontinuation.minister_notified` |
| GET | `/no-sale-watch` | `regulatory_affairs` | — | DIN, dernière vente, échéance | — |
| POST | `/authority-requests` · `/authority-requests/:id/respond` | `regulatory_affairs`, `qa` | autorité, base, `receivedAt`, `dueAt` | `AuthorityRequest` (+ réponse générée depuis les stocks) | `supply.authority_request.received` |
| POST | `/rsd/incidents` | `qp_rsd`, `qa` | `knowledgeAt`, installation, lignes | `RsdIncident` (+ échéances) | `supply.rsd_incident.detected` |
| POST | `/rsd/incidents/:id/qualify` | `qp_rsd` | `type`, explication, seuil | `RsdIncident` | `supply.rsd_incident.qualified` |
| POST | `/rsd/incidents/:id/police-report` | `qp_rsd` | service, n° de dossier, heure | `RsdIncident` | `supply.rsd_incident.police_reported` |
| POST | `/rsd/incidents/:id/hc-report` | `qp_rsd` | canal, référence, `documentVersionId` | `RsdIncident` + `Submission` | `supply.rsd_incident.reported` |
| POST | `/rsd/incidents/:id/amend` · `/close` | `qp_rsd` | explication, `esign: EsignProof` | `RsdIncident` | `supply.rsd_incident.closed` |
| GET/POST | `/rsd/loss-thresholds` | `qp_rsd` (créer), `qa` (approuver) | seuil, justification | `Threshold` | — |
| POST | `/rsd/physical-counts` | `qp_rsd` | installation, `asOf`, lignes, deux `Person` | `InventorySnapshot` signé | `supply.rsd_count.signed` |
| POST | `/rsd/monthly-reports/:period/generate` | `qp_rsd` | installation | brouillon + lignes + écarts | `supply.rsd_monthly_report.generated` |
| POST | `/rsd/monthly-reports/:id/sign` · `/submit` · `/revise` | `qp_rsd` | `esign: EsignProof` | rapport `signed` / `submitted` / nouvelle version | `supply.rsd_monthly_report.submitted` |
| GET | `/rsd/registers/:kind?from&to` | `qp_rsd`, `qa`, `read_only_auditor` | `kind` ∈ receipts, sales, storage, orders, shipments, explained_losses, destructions, returns | export CSV/PDF (art. 75 à 84) | `supply.register.exported` (audit) |
| POST | `/rsd/destructions` · `/:id/request` · `/:id/authorization` · `/:id/perform` · `/:id/declaration` | `qp_rsd` | selon l'étape | `Destruction` | `supply.destruction.requested`, `supply.destruction.authorized`, `supply.destruction.recorded` |
| POST | `/returns` · `/returns/:id/authorize` · `/receive` · `/qa-decision` | `qa`, `qp_rsd` | selon l'étape ; `writtenOrder` obligatoire si `controlled` | `Return` | `supply.return.authorized`, `supply.return.received`, `supply.return.disposed` |
| POST | `/written-orders` | `qp_rsd` | contrepartie, base, lignes, `esign: EsignProof` | `WrittenOrder` + PDF | `supply.written_order.signed` |
| GET | `/dashboard` | tous | installation, période | indicateurs du §9 | — |

Codes d'erreur métier : `409 M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY`, `409 M4_TYPE1_NON_RESPONDERS`, `409 M4_MONTHLY_UNRECONCILED_VARIANCE`, `409 M4_DESTRUCTION_NOT_AUTHORIZED`, `422 M4_WITNESS_NOT_QUALIFIED`, `422 M4_KNOWLEDGE_AFTER_CREATION`, `422 M4_RETURN_MISSING_WRITTEN_ORDER`, `422 M4_EXPLAINED_LOSS_OVER_THRESHOLD`.

---

## 8. Événements

Schémas : `packages/contracts/events/m4/*.ts`. Charges utiles **sans PII** (identifiants seulement ; le consommateur lit le détail par l'API avec ses permissions).

**Publiés**

| Événement | Charge utile | Consommateurs |
|---|---|---|
| `supply.import.batch_accepted` | `{batchId, kind, periodStart, periodEnd, periodClosed, facilityLicenceId?}` | M4 (recalcul des signaux, du registre, du rapport mensuel) |
| `supply.complaint.received` | `{complaintId, number, receivedAt, productPresentationId, lotId?}` | M0 (recherche) |
| `supply.complaint.adverse_event_detected` | `{complaintId, number, receivedAt (jour 0 M1), productPresentationId, lotId?}` | **M1** (création du cas) |
| `supply.complaint.closed` | `{complaintId, capaRef?}` | M7 (indicateurs qualité) |
| `supply.hha.decided` | `{hhaId, decision, proposedClass?, decidedAt}` | M2 (signaux) |
| `supply.recall.decided` | `{recallId, number, recallClass, decisionAt, lotIds[], productPresentationIds[], causesShortage}` | M0 (échéances), M2, M5, M6 |
| `supply.recall.hc_report_prepared` | `{recallId, reportType, documentVersionId, deadlineId, submissionId}` | M7 (traçabilité) ; la transmission est demandée par `POST /api/v1/m6/submissions` (INT-02) |
| `supply.recall.launched` / `supply.recall.ended` / `supply.recall.closed` | `{recallId, at}` | M0, M5, M7 |
| `supply.shortage.confirmed` / `.posted` / `.updated` / `.resolved` / `.dismissed` | `{shortageId, productPresentationId, rule, status, at}` | M5 (statut commercial du DIN), M0 |
| `supply.discontinuation.decided` / `.posted` / `.minister_notified` | `{discontinuationId, productPresentationId, discontinuationDate}` | **M5** (passage du DIN en `dormant` ou `cancelled`), M6 |
| `supply.rsd_incident.detected` / `.reported` / `.closed` | `{incidentId, type, facilityLicenceId, knowledgeAt}` | M0 (astreinte), M7 |
| `supply.rsd_monthly_report.submitted` | `{reportId, period, version, isNil, isFinal}` | M6, M7 |
| `supply.destruction.recorded` | `{destructionId, lines:[{lotId, qtyUnits}]}` | M4 (registre, rapport mensuel) |
| `supply.return.disposed` | `{returnId, disposition}` | M4 (réconciliation du rappel) |

**Consommés**

| Événement | Émetteur | Effet dans M4 |
|---|---|---|
| `icsr.case.created` | M1 | Renseigne `M4Complaint.m1CaseId` si `sourceRef` = plainte |
| `icsr.case.special_situation_flagged` | M1 | Vol, perte, détournement ou contrefaçon d'une substance désignée : incident RSD `detected` (§3.1 E, étape 6) |
| `icsr.case.quality_issue_flagged` | M1 | Plainte qualité `received` liée au cas (contrefaçon, défaut, produit périmé) |
| `regwatch.shortage.detected` / `regwatch.recall.detected` (`matchedRole` = DIN Biomed) | M5 | Confirme que l'affichage HPS ou l'avis de rappel de Biomed est visible (M5 est le seul lecteur de l'API HPS et des rappels) |
| `submission.transmission.sent` / `submission.receipt.confirmed` / `submission.transmission.failed` | M6 | Met `met_at` sur l'échéance ; en cas d'échec, alerte immédiate et mode dégradé (§11) |
| `core.deadline.missed` | M0 | Écart qualité automatique, bandeau rouge, justification obligatoire |
| `core.presentation.din_status_changed` | M5 | Met à jour la surveillance des 12 mois sans vente ; interdit une pénurie sur un DIN `cancelled` |
| `homologation.authorization.status_changed` (sous-type licence RSD, `to` = expired ou cancelled ; ex-`m5.authorization.expired`) | M5 | Programme `M4_RSD_FINAL_REPORT_3M` |
| `safety.foreign_action.triaged` (rappel étranger) | M2 | Propose une ERS |

Noms alignés sur le registre `04_registres_transverses.md` §3 (préfixe de M4 : `supply`).

---

## 9. Écrans

| Écran | Contenu | Actions |
|---|---|---|
| **E1 Tableau de bord de conformité** | Tuiles : échéances ouvertes par règle (vert > 50 %, orange ≤ 50 %, rouge ≤ 25 % ou dépassée), compte à rebours en heures pour les règles de 24 et 72 h ; rappels en cours (% avisés, % répondants, % de quantités retrouvées) ; pénuries affichées et prochaine mise à jour ; DIN à ≥ 10 mois sans vente ; incidents RSD ouverts ; statut du rapport mensuel du mois courant et du mois précédent par installation ; dernier écart d'inventaire ; stock en attente de destruction (quantité, ancienneté) ; retours en quarantaine (ancienneté) ; plaintes ouvertes par ancienneté ; CAPA en retard ; fraîcheur des imports (dernier lot accepté par type, alerte > 24 h) ; date du dernier rappel simulé. | Filtres (installation, DIN, période) ; export PDF/A signé (preuve d'inspection) |
| **E2 File de travail M4** | Tâches et échéances personnelles (M0), triées par `due_at` | Ouvrir, réassigner (avec audit) |
| **E3 Plaintes : liste et détail** | Données, PII masqué, lot, tendance (plaintes du même lot et du même DIN), liens M1, ERS, incident RSD, chronologie | Trier, aviser le concédant, joindre, demander une ERS, clôturer (e-signature) |
| **E4 Évaluation des risques sanitaires** | Assistant : danger, exposition, probabilité × gravité → classe proposée ; 11 rubriques de l'annexe A ; quantités sur le marché (import) ; risque de pénurie | Revue médicale, décision signée |
| **E5 Rappel : poste de commande** | En-tête (classe, statut, compte à rebours 24 h, 72 h, avis aux clients) ; onglets : Lots, Avis à SC (FRM-0356, stratégie, communications, rapports), Destinataires, Communications, Efficacité, Retours et réconciliation, Rapport final, Audit | Générer le FRM-0356, envoyer par M6, consigner l'appel à SC, geler la liste, lancer (verrouillé sans la copie des communications), terminer, clôturer |
| **E6 Destinataires du rappel** | Tableau : client, niveau, lots et quantités expédiés, avisé le, canal, accusé, réponse, quantité retournée, relances | Envoi groupé (courriel, télécopie à confirmer), saisie des formulaires de retour, relances |
| **E7 Prévision des pénuries** | Par DIN : stock disponible, en transit, réceptions prévues (concédant), demande hebdomadaire, couverture en semaines, date de rupture projetée, courbe sur 26 semaines ; signaux | Confirmer, rejeter (justification signée), ouvrir une pénurie |
| **E8 Pénurie, cessation : détail** | Règle appliquée et échéance ; champs a) à l) en FR et EN avec contrôle de complétude ; historique des mises à jour ; preuves HPS ; avis aux grossistes, au CAG et à la RAMQ | Copier les champs, téléverser la preuve, déclarer un changement, déclarer la fin, convertir en cessation |
| **E9 Surveillance des DIN sans vente** | DIN, dernière vente, date de fin des 12 mois, échéance de 30 jours | Générer l'avis au ministre |
| **E10 Incidents RSD** | Liste avec compte à rebours (police 24 h, ministre 72 h) ; détail : qualification, lignes (substance, lot, quantités en unités et en mg), mandataire, transport, police, déclaration à SC, enquête | Qualifier, consigner le rapport de police, générer le PDF de déclaration, consigner la soumission au portail, modifier, clôturer |
| **E11 Inventaire physique** | Feuille de dénombrement générée (par emplacement, lot), saisie, écarts en temps réel par rapport au théorique | Signer (deux personnes), créer des incidents pour les écarts |
| **E12 Rapport mensuel RSD** | Par installation et par mois : lignes du §5, écarts, rattachement aux incidents ou aux pertes explicables, aperçu du modèle de la SSN, versions | Générer, rapprocher, signer, transmettre, réviser, produire un rapport « néant » |
| **E13 Destructions** | Stock en attente ; demandes ; autorisations ; calendrier ; déclaration commune | Créer la demande (signature RQ/RQS), consigner l'autorisation, saisir les témoins, signer la déclaration |
| **E14 Retours** | RA, commandes écrites, réceptions, quarantaine, décisions AQ | Autoriser, émettre la commande écrite (RSD), recevoir, décider |
| **E15 Registres RSD** | Vues des art. 75 à 84 par période et par installation | Exporter (CSV, PDF/A), avec trace d'audit |
| **E16 Imports** | Lots reçus, statut, erreurs par ligne, différences avec le lot précédent, rapprochement solde d'ouverture + mouvements = solde de clôture | Téléverser, accepter, rejeter, remplacer |
| **E17 Paramètres M4** | Seuils de perte explicable, horizon de prévision, stock de sécurité, délais SOP, listes d'astreinte, adresses de destination (configurables, avec version) | Modifier (audit + raison) |

Tous les libellés passent par i18n (`m4.*`). Les écrans E10 à E15 ne sont visibles que pour `qp_rsd`, `qa` et `read_only_auditor`.

---

## 10. Documents, gabarits et exports

Gabarits TipTap versionnés dans `packages/documents/templates/m4/`, en FR et en EN, avec champs fusionnés depuis les entités. Exports par M0 : DOCX et PDF/A ; XLSX pour le rapport mensuel si le modèle de la SSN est un classeur (à confirmer).

| Gabarit | Champs fusionnés principaux | Format | Signatures |
|---|---|---|---|
| `m4.hha` Évaluation des risques sanitaires | source, danger, exposition, probabilité, gravité, classe proposée, annexe A, quantités | DOCX, PDF/A | `authored` (AQ), `reviewed` (médical), `approved` (responsable AQ) |
| `m4.frm0356` Données du FRM-0356 | sect. 1 : type de rapport ; sect. 2 : marque, type de produit, DIN, classe, étendue, raison, dates (décelé, décision, début, fin prévue) ; sect. 3 : Biomed, personnes-ressources, activité réglementée, adresse ; sect. 4 : nom propre, lot, dates de fabrication et d'expiration, dates de distribution, forme, concentration, emballage, GTIN, quantités fabriquées ou importées, distribuées au Canada, exportées, restantes, répartition géographique, pénurie oui/non, autres mesures ; sect. 5 : fabricant ou concédant ; sect. 6 : pièces jointes ; n° de licence | PDF (remplissage du formulaire officiel si ses champs sont remplissables, à confirmer ; sinon annexe de données jointe au formulaire rempli à la main) | `submitted` (AQ) |
| `m4.recall_strategy` Stratégie et plan d'action (72 h) | niveaux, justification, échéancier, communications, vérifications d'efficacité, mesures préventives | DOCX, PDF/A | `approved` |
| `m4.recall_letter` « Rappel urgent de médicament » (annexe B) | date, produit, dosage, lots, expiration, danger, classe, mesures, échéancier de réponse, personne-ressource | PDF/A, **FR et EN** | `approved` |
| `m4.recall_return_form` Formulaire de retour (annexe B) | date limite, coordonnées de retour, client, produit, lots, quantités, signature autorisée | PDF/A (remplissable) | — (signé par le client) |
| `m4.recall_notice_ramq` · `m4.recall_notice_wholesalers` · `m4.recall_notice_cag` | DIN, lots, classe, mesures, substitution suggérée | PDF/A | `approved` |
| `m4.recall_public_communication` | communiqué public (types I et II) | DOCX | `approved` |
| `m4.recall_preliminary_report` · `m4.recall_final_report` | réconciliation par lot, vérifications d'efficacité, date de fin, confirmation de l'avis à tous les destinataires, cause fondamentale, CAPA | DOCX, PDF/A | `approved`, `submitted` |
| `m4.complaint_report` | plainte, enquête, réponse du concédant, cause, CAPA | PDF/A | `approved` |
| `m4.shortage_hps_fields` | champs a) à l) (pénurie) ou a) à i) + j), k) (cessation), FR et EN | Texte à copier + PDF/A (preuve) | — |
| `m4.shortage_notice_clients` | avis aux grossistes, au CAG, aux hôpitaux et à la RAMQ | PDF/A | `approved` |
| `m4.discontinuation_minister_notice` (C.01.014.7) | DIN, date de cessation, DLU la plus tardive, lot | PDF/A | `submitted` |
| `m4.no_sale_notice` (C.01.014.71) | DIN, date de la dernière vente | PDF/A | `submitted` |
| `m4.stock_info_response` (A-29.01, art. 60.0.6) | stocks et commandes en souffrance par DIN | XLSX, PDF/A | `submitted` |
| `m4.rsd_loss_theft_report` | données du formulaire de perte ou de vol : installation, n° de licence, type, dates, substances, quantités, circonstances, police, mandataire, transport ; **sans PII** | PDF (aide à la saisie au portail ou envoi du PDF officiel) | `submitted` (RQ) |
| `m4.rsd_suspicious_tx_report` (art. 69) | identités, transaction, motifs | PDF/A | `submitted` |
| `m4.rsd_physical_count` | feuille de dénombrement + résultat | PDF/A | 2 signatures (`authored`, `reviewed`) |
| `m4.rsd_monthly_report` | modèle de la SSN (à intégrer à la réception) ; page couverture ; lignes par substance et produit fini ; inventaire physique ; pertes explicables | XLSX + PDF/A | `authored` + `submitted` (RQ ou RQS) |
| `m4.rsd_monthly_nil` | page couverture « néant » | PDF/A | `submitted` |
| `m4.rsd_destruction_request` (art. 73) | adresse, n° de licence, date prévue, méthode, substances, DIN, quantités, valeur marchande, personnes proposées, attestation | PDF/A | `authored` (RQ ou RQS) + attestation |
| `m4.rsd_destruction_declaration` (art. 71, 72) | exécutant, 2 témoins (nom, titre en lettres moulées), adresse, date, méthode, substances, quantités | PDF/A | 3 signatures ; **signature manuscrite numérisée en plus de l'e-signature tant que le BSC n'a pas confirmé l'e-signature** (indicateur `m4.rsd.wetInkDestruction = true`) |
| `m4.rsd_written_order_return` (art. 92(3), 56) | Biomed (distributeur) et contrepartie, date, substance ou produit fini, quantité, mention « destruction » le cas échéant | PDF/A | `approved` (RQ ou RQS) |
| `m4.rsd_registers_export` | registres des art. 75 à 84 | CSV, PDF/A | — (horodatage, hachage) |
| `m4.mock_recall_report` | lot, durée de traçabilité, constats | PDF/A | `approved` |

Toute version signée est verrouillée (WORM) ; le hachage SHA-256 figure en pied de page.

---

## 11. Intégrations externes

### 11.1 Destinations réglementaires

| Destination | Usage | Adresse ou URL | Format | Mode | Erreur, mode dégradé |
|---|---|---|---|---|---|
| SC, Unité Est de la conformité des produits de santé | FRM-0356, stratégie, communications, rapports (rappels) | qoc-coq@hc-sc.gc.ca ; 1-800-561-3350 ; 1001, rue Saint-Laurent Ouest, Longueuil | PDF par courriel | M6 (`authority = HC_ROEB`, `channel = email`) | Échec d'envoi → alerte immédiate ; envoi manuel depuis la boîte de Biomed, puis téléversement de la preuve |
| Site HPS | Pénuries et cessations | https://healthproductshortages.ca | Saisie web ; API en lecture seulement | **Manuel** (aucune API de dépôt annoncée) : M4 fournit les champs à copier, l'utilisateur affiche et téléverse la preuve (n° HPS, capture). Vérification que l'affichage est visible : par l'événement `regwatch.shortage.detected` du connecteur M5 (M5-17), seul lecteur de l'API HPS | Site indisponible → courriel horodaté à drug.shortages-penurie.de.medicament@hc-sc.gc.ca (preuve de diligence) et nouvel essai ; à confirmer avec SC |
| SC, ministre (C.01.014.7, C.01.014.71, C.01.014.93) | Avis de cessation, absence de vente, réponses | **Adresse à confirmer** (unité des pénuries ou Bureau des présentations) | PDF | M6 | Envoi manuel + preuve |
| Portail SSCP (BSC) | Pertes et vols | https://ocs-bsc.hc-sc.gc.ca/CSPSPortal-PortailSSCP/LandingPage-PageDAccueil/Home | Saisie web (CléGC ou partenaire de connexion) | **Manuel** : M4 fournit les champs, la « personne officielle » soumet, puis consigne la référence | Portail indisponible → PDF officiel à ocs.reporting-rapporter.bsc@hc-sc.gc.ca |
| BSC, Section de surveillance nationale | Rapport mensuel | ocscontrolleddrugsreport-rapportsustancescontrolleesbsc@hc-sc.gc.ca | Modèle de la SSN (format à confirmer) | M6 (`authority = HC_OCS`, `email`) | Envoi manuel + preuve |
| BSC, destruction | Demandes de destruction | destructions@hc-sc.gc.ca | PDF | M6 | Envoi manuel |
| BSC, conformité nationale | Transactions douteuses | compliance-conformite@hc-sc.gc.ca | PDF | M6 | Envoi manuel |
| BSC, licences et permis | Perte d'une licence ou d'un permis | cds-sdc@hc-sc.gc.ca ; permitspermis@hc-sc.gc.ca (à confirmer, cf. revision.md E-1) | PDF | M6 | Envoi manuel |
| Corps policier | Vol | Service de police du lieu (configurable par installation) | Téléphone ou en ligne | Manuel ; M4 consigne le n° de dossier | — |
| RAMQ / MSSS | Avis de rupture, de rappel, de cessation ; réponse aux demandes de stocks (24 h) | Coordonnées des fabricants **à confirmer** | PDF, XLSX | M6 (`authority = RAMQ`) | Envoi manuel + preuve |
| Grossistes, CAG, hôpitaux, pharmacies | Avis de rappel et de pénurie | `M4Customer.recallContactEmail` | Courriel + PDF/A ; télécopie et EDI à confirmer | Service d'envoi de M0 (`notifications`) ou M6 ; accusés par lien unique sans PII | Rebond → tâche d'appel téléphonique consignée |
| Concédants (ex. Rusan Pharma) | Plaintes, prévisions d'approvisionnement | Selon l'entente qualité | Courriel ; fichier de prévisions (§11.3) | Manuel ou SFTP | — |

### 11.2 Mode dégradé général
Si BioVigil est indisponible, les déclarations de 24 et 72 h se font selon la procédure papier de M7 (formulaires PDF hors ligne conservés dans le classeur d'urgence) ; à la reprise, saisie a posteriori avec `knowledge_at` réel et pièces jointes, l'audit marque `entered_after_outage = true`.

### 11.3 Contrat d'import des données de stocks, de ventes et d'approvisionnement

**Transport.** (1) API : `POST /api/v1/m4/imports` (compte de service OIDC, jeton à durée courte) ; (2) SFTP hébergé au Canada (`/inbound/m4/<kind>/`), relevé toutes les 15 minutes ; (3) téléversement manuel (E16). **Fréquence :** `stock_movements`, `sales`, `inventory_snapshot`, `backorders` : quotidienne avant 06 h 00 (heure de l'Est), delta du jour précédent ; **clôture du mois** : fichier `stock_movements` avec `period_closed = true` et `inventory_snapshot` du dernier jour, au plus tard le 3 du mois suivant ; `licensor_supply` et `demand_forecast` : hebdomadaire ; `customers` : à chaque changement (complet ou delta).
**Format.** CSV RFC 4180, UTF-8 sans BOM, séparateur `,`, en-tête obligatoire, décimales avec `.`, dates ISO 8601 (`AAAA-MM-JJ`), horodatages ISO 8601 avec décalage (`2027-01-31T23:59:00-05:00`) ; ou JSON Lines avec les mêmes champs. Nom : `<kind>_<AAAAMMJJ>_<seq>.csv` + manifeste `<même nom>.manifest.json` : `{schemaVersion: "m4-import/1.0", kind, periodStart, periodEnd, periodClosed, facilityLicenceNumber?, rowCount, sha256}`.
**Idempotence.** `sha256` unique par lot ; `erp_movement_id` + `type` unique par mouvement ; un lot qui remplace un autre porte `supersedes` (seulement avant l'acceptation d'un rapport mensuel signé de la période ; après, une **correction** se fait par mouvement inverse avec `correction_of`).
**Validation.** Bloquante : en-tête ou type invalide ; DIN inconnu de `ProductPresentation` ; lot inconnu sans `expiry_date` ; quantité nulle ; date hors période ; doublon ; sortie qui rend un solde négatif par lot et emplacement ; manifeste ou hachage incohérent. Avertissement : vente d'une substance désignée sans `written_order_ref` (REQ-M4-061) ; client d'un type non permis par l'art. 50 ; distributeur sans licence RSD vérifiée ; réception d'une substance désignée comptée plus de 24 h après l'arrivée (`M4_RSD_RECEIPT_COUNT_24H`). Un lot qui contient une erreur bloquante est **rejeté en entier**.
**Rapprochement de clôture.** Pour chaque lot et emplacement : solde d'ouverture (inventaire du mois précédent) + Σ mouvements = solde théorique de clôture ; comparaison avec l'inventaire physique signé (E11). Écart ≠ 0 → bloque le rapport mensuel (§3.2).
**Conversion.** `qty_base_mg = qty_units × substance_amount_per_unit_mg` (données de teneur et de format du DIN ; champs demandés à M0 par M4-00 : `units_per_pack`, `substance_amount_per_unit_mg`, `base_unit`).

Fichiers et colonnes (O = obligatoire) :

| Fichier (`kind`) | Colonnes |
|---|---|
| `stock_movements` | `erp_movement_id` O ; `movement_type` O (valeurs de `M4MovementType`) ; `occurred_at` O ; `facility_licence_number` O pour une substance désignée ; `din` O ; `lot_number` O ; `expiry_date` O ; `qty_units` O (signé) ; `location_from`, `location_to` ; `customer_external_id` (O pour une vente, un retour, une exportation) ; `document_ref` ; `written_order_ref`, `written_order_date` (O pour la vente d'une substance désignée) ; `carrier`, `tracking_number` ; `reason_code` (ajustement, perte) ; `correction_of` |
| `sales` (si l'ERP sépare les ventes) | `invoice_number` O ; `invoice_line` O ; `invoice_date` O ; `ship_date` O ; `customer_external_id` O ; `din` O ; `lot_number` O ; `qty_units` O ; `unit_price_cad` ; `is_sample` O ; `written_order_ref` ; `erp_movement_id` (lien) |
| `inventory_snapshot` | `as_of` O ; `facility_licence_number` ; `din` O ; `lot_number` O ; `location` O ; `qty_units` O ; `is_physical_count` O ; `counted_by_employee_id` (sans nom) |
| `backorders` | `as_of` O ; `din` O ; `customer_external_id` O ; `qty_units_backordered` O ; `order_date` O |
| `customers` | `customer_external_id` O ; `customer_type` O ; `legal_name` O ; `address` O ; `province` O ; `rsd_licence_number` ; `professional_licence_no` ; `recall_contact_email` O ; `contact_name`, `contact_email` (PII) ; `ramq_wholesaler` ; `active` O |
| `licensor_supply` | `licensor_code` O ; `din` O ; `expected_receipt_week` O ; `qty_units` O ; `status` O (`planned`, `confirmed`, `shipped`, `delayed`, `cancelled`) ; `delay_reason` ; `lot_number` (si connu) |
| `demand_forecast` | `din` O ; `week_start` O ; `qty_units` O |

**Calcul de la couverture (lot M4-12).** Demande hebdomadaire `D` = prévision importée si elle existe, sinon moyenne mobile des ventes sur 13 semaines (hors échantillons), majorée des commandes en souffrance. Solde projeté semaine `w` : `S(w) = S(w−1) + réceptions_confirmées_ou_planifiées(w) − D(w)`, avec `S(0)` = stock disponible (hors quarantaine et rappels). Date de rupture projetée = première semaine où `S(w) < stock_de_sécurité` (paramètre par DIN, 0 par défaut). Signal si cette date ≤ aujourd'hui + 26 semaines, si un statut `delayed`/`cancelled` réduit la couverture sous 26 semaines, si un rappel touche > X % du stock (paramètre), ou si les commandes en souffrance dépassent 0 depuis plus de 2 jours (paramètre). Un signal avec date de rupture > 6 mois déclenche la règle `M4_SHORTAGE_ANTICIPATED_GT6M`.

---

## 12. Piste d'audit et validation

**Audité (`audit.record`)** : création, modification (avant/après), changement d'état, suppression logique de chaque entité M4 ; démasquage de PII (qui, quand, pourquoi) ; acceptation, rejet et remplacement d'un lot d'import ; modification des paramètres (seuils, horizon, délais SOP, adresses, indicateurs) ; génération et export d'un document, d'un registre ou du tableau de bord ; préparation, envoi et échec d'une soumission ; preuve HPS ou portail téléversée ; dérogation, rejet de signal, prolongation d'échéance ; toute saisie `knowledge_at` antérieure à la création (raison obligatoire).

**Contrôles de validation propres à M4 (pour M7)**
1. **Moteur d'échéances** : tests unitaires de toutes les règles du §6, y compris les bornes (exactement 6 mois et 12 mois, fin de mois, 29 février, changement d'heure de mars et de novembre, minuit en heure de l'Est vs UTC) ; couverture ≥ 95 % sur `packages/contracts/deadlines/m4.ts` et `selectShortageRule`.
2. **Génération du rapport mensuel** : jeu de données synthétique de référence (12 mois, 3 installations fictives, 6 DIN désignés) avec résultats attendus calculés à la main ; double calcul indépendant (SQL et TypeScript) qui doit concorder à 0,000001 mg près.
3. **Liste des destinataires** : pour un lot de test, la liste générée contient exactement les clients des ventes importées (aucun oubli, aucun doublon), y compris les échantillons.
4. **Intégrité des imports** : hachage, rejet complet des lots invalides, immuabilité des mouvements (test du déclencheur).
5. **Verrous** : lancement du rappel sans copie à SC, clôture d'un rappel de type I avec non-répondants, rapport mensuel non rapproché, destruction sans autorisation, témoin non qualifié, retour RSD sans commande écrite : tous refusés.
6. **PII** : aucun PII dans les journaux, les événements, les courriels et le gabarit de perte ou de vol (test automatisé par motif).
7. **Fuseau** : stockage en UTC, affichage en America/Toronto, échéances de jours à 23 h 59 (heure de l'Est).
8. **Rappel simulé** : exécution annuelle du scénario de bout en bout (Playwright) sur des données synthétiques, versée au dossier de validation.

---

## 13. Tests d'acceptation

Fichier : `apps/api/tests/acceptance/m4/*.feature`.

```gherkin
# language: fr
Fonctionnalité: Rappels de drogues

  @REQ-M4-001 @REQ-M4-006
  Scénario: Échéance de 24 h à la décision de rappel
    Étant donné une ERS signée le "2027-03-10T14:05:00-05:00" avec la décision "rappel" et la classe "II"
    Quand le rappel est créé
    Alors une échéance "M4_RECALL_HC_INITIAL_24H" existe avec due_at "2027-03-11T14:05:00-05:00"
    Et une échéance "M4_RECALL_HC_STRATEGY_72H" existe avec due_at "2027-03-13T14:05:00-05:00"

  @REQ-M4-002
  Scénario: Lancement bloqué sans copie des communications à Santé Canada
    Étant donné un rappel "hc_notified" dont la lettre de rappel n'a pas été transmise à SC
    Quand l'utilisateur "qa" lance le rappel
    Alors la réponse est 409 "M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY"
    Et le statut reste "hc_notified"

  @REQ-M4-007
  Scénario: Avis aux clients d'un rappel de type I dans les 24 h suivant l'avis à SC
    Étant donné un rappel de classe "I" dont le FRM-0356 initial a été envoyé le "2027-03-10T16:00:00-05:00"
    Alors une échéance "M4_RECALL_CUSTOMER_NOTICE_T1_24H" a due_at "2027-03-11T16:00:00-05:00"
    Et elle n'est respectée que lorsque tous les destinataires ont notified_at renseigné

  @REQ-M4-009 @REQ-M4-010
  Scénario: Fin d'un rappel de type I refusée s'il reste des non-répondants
    Étant donné un rappel de classe "I" "in_progress" avec 1 destinataire sans accusé
    Quand le responsable AQ termine le rappel sans dérogation signée
    Alors la réponse est 409 "M4_TYPE1_NON_RESPONDERS"

  @REQ-M4-004
  Scénario: Rapport final 30 jours après la fin
    Étant donné un rappel terminé le "2027-04-30"
    Alors l'échéance "M4_RECALL_FINAL_REPORT_30D" est le "2027-05-30" à 23 h 59, heure de l'Est

  @REQ-M4-014
  Scénario: Liste des destinataires complète depuis les ventes importées
    Étant donné des ventes importées du lot "L123" à 3 grossistes et 2 hôpitaux, dont 1 échantillon
    Quand la liste des destinataires est générée pour "L123" avec les échantillons
    Alors elle contient exactement 5 clients avec leurs quantités par lot

Fonctionnalité: Plaintes qualité

  @REQ-M4-019
  Scénario: Une plainte avec un effet indésirable crée un cas M1 avec le même jour 0
    Étant donné une plainte reçue le "2027-02-01T09:00:00-05:00"
    Quand elle est triée avec "hasAdverseEvent" à vrai
    Alors l'événement "supply.complaint.adverse_event_detected" est publié avec receivedAt "2027-02-01T09:00:00-05:00"
    Et l'événement ne contient aucun champ PII

  @REQ-M4-018
  Scénario: Un retour du marché est dirigé par défaut vers la destruction
    Étant donné un retour commercial reçu et mis en quarantaine
    Quand l'AQ ouvre la décision sans évaluation écrite
    Alors la seule disposition proposée est "destroy"

Fonctionnalité: Pénuries et cessations

  @REQ-M4-021 @REQ-M4-022
  Scénario: Choix de la règle selon l'horizon de la pénurie prévue
    Étant donné un signal du "2027-01-15" avec une rupture projetée le "2027-09-01"
    Quand la pénurie est confirmée
    Alors la règle "M4_SHORTAGE_ANTICIPATED_GT6M" s'applique avec due_at le "2027-03-01"
    Mais si la rupture projetée est le "2027-06-01", la règle "M4_SHORTAGE_ANTICIPATED_LE6M_5D" s'applique avec due_at le "2027-01-20"

  @REQ-M4-024 @REQ-M4-025
  Scénario: Mises à jour et fin dans les 2 jours
    Étant donné une pénurie affichée
    Quand un changement de date de fin est constaté le "2027-05-03"
    Alors une échéance "M4_SHORTAGE_UPDATE_2D" est créée pour le "2027-05-05"

  @REQ-M4-027 @REQ-M4-028
  Scénario: Cessation décidée moins de 12 mois à l'avance
    Étant donné une décision de cessation le "2027-02-10" pour le "2027-08-31"
    Alors l'échéance "M4_DISCONTINUATION_LE12M_5D" est le "2027-02-15"
    Et l'échéance "M4_DISCONTINUATION_MINISTER_30D" est le "2027-09-30"

  @REQ-M4-029
  Scénario: Absence de vente pendant 12 mois
    Étant donné un DIN dont la dernière vente importée est le "2026-12-15"
    Alors une alerte préventive est créée le "2027-10-15"
    Et l'échéance "M4_NO_SALE_12M_MINISTER_30D" est le "2028-01-14"

Fonctionnalité: Incidents de substances désignées

  @REQ-M4-040 @REQ-M4-041
  Scénario: Vol déclaré à la police en 24 h et au ministre en 72 h
    Étant donné un incident RSD avec knowledge_at "2027-03-05T22:30:00-05:00"
    Quand il est qualifié de "theft"
    Alors l'échéance "M4_RSD_THEFT_POLICE_24H" a due_at "2027-03-06T22:30:00-05:00"
    Et l'échéance "M4_RSD_THEFT_MINISTER_72H" a due_at "2027-03-08T22:30:00-05:00"

  @REQ-M4-042 @REQ-M4-047
  Scénario: Incident non qualifié traité prudemment
    Étant donné un écart d'inventaire créé sans qualification
    Alors les échéances "M4_RSD_THEFT_POLICE_24H" et "M4_RSD_LOSS_MINISTER_72H" sont programmées
    Et elles sont annulées avec justification si l'incident est qualifié "explained_loss" sous le seuil

  @REQ-M4-046
  Scénario: Perte qualifiée d'explicable au-delà du seuil refusée
    Étant donné un seuil de 0,5 % pour la réception du DIN "02XXXXXX"
    Quand une perte de 1,2 % est qualifiée de "explained_loss"
    Alors la réponse est 422 "M4_EXPLAINED_LOSS_OVER_THRESHOLD"

  @REQ-M4-050 @REQ-M4-051
  Scénario: Rapport mensuel « néant »
    Étant donné une installation sans aucun mouvement en "2027-02"
    Quand le rapport de "2027-02" est généré
    Alors il est marqué isNil et ne contient que la page couverture
    Et son échéance "M4_RSD_MONTHLY_REPORT_15D" est le "2027-03-15" à 23 h 59

  @REQ-M4-050 @REQ-M4-052
  Scénario: Rapport mensuel bloqué par un écart non rattaché
    Étant donné un inventaire physique signé qui diffère de 10 unités du théorique
    Quand le RQ demande la signature du rapport
    Alors la réponse est 409 "M4_MONTHLY_UNRECONCILED_VARIANCE"

  @REQ-M4-055 @REQ-M4-056
  Scénario: Destruction sur place avec témoins qualifiés
    Étant donné une destruction autorisée par SC
    Quand l'exécution est saisie avec deux témoins dont aucun n'est RP, RQ ou RQS
    Alors la réponse est 422 "M4_WITNESS_NOT_QUALIFIED"

  @REQ-M4-059
  Scénario: Retour d'une pharmacie sans commande écrite de Biomed
    Étant donné un retour d'une substance désignée par une pharmacie
    Quand il est autorisé sans commande écrite signée
    Alors la réponse est 422 "M4_RETURN_MISSING_WRITTEN_ORDER"

  @REQ-M4-061
  Scénario: Vente importée sans commande écrite signalée
    Étant donné un fichier stock_movements avec une vente de Bio-Oxycodone sans written_order_ref
    Quand le lot est validé
    Alors un avertissement "W_MISSING_WRITTEN_ORDER" est produit et apparaît au tableau de bord

  @REQ-M4-070
  Scénario: Aucun PII dans la déclaration de perte ou de vol
    Étant donné un incident lié à une plainte contenant le nom d'un patient
    Quand le gabarit "m4.rsd_loss_theft_report" est rendu
    Alors le document ne contient aucun champ PII
```

---

## 14. Lots de travail pour agents Claude Code

Racines : API `apps/api/src/m4-recalls/` ; interface `apps/web/app/[locale]/m4/` ; tâches `apps/worker/src/m4/` ; schéma `packages/db/schema/m4/` ; contrats `packages/contracts/{m4,events/m4,deadlines/m4.ts}` ; gabarits `packages/documents/templates/m4/` ; tests `apps/api/tests/acceptance/m4/`. **P** = parallélisable avec les autres lots de la même vague.

| ID | Titre | Description courte | Dépend de | Fichiers possédés | Estimation (j-agent) | Critères de fin | Vague / P |
|---|---|---|---|---|---|---|---|
| M4-00 | Demandes de contrat | Rédiger les demandes à M0 : unités `hours`, `business_days`, `months` et décalages négatifs du moteur d'échéances ; rappels par heures et astreinte ; champs de format du DIN (`units_per_pack`, `substance_amount_per_unit_mg`) ; `Submission.authority` pour HPS ; relations inverses Prisma ; noms d'événements avec M1, M2, M5 et M6. **Tranchées le 2026-11-28** (04 §1) : le lot se limite à consigner les décisions dans `docs/contract-requests/` | — | `docs/contract-requests/2026-11-28-m4-*.md` | 0,5 | Demandes déposées ; réponse de M0 consignée | 0 |
| M4-01 | Schéma commun M4 et imports | `m4_imports.prisma` (lots, clients, mouvements, inventaires, prévisions), FK SQL vers le socle, déclencheurs d'immuabilité, données de départ | M0 core | `packages/db/schema/m4/m4_imports.prisma`, `packages/db/migrations/*_m4_01_*` | 1,5 | Migration appliquée ; tests du déclencheur | 1 · P |
| M4-02 | Règles d'échéance M4 | `deadlines/m4.ts` : toutes les règles du §6, `selectShortageRule`, `selectDiscontinuationRule`, calendrier des jours fériés (QC et fédéraux) pour le mode jours ouvrables | M4-00 (mode dégradé : implémentation locale si le contrat tarde) | `packages/contracts/deadlines/m4.ts`, `packages/contracts/deadlines/__tests__/m4.*` | 2 | Couverture ≥ 95 % ; cas limites du §12-1 | 1 · P |
| M4-03 | Contrat d'import (schémas) | Schémas Zod et manifeste des 7 fichiers ; analyseur CSV/JSONL ; codes d'erreur ; conversion en mg | M4-01 | `packages/contracts/m4/import/**` | 1,5 | Jeux de fichiers valides et invalides testés | 2 · P |
| M4-04 | Pipeline d'import | Endpoint `/imports`, relève SFTP, cycle de vie du lot, idempotence, remplacement, correction, rapprochement de clôture, `supply.import.batch_accepted` | M4-03 | `apps/api/src/m4-recalls/imports/**`, `apps/worker/src/m4/imports/**` | 2,5 | Rejet complet si erreur bloquante ; rapprochement exact sur le jeu de référence | 3 |
| M4-05 | Plaintes : domaine et API | `m4_complaints.prisma` (plainte), états, API, PII chiffré, événement vers M1, échéances SOP | M4-01, M4-02 | `packages/db/schema/m4/m4_complaints.prisma` (modèle `M4Complaint`), `apps/api/src/m4-recalls/complaints/**` | 2 | Scénarios REQ-M4-016, -017, -019 verts | 2 · P |
| M4-06 | ERS | Modèle `M4HealthHazardAssessment` (même fichier que M4-05, ajouté après M4-05), assistant de classe, annexe A, décision signée qui crée le rappel | M4-05 | `apps/api/src/m4-recalls/hha/**`, gabarit `m4.hha` | 1,5 | Décision signée = `decisionAt` ; REQ-M4-005, -011 | 3 · P |
| M4-07 | Rappel : domaine, états, échéances | `m4_recalls.prisma`, machine à états, verrous, rapports à SC, lien M6, rappel ordonné, rappel simulé | M4-02, M4-06 | `packages/db/schema/m4/m4_recalls.prisma`, `apps/api/src/m4-recalls/recalls/core/**` | 3 | REQ-M4-001 à -006, -013, -015 ; verrou 409 testé | 4 |
| M4-08 | Rappel : destinataires et communications | Génération de la liste depuis les ventes, gel signé, envoi groupé, accusés par lien unique, relances | M4-04, M4-07 | `apps/api/src/m4-recalls/recalls/consignees/**`, `apps/worker/src/m4/recall-notices/**` | 2,5 | REQ-M4-007, -014 ; liste exacte sur le jeu de test | 5 · P |
| M4-09 | Rappel : efficacité, réconciliation, rapport final | Vérifications, rapports préliminaires, réconciliation par lot (avec retours et destructions), fin et clôture | M4-07, M4-10 | `apps/api/src/m4-recalls/recalls/closeout/**` | 2 | REQ-M4-009, -010, -012 | 5 · P |
| M4-10 | Retours et commandes écrites | `m4_returns.prisma`, RA, commande écrite RSD (art. 92(3), 56), réception (RQ présent), quarantaine, décision AQ | M4-01 | `packages/db/schema/m4/m4_returns.prisma`, `apps/api/src/m4-recalls/returns/**`, gabarit `m4.rsd_written_order_return` | 2 | REQ-M4-018, -059, -060, -062, -063 | 2 · P |
| M4-11 | Gabarits documentaires | Tous les gabarits du §10 (FR et EN) et leurs champs fusionnés ; remplissage du FRM-0356 si possible | M0 documents | `packages/documents/templates/m4/**` (sauf ceux attribués à M4-06 et M4-10) | 3 | Rendu PDF/A validé ; relecture bilingue | 1 · P |
| M4-12 | Prévision des pénuries | Calcul de la couverture, signaux, tâche planifiée quotidienne, E7 | M4-04 | `apps/worker/src/m4/shortage-forecast/**`, `apps/api/src/m4-recalls/shortages/forecast/**` | 2 | Jeu de référence : dates de rupture exactes | 4 · P |
| M4-13 | Pénuries, cessations, absence de vente, demandes des autorités | `m4_shortages.prisma`, états, règles de sélection, champs HPS, preuves, C.01.014.7 et .71, RAMQ 24 h, consommation de `regwatch.shortage.detected` (M5) pour vérifier l'affichage | M4-01, M4-02 | `packages/db/schema/m4/m4_shortages.prisma`, `apps/api/src/m4-recalls/shortages/core/**` | 2,5 | REQ-M4-020 à -035 | 2 · P |
| M4-14 | Incidents RSD | `m4_rsd.prisma` (incidents, seuils), états, échéances 24 et 72 h, prudence `undetermined`, gabarits de perte ou vol et de transaction douteuse ; consommateur des alertes M1 (`icsr.case.special_situation_flagged`, `quality_issue_flagged`) et qualification `not_applicable` (INT-05) | M4-01, M4-02 | `packages/db/schema/m4/m4_rsd.prisma` (modèles incidents, seuils), `apps/api/src/m4-recalls/rsd/incidents/**` | 3 | REQ-M4-040 à -049 | 2 · P |
| M4-15 | Inventaire physique et rapport mensuel RSD | Modèles du rapport (ajoutés à `m4_rsd.prisma` après M4-16), dénombrement signé, génération, rapprochement, rapport « néant », révision, rapport final 85(2) | M4-04, M4-14, M4-16 | `apps/api/src/m4-recalls/rsd/monthly/**`, `apps/worker/src/m4/rsd-monthly/**` | 3 | REQ-M4-050 à -053 ; double calcul concordant | 4 |
| M4-16 | Destruction et registres RSD | Modèles de destruction (ajoutés à `m4_rsd.prisma` après M4-14), demande, autorisation, témoins, déclaration, exports des registres (art. 75 à 84) | M4-10, M4-14 | `apps/api/src/m4-recalls/rsd/destruction/**`, `apps/api/src/m4-recalls/rsd/registers/**` | 2,5 | REQ-M4-054 à -058 | 3 · P |
| M4-17 | Écrans plaintes, ERS, rappels | E3 à E6 | API de M4-05 à M4-09 (développement possible sur maquettes des contrats) | `apps/web/app/[locale]/m4/{complaints,hha,recalls}/**` | 3 | Playwright ; WCAG 2.1 AA ; i18n FR/EN | 4 · P |
| M4-18 | Écrans pénuries et imports | E7 à E9, E16, E17 | API de M4-04, M4-12, M4-13 | `apps/web/app/[locale]/m4/{shortages,imports,settings}/**` | 2,5 | Idem | 4 · P |
| M4-19 | Écrans RSD et retours | E10 à E15 | API de M4-10, M4-14 à M4-16 | `apps/web/app/[locale]/m4/{rsd,returns}/**` | 3 | Idem ; visibilité limitée par rôle | 4 · P |
| M4-20 | Tableau de bord de conformité | E1, E2, API `/dashboard`, export PDF/A signé | M4-02 + API de chaque domaine | `apps/api/src/m4-recalls/dashboard/**`, `apps/web/app/[locale]/m4/dashboard/**` | 2 | Indicateurs conformes au §9 | 5 · P |
| M4-21 | Intégration M6 et preuves | Contenus `Submission` par destination (§11.1), consommation des événements M6, mode dégradé manuel avec téléversement de preuve | M4-07, M4-13, M4-14, M4-15 | `apps/api/src/m4-recalls/submissions/**` | 1,5 | Chaque échéance passe à `met` sur `submission.transmission.sent` | 5 · P |
| M4-22 | Tests d'acceptation et traçabilité | Fichiers Gherkin du §13, étapes, jeux synthétiques, entrées de la matrice REQ | Tous | `apps/api/tests/acceptance/m4/**`, `docs/validation/m4/**` | 2 | 100 % des REQ couverts ; aucun PII réel | 6 |

**Parallélisme.** Vague 1 : M4-01, M4-02, M4-11 (3 agents). Vague 2 : M4-03, M4-05, M4-10, M4-13, M4-14 (5 agents). Vague 3 : M4-04, M4-06, M4-16. Vague 4 : M4-07, M4-12, M4-15, M4-17, M4-18, M4-19 (les écrans démarrent sur des maquettes des contrats Zod). Vague 5 : M4-08, M4-09, M4-20, M4-21. Vague 6 : M4-22. **Fichiers Prisma partagés** (`m4_complaints.prisma`, `m4_rsd.prisma`) : un seul lot à la fois les modifie, dans l'ordre indiqué ; chaque lot ajoute ses modèles et sa migration après la fusion du lot précédent (ordre pour `m4_rsd.prisma` : M4-14 → M4-16 → M4-15). Total estimé : 57 jours-agent (23 lots ; somme exacte des estimations après intégration du 2026-11-28).

---

## 15. Questions ouvertes

| # | Question | À qui | Valeur prudente en attendant (indicateur) |
|---|---|---|---|
| Q1 | Adresse du ministre pour les avis C.01.014.7 (cessation, 30 j) et C.01.014.71 (absence de vente) | SC, Unité des pénuries | Envoi à drug.shortages-penurie.de.medicament@hc-sc.gc.ca + affichage HPS |
| Q2 | Le jour 0 d'une pénurie prévue est-il la date du signal interne ou celle de la confirmation ? | SC (GUI-0120) | Date du signal (`m4.shortage.day0FromSignal = true`) |
| Q3 | Statut final de GUI-0120 (ébauche modifiée le 2026-07-31) : jours civils et représentant désigné | SC | Jours civils |
| Q4 | Existe-t-il une API de **dépôt** sur healthproductshortages.ca ? Documentation de l'API de lecture (blogue 52) | SC, exploitant du site | Mode manuel avec preuve |
| Q5 | Jours ouvrables du GUI-0039 : calendrier des jours fériés applicable | SC, Unité Est | Jours civils (`m4.deadlines.businessDays = false`) |
| Q6 | Le FRM-0356 en PDF comporte-t-il des champs remplissables (remplissage automatique) ? | Vérification technique | Annexe de données + saisie manuelle |
| Q7 | GUI-0039 renvoie encore à la partie G du RAD pour « l'autorisation de retour » des substances contrôlées, abrogée par le RSD : confirmer que la commande écrite de l'art. 92(3) ou 56 suffit pour un rappel | BSC | Commande écrite obligatoire pour tout retour RSD |
| Q8 | Retours des **hôpitaux** (art. 158) et des **praticiens** (art. 128) au distributeur d'origine : texte non vérifié | BSC ; lecture du RSD | Commande écrite obligatoire ; blocage si la base légale n'est pas sélectionnée |
| Q9 | Format exact du modèle de rapport mensuel de la SSN (XLSX ? unités ou mg ? présentation des pertes inexpliquées dans le rapprochement) | BSC, SSN | Générer XLSX + PDF ; quantités en unités et en mg |
| Q10 | Délai attendu pour soumettre un rapport mensuel révisé | BSC, SSN | 5 jours après la découverte |
| Q11 | Le jour 0 des art. 68 est-il la découverte par le mandataire (3PL) ou la prise de connaissance par Biomed ? | BSC ; avocat | Découverte par le mandataire (`m4.rsd.day0FromAgentDiscovery = true`) |
| Q12 | La déclaration de destruction et la commande écrite peuvent-elles être signées électroniquement (`@biovigil/esign`) ? | BSC | Signature manuscrite numérisée en plus (`m4.rsd.wetInkDestruction = true`) |
| Q13 | Adresses : cds-sdc@hc-sc.gc.ca (CS-GD-016) ou hc.cds-sdc.sc@canada.ca (politique) ; permitspermis@hc-sc.gc.ca ou hc.permitspermis.sc@canada.ca | BSC | Envoi aux deux adresses |
| Q14 | Les déclarations de perte ou de vol et la personne officielle du portail SSCP : le RQ peut-il en être le titulaire pour Biomed ? Profil CléGC de l'entreprise | BSC | RQ + RQS inscrits |
| Q15 | RAMQ : canal et obligation (ou pratique attendue) d'avis par le **fabricant** d'une rupture, d'un rappel ou d'une cessation ; effet d'une cessation sur l'engagement (prix garanti pendant la validité de la Liste) | RAMQ ; avocat | Avis écrit à la RAMQ pour tout événement touchant un DIN inscrit |
| Q16 | Obligations contractuelles d'avis aux grossistes et au CAG (délais, pénalités) | Biomed (contrats) | Avis dans le même délai que l'affichage HPS |
| Q17 | Délais de l'entente qualité avec chaque concédant (avis de plainte, de rappel, de rupture d'approvisionnement) | Biomed, Rusan Pharma et autres concédants | 24 h pour une plainte critique, 5 jours ouvrables sinon |
| Q18 | Fréquence du rappel simulé (GUI-0001 : « possible », sans fréquence) | Biomed (AQ) | Annuel |
| Q19 | Installation physique des stocks (Biomed ou 3PL) : le 3PL est-il mandataire (art. 4) ou distributeur autorisé distinct, et qui produit le rapport mensuel ? | Biomed ; BSC | Un rapport par licence RSD de Biomed |
| Q20 | Liste officielle des codes de raison de pénurie du site HPS | SC | Texte libre FR/EN + code interne |
| Q21 | Valeurs initiales des seuils de perte explicable (données à l'appui) et politique de conservation au-delà des minimums légaux | Biomed (AQ, RQ), M7 | Seuil 0 (toute perte traitée comme inexpliquée) ; aucune purge automatique |

---

## 16. Sources

Toutes consultées le **28 novembre 2026**.

| Réf. | Titre | URL |
|---|---|---|
| [S1] | RAD, art. C.01.051 (Rapports sur les rappels), à jour au 2026-11-12 | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.051.html |
| [S2] | Orientation : Guide pour le rappel de drogues, de produits de santé naturels et de biocides (GUI-0039), modifié le 2026-08-10 | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/retraits/guide-drogues-produits-sante-naturels/orientation.html |
| [S3] | GUI-0039 : Références, Nous joindre (bureaux régionaux) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/retraits/guide-drogues-produits-sante-naturels/references.html |
| [S4] | FRM-0356 : Formulaire de signalement du rappel d'une drogue ou d'un produit de santé naturel (PDF) | https://www.canada.ca/content/dam/hc-sc/documents/services/drugs-health-products/compliance-enforcement/recalls/guidance-drug-natural-health-products/FRM_0356_RecallReport_FR.pdf |
| [S5] | Politique sur les retraits/rappels de produits de santé (POL-0016), modifiée le 2026-02-04 | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/information-produits-sante/drogues/politique-retraits-rappels-0016/politique.html |
| [S6] | GUI-0039, annexe B (modèle de lettre de rappel et formulaire de retour) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/retraits/guide-drogues-produits-sante-naturels/annexe-b.html |
| [S7] | GUI-0039, annexe A (détermination de la nécessité médicale) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/retraits/guide-drogues-produits-sante-naturels/annexe-a.html |
| [S8] | RAD, art. C.02.012 | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.02.012.html |
| [S9] | Lignes directrices sur les BPF des drogues (GUI-0001), modifiées le 2026-04-17 (C.02.012, C.02.014, C.02.015, C.02.020 à C.02.023) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/bpf-lignes-directrices-0001/document.html |
| [S10] | RAD, art. C.01.017 | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.017.html |
| [S11] | RAD, art. C.01.014.9 (historique : DORS/2026-96, art. 5) | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.014.9.html |
| [S12] | DORS/2026-96, *Gazette du Canada*, Partie II, 17 juin 2026 (enregistré le 29 mai 2026, en vigueur à la publication) | https://gazette.gc.ca/rp-pr/p2/2026/2026-06-17/html/sor-dors96-fra.html |
| [S13] | RAD, page 47 (C.01.014.7 à C.01.014.93) | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/page-47.html |
| [S14] | Bulletin des licences d'établissement n° 193 : nouveau site Pénuries de produits de santé Canada (22 janvier 2026) | https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/establishment-licences/drug-establishment-licensing-bulletin/new-website-health-product-shortages.html |
| [S15] | Drug shortages in Canada: Regulations and guidance (modifiée le 2026-07-28) | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/drug-shortages/regulations-guidance.html |
| [S16] | Ébauche GUI-0120 : Understanding the regulations (modifiée le 2026-07-31) | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/drug-shortages/regulations-guidance/reporting-drug-shortages-discontinuations/understanding-regulations.html |
| [S17] | *Loi sur l'assurance médicaments* (RLRQ, c. A-29.01), art. 60.0.4 à 60.1, 63, 65 | https://www.legisquebec.gouv.qc.ca/fr/document/lc/A-29.01 |
| [S18] | *Règlement sur les conditions de reconnaissance d'un fabricant de médicaments et d'un grossiste en médicaments* (A-29.01, r. 2), annexe I | https://www.legisquebec.gouv.qc.ca/fr/document/rc/A-29.01,%20r.%202 |
| [S19] | RAMQ : Nous informer d'une rupture de stock (pharmaciens) | https://www.ramq.gouv.qc.ca/fr/professionnels/pharmaciens/medicaments/rupture-stock/Pages/nous-informer.aspx |
| [S20] | RSD (DORS/2025-242), page 7 (art. 66 à 78) | https://laws-lois.justice.gc.ca/fra/reglements/DORS-2025-242/page-7.html |
| [S21] | RSD, page 8 (art. 79 à 93) | https://laws-lois.justice.gc.ca/fra/reglements/DORS-2025-242/page-8.html |
| [S22] | Lignes directrices de conformité pour les distributeurs autorisés (CS-GD-016), datées du 2026-10-01 | https://www.canada.ca/fr/sante-canada/services/preoccupations-liees-sante/substances-controlees-precurseurs-chimiques/substances-controlees/conformite-surveillance/conformite-surveillance-substances-controlees/guide-inspection/lignes-directrices.html |
| [S23] | Déclarer une perte ou un vol de substances désignées (modifiée le 2026-06-19) | https://www.canada.ca/fr/sante-canada/services/preoccupations-liees-sante/substances-controlees-precurseurs-chimiques/substances-controlees/conformite-surveillance/perte-vol.html |
| [S24] | RSD, art. 92 (vente par le pharmacien au distributeur autorisé), page 8 | https://laws-lois.justice.gc.ca/fra/reglements/DORS-2025-242/page-8.html |
| [S25] | RSD, page 6 (art. 50 à 65) | https://laws-lois.justice.gc.ca/fra/reglements/DORS-2025-242/page-6.html |
| [S26] | RSD, pages 9, 13 et 14 (pharmaciens, art. 94-110 ; hôpitaux, art. 162-188), consultées pour les retours ; art. 128 et 158 non lus | https://laws-lois.justice.gc.ca/fra/reglements/DORS-2025-242/page-9.html |
| [S27] | Faits RSD consolidés de Biomed (document interne vérifié le 27 novembre 2026, section E) | /home/claude/revision.md |
