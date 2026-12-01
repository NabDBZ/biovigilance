# M1 — Cas individuels d'effets indésirables (ICSR) et E2B(R3)

> Propriétaire : Agent B. Dépend de : M0. Consommé par : M2 (sommaire annuel, signaux), M3 (littérature → cas), M4 (plaintes qualité, substances désignées), M6 (transmission).
> Date de référence : 28 novembre 2026. Tout ce qui n'a pas pu être vérifié dans une source officielle est marqué **« à confirmer »** et protégé par un indicateur de configuration réglé sur la valeur la plus prudente (CLAUDE.md §7).

---

## 1. Objectif et périmètre

- **Objectif** : recevoir, valider, dédoublonner, trier, coder (MedDRA versionné), évaluer, rédiger et versionner chaque cas d'effet indésirable lié à un produit Biomed. M1 calcule les échéances (jour 0 = date de connaissance par Biomed **ou** par son partenaire), produit et valide les messages ICH E2B(R3) (avec une sortie E2B(R2) de repli), les transmet par M6, rapproche les accusés de réception (ACK), gère les annulations et les corrections, et échange les cas avec les concédants selon l'entente de PV (SDEA).
- **Inclus** : réception multicanal (formulaire web interne, courriel, téléphone, concédant ou partenaire, littérature venant de M3, plaintes qualité venant de M4, base Canada Vigilance, hôpitaux), exports CIOMS I et listes linéaires, tableaux de bord de conformité (respect des 15 jours), métriques pour le sommaire annuel (M2), package `packages/e2b`.
- **Hors périmètre** : la recherche bibliographique elle-même (M3) ; les déclarations de pertes, vols et transactions douteuses du RSD (M4 : M1 ne fait que signaler) ; le sommaire annuel, les rapports de synthèse, les signaux et les PGR opioïdes (M2) ; le transport AS2/CESG et la gestion des certificats (M6) ; les essais cliniques sous DEC (non visés : Biomed commercialise des génériques).

---

## 2. Exigences réglementaires

Abréviations : **RAD** = *Règlement sur les aliments et drogues* (C.R.C., ch. 870) ; **LD-EI** = ligne directrice de Santé Canada « Déclaration des effets indésirables des produits de santé commercialisés » (2018, précisée en 2026) ; **Avis 4.3** = « Précision à la section 4.3 », 19 février 2026 ; **GUI-0102** = *Lignes directrices sur les bonnes pratiques de pharmacovigilance*, version en vigueur depuis le 22 mai 2026 ; **E2D(R1)** = ICH E2D(R1), mise en œuvre par Santé Canada le 12 janvier 2026 ; **IG E2B** = ICH E2B(R3) Implementation Guide v5.03 (18 juillet 2025, package v1.11 de janvier 2026).

| ID | Exigence (en clair) | Base | Délai ou fréquence | Source (URL officielle consultée) | Statut |
|---|---|---|---|---|---|
| REQ-M1-001 | Il est interdit de vendre une drogue si l'on ne respecte pas les obligations de C.01.017 à C.01.019. La non-conformité de M1 a donc des conséquences directes sur le droit de vendre. | RAD C.01.016 | — | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/page-48.html | confirmé |
| REQ-M1-002 | Déclarer au ministre toute **réaction indésirable grave survenue au Canada**. | RAD C.01.017a) | 15 jours après réception ou prise de connaissance, selon la première des deux dates | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.017.html | confirmé |
| REQ-M1-003 | Déclarer toute **réaction indésirable grave et imprévue survenue à l'étranger**. | RAD C.01.017b) | 15 jours | idem | confirmé |
| REQ-M1-004 | Définitions : « grave » = nécessite ou prolonge l'hospitalisation, entraîne une malformation congénitale ou une invalidité ou incapacité persistante ou importante, met la vie en danger ou entraîne la mort. « Imprévue » = nature, gravité ou fréquence non indiquée dans les mentions de risque de l'étiquette (au Canada : la monographie de produit). Le critère E2B « autre condition médicalement importante » n'est pas dans la définition du RAD : il est traité comme grave (prudence, voir Q-03). | RAD C.01.001(1) | — | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.001.html | confirmé (assimilation de « médicalement important » à confirmer) |
| REQ-M1-005 | **Jour 0** : jour où les quatre critères minimaux sont disponibles pour Biomed **ou pour la partie mandatée** (partenaire, prestataire, entité affiliée). Quand un tiers recueille les EI par contrat, l'horloge démarre dès que ce tiers en prend connaissance. | RAD C.01.017 ; LD-EI §2.1, §3.6 ; GUI-0102 (glossaire, « Réception, traitement… ») ; E2D(R1) §5.2 | point de départ des 15 jours | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/rapports-publications/medeffet-canada/declaration-effets-indesirables-produits-sante-commercialises-orientation-industrie/document-dorientation.html ; https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html | confirmé |
| REQ-M1-006 | **Critères minimaux** d'un cas valide : déclarant identifiable, patient identifiable (au moins un descripteur : âge, sexe, initiales, numéro), au moins un produit suspect et au moins un effet. Les descripteurs doivent figurer dans des **champs structurés**, pas seulement dans le récit. Pour un groupe de patients, chaque patient doit être identifié avant de faire l'objet d'un cas. | LD-EI §3.1, §3.2 ; E2D(R1) §2.2 | à la réception | LD-EI (URL ci-dessus) ; https://www.ema.europa.eu/en/documents/scientific-guideline/ich-e2dr1-guideline-post-approval-safety-data-definitions-standards-management-reporting-individual-case-safety-reports-step-5_en.pdf | confirmé |
| REQ-M1-007 | Les déclarations de consommateurs sont spontanées, même sans confirmation médicale. Biomed ne peut pas déclasser la gravité indiquée par le déclarant. | LD-EI §1.4, §3.5, §4.1.1 | — | LD-EI | confirmé |
| REQ-M1-008 | Cas **sollicités** (programmes de soutien aux patients, études de marché, études) : on déclare s'il existe au moins une possibilité raisonnable de lien causal, et la causalité doit être évaluée **avant** la soumission. Pour un cas spontané, la causalité est implicite. On respecte l'opinion du déclarant. Les activités à sens unique (livraison, coupons) produisent des cas spontanés. | LD-EI §4.2, §4.2.1 ; GUI-0102 « Évaluation des rapports » ; E2D(R1) §4.5, §4.6, §5.1.1 | — | LD-EI ; GUI-0102 (Règlement) ; E2D(R1) | confirmé |
| REQ-M1-009 | Internet et médias sociaux : surveiller régulièrement les sites dont Biomed est responsable. Biomed n'est pas tenue de chercher sur les sites externes, mais un cas qu'elle y trouve doit être évalué. Ces cas sont non sollicités et soumis aux mêmes critères minimaux. | LD-EI §4.1.5, §4.1.6 ; E2D(R1) §4.3 | régulièrement (fréquence fixée par PON) | LD-EI ; E2D(R1) | confirmé |
| REQ-M1-010 | **Littérature** (recherche faite par M3) : recherche au moins toutes les deux semaines, ou fréquence justifiée selon le risque. Un cas par patient identifiable, avec la référence de l'article ; l'article est fourni sur demande. Si la marque n'est pas précisée, Biomed présume qu'il s'agit de son produit. | LD-EI §4.1.3 ; GUI-0102 « Veille environnementale » | jour 0 = date où l'article répondant aux critères est connu | LD-EI ; GUI-0102 | confirmé |
| REQ-M1-011 | **Cas étrangers** : déclarer les cas graves et imprévus, y compris ceux qui viennent d'autorités étrangères. On n'a pas à déclarer un cas venant d'une base étrangère quand on peut établir qu'il ne concerne pas le produit de Biomed, d'après des **critères d'exclusion** documentés (pays de commercialisation, nom, ingrédient, forme, lot, statut). En cas de doute, présumer qu'il s'agit du produit de Biomed et indiquer que la marque n'a pas pu être identifiée. Ces critères l'emportent sur les sections 2.1.2 et 4.1.3 de la LD-EI. | Avis 4.3 (19 févr. 2026) ; LD-EI §2.1.2 | 15 jours | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/annonces/precision-section-4-3-ligne-directrice-intitulee-declaration-effets-indesirables-produits-sante-commercialises-avis.html | confirmé |
| REQ-M1-012 | Depuis le 19 février 2026, Biomed **n'est plus tenue de balayer** la base de données en ligne de Canada Vigilance ni InfoVigilance. L'import de l'extrait reste facultatif et sert à la détection de doublons et aux signaux (M2). | Avis 4.3 | — | idem | confirmé |
| REQ-M1-013 | Si un cas reçu correspond à une déclaration déjà soumise à Canada Vigilance, citer le **numéro AER** et indiquer la source du rapport, pour aider à repérer les doublons. Cette consigne venait de la section 4.3 de 2018, que l'Avis 4.3 a remplacée. | LD-EI §4.1.2, §4.3 (2018) | — | LD-EI | à confirmer |
| REQ-M1-014 | **Suivi** : chercher activement des renseignements complémentaires, selon des procédures approuvées, et documenter chaque tentative ainsi que la décision d'arrêter. Priorités : 1) graves et imprévus, 2) graves et prévus, 3) non graves et imprévus. Un nouveau renseignement important doit être soumis **dans les 15 jours civils** et relance l'horloge (nouveau jour 0). Le suivi est lié au rapport initial. Un cas grave reclassé non grave sort du délai de 15 jours. | LD-EI §3.4 ; GUI-0102 « Suivi » ; E2D(R1) §5.2, §6.4 | 15 jours civils à partir de la réception du suivi | LD-EI ; GUI-0102 ; E2D(R1) | confirmé |
| REQ-M1-015 | Un **amendement** sans renseignement nouveau (par exemple une correction issue du contrôle qualité interne) n'entraîne **pas** de nouveau jour 0. | E2D(R1) §5.2 | délai interne (aucun délai réglementaire) | E2D(R1) | confirmé |
| REQ-M1-016 | **Doublons** : avoir un processus pour les éviter et les détecter. Fusionner les renseignements dans le cas principal et **annuler** le doublon par une soumission à Canada Vigilance seulement si les renseignements confirment un doublon ou un cas erroné. | GUI-0102 « Doublons » ; LD-EI §3.6 ; E2D(R1) §6.6 ; IG E2B C.1.11 | sans délai fixé (interne : 15 j) | GUI-0102 ; E2D(R1) | confirmé |
| REQ-M1-017 | **Ententes avec les partenaires et concédants** : un accord écrit, signé et daté doit préciser les rôles, les produits, le calendrier d'échange des données de sécurité, la gestion et la déclaration des ICSR, les droits d'audit et, selon le risque, un **processus de réconciliation** (méthode, fréquence). En licence, le concédant et le titulaire échangent de façon proactive les signaux et les mesures de réduction des risques. Le DAMM (Biomed) reste ultimement responsable, et les délais d'échange doivent être courts. | GUI-0102 « Ententes contractuelles » (#a7) et « Gestion des signaux » ; LD-EI §3.6 ; E2D(R1) §6.5 | fixé par l'entente (voir §6) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/systeme-pharmacovigilance.html | confirmé |
| REQ-M1-018 | La **déclaration électronique** est privilégiée. Biomed doit s'inscrire comme **partenaire commercial** auprès du Bureau de gestion des renseignements sur les partenaires commerciaux (BGRPC/TPMO) de Canada Vigilance. Le document technique s'obtient auprès du BGRPC (tpmo_bgpc@hc-sc.gc.ca). | LD-EI §2, annexe 4 ; page « Industrie » | avant la 1re vente | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medeffet-canada/declaration-effets-indesirables/drogue/industrie.html | confirmé |
| REQ-M1-019 | **Format accepté** : selon Santé Canada, ICH E2B(R3) est « en cours de mise en œuvre », sans date. La LD-EI renvoie à E2B(R2). Une source secondaire (documentation d'un éditeur, novembre 2026) indique que Canada Vigilance reçoit de l'E2B(R2) par une connexion AS2. M1 produit donc du R3 (modèle canonique) **et** du R2 (repli), selon le profil `HC_CV_FORMAT`. Spécifications régionales, identifiants d'expéditeur et de destinataire et tests préalables : à obtenir du BGRPC. | Page ICH de Santé Canada ; LD-EI §1.2, §2.2.2 | — | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/international-conference-harmonisation/safety.html | **à confirmer** |
| REQ-M1-020 | **MedDRA** : coder toute l'information médicale (réactions, antécédents, indications). Les partenaires électroniques doivent utiliser **exclusivement la version courante**. MedDRA sort deux fois par an (mars et septembre). La version 29.1 date de septembre 2026. | LD-EI §3.5 ; GUI-0102 « Soumettre » ; page MedDRA de Santé Canada | à chaque version (2/an) | LD-EI ; https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medeffet-canada/base-donnees-effets-indesirables/au-sujet-dictionnaire-medical-affaires-reglementaires-base-donnees-ligne-effets-indesirables-canada-vigilance.html ; https://www.meddra.org/news-and-events/news/english-meddra-version-291-now-available-download | confirmé (date de bascule exigée par SC : à confirmer) |
| REQ-M1-021 | Conserver le terme du déclarant **mot pour mot**, ou une traduction fidèle (E.i.1.1a/b et E.i.1.2). | LD-EI §3.5 | — | LD-EI | confirmé |
| REQ-M1-022 | En mode papier (télécopie ou poste), le formulaire **CIOMS I** est préféré pour les médicaments. | LD-EI §2 | mode dégradé | LD-EI | confirmé |
| REQ-M1-023 | Une **surdose**, une **erreur de médication** ou une **exposition professionnelle** associée à une RID grave est déclarée en accéléré. Il faut recueillir les symptômes, le traitement et le contexte. Sans EI associé, ces situations ne sont déclarables que si une règle locale l'exige (aucune règle canadienne trouvée). | LD-EI §2.2.1 ; E2D(R1) §5.1.3.2 | 15 jours si grave | LD-EI ; E2D(R1) | confirmé |
| REQ-M1-024 | **Abus et pharmacodépendance** : situations pouvant justifier une déclaration rapide selon le jugement professionnel. Le **mésusage** n'est pas traité expressément par la LD-EI. Codes E2B G.k.10.r : 2 surdose, 7 erreur de médication, 8 mésusage, 9 abus, 10 exposition professionnelle, 11 hors indication, 1 contrefaçon. | LD-EI §1.4 ; IG E2B G.k.10.r | — | LD-EI ; IG E2B | confirmé (mésusage : à confirmer) |
| REQ-M1-025 | **Incapacité inhabituelle de produire l'effet prévu** (drogue nouvelle) au Canada : tenir un registre et déclarer dans les 15 jours. À appliquer aux DIN Biomed fondés sur un avis de conformité du concédant (voir Q-05). | RAD C.08.007(1)h), C.08.008 ; LD-EI §2.2.4 | 15 jours | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.08.007.html ; https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.08.008.html | confirmé (applicabilité : à confirmer) |
| REQ-M1-026 | **Grossesse** : faire un suivi de tous les cas d'exposition. Une exposition sans RID n'est pas déclarable. Si le parent et le fœtus ou l'enfant sont touchés, on fait deux déclarations distinctes, liées entre elles (C.1.10.r). | LD-EI §2.2.2 ; E2D(R1) §5.1.3.3, §6.4.1.2 | suivi jusqu'à l'issue | LD-EI ; E2D(R1) | confirmé |
| REQ-M1-027 | **Produit abandonné** : déclarer les EI reçus avant l'arrêt de la vente, même si l'échéance tombe après, ainsi que leurs suivis. | LD-EI §2.2.3 | 15 jours | LD-EI | confirmé |
| REQ-M1-028 | Les RID **non graves** et les RID graves prévues survenues à l'étranger ne sont pas déclarées en accéléré. Elles sont conservées et analysées pour le sommaire annuel. | LD-EI annexe 7 ; RAD C.01.018 | — | LD-EI ; https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.018.html | confirmé |
| REQ-M1-029 | **Sommaire annuel** (M2) : il couvre les RID et RID graves reçues ou connues au cours des 12 derniers mois. Le ministre peut demander les sommaires et les **fiches d'observation** (CIOMS ou E2B). M1 fournit les métriques et les fiches. | RAD C.01.018 | annuel ; délai fixé par le ministre pour les fiches | idem | confirmé |
| REQ-M1-030 | **Rapport de synthèse sur un sujet de préoccupation** : M1 fournit les extractions dans le délai fixé (au moins 30 jours, sauf risque grave et imminent). | RAD C.01.019 | ≥ 30 j | page-48 du RAD | confirmé |
| REQ-M1-031 | **Conservation** des dossiers de déclarations et fiches : **25 ans** après leur création. Accès dans les 72 heures selon la LD-EI ; « dans un délai raisonnable » selon GUI-0102. | RAD C.01.020 ; LD-EI §3.7 ; GUI-0102 « Tenue de dossiers » | 25 ans | page-48 du RAD ; LD-EI ; GUI-0102 | confirmé |
| REQ-M1-032 | Le système électronique est **validé** pour son usage prévu. Accès réservé au personnel autorisé, intégrité et traçabilité (piste d'audit), signatures électroniques uniques et horodatées. Les données sont exactes, complètes et cohérentes, et les rapports sont impartiaux et non filtrés. | GUI-0102 « Considérations supplémentaires pour les dossiers électroniques », « Intégrité », « Réception, traitement… » | continu | GUI-0102 (Règlement) | confirmé |
| REQ-M1-033 | Vérifier que les **règles de déclaration** paramétrées dans le système respectent les exigences canadiennes. | GUI-0102 « Nous soumettre un RICI » | à chaque changement de règle | GUI-0102 | confirmé |
| REQ-M1-034 | Toute personne pouvant recevoir une déclaration (ventes, réception, information médicale) est formée, et **tout EI reçu est transféré** au service de PV. | GUI-0102 (#a6, « Réception, traitement… ») | dès réception | GUI-0102 | confirmé |
| REQ-M1-035 | Définir et suivre des **indicateurs de performance** (conformité), et corriger rapidement les lacunes (MCMP). | GUI-0102 (#a1, #a2) | continu (mensuel proposé) | GUI-0102 (Système) | confirmé |
| REQ-M1-036 | **Hôpitaux (loi de Vanessa)** : les hôpitaux déclarent les RID graves à Santé Canada dans les 30 jours suivant leur première consignation. Ils ne sont pas tenus d'aviser le fabricant, mais y sont encouragés. Conséquences pour Biomed : un cas reçu d'un hôpital est un cas spontané ordinaire (REQ-M1-002), probablement déjà dans Canada Vigilance (risque de doublon, REQ-M1-013). Biomed n'est pas tenue de balayer ces déclarations (REQ-M1-012). Bio-Hydromorphone inj. est particulièrement concernée. | RAD C.01.020.1 ; LAD art. 21.8 | 30 j (obligation de l'hôpital) | page-48 du RAD ; https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medeffet-canada/declaration-effets-indesirables/declaration-obligatoire-hopitaux/education/module-2.html | confirmé (conséquences : interprétation) |
| REQ-M1-037 | **Structure E2B(R3)** : un seul ICSR par message. H.1 (récit) est obligatoire. C.2.r.5 (source principale) apparaît exactement une fois. C.1.1 suit le format `pays-entreprise-numéro`, sans tiret dans le segment entreprise. Un retransmetteur ne modifie jamais C.1.8.1 ni C.1.8.2. Les valeurs permises viennent de l'Appendix I(F). | IG E2B v5.03 ; résumé de formation ICH (juin 2025) | à chaque message | https://database.ich.org/sites/default/files/ICH_E2B(R3)_EWG_IWG_ICSR_Implementation_Guide_(QA%20integration)_Step3_2025_0718_Assembly_Approved_0.pdf | confirmé |
| REQ-M1-038 | Utiliser **uniquement ISO/HL7 27953-2:2011** (schémas de l'Appendix I(C)) et le package ICH en vigueur (v1.11, janvier 2026, listes de codes mises à jour pour C.1.3 et C.5.4). | page ICH E2B(R3) | à chaque version du package | https://admin.ich.org/page/e2br3-individual-case-safety-report-icsr-specification-and-related-files | confirmé |
| REQ-M1-039 | **Accusés de réception** : un ACK suit chaque ICSR venant d'un partenaire connu. ACK.A.4 = AA (accepté), AE (erreur, une action est requise sur certains messages), AR (rejet, renvoyer toute la transaction). ACK.B.r.6 = CA (chargé) ou CR (rejeté). | IG E2B (section ACK) | à chaque envoi | IG E2B | confirmé (délai d'ACK de Santé Canada : à confirmer) |
| REQ-M1-040 | **Annulation et amendement** : C.1.11.1 = 1 (annulation) ou 2 (amendement), avec motif en C.1.11.2. Pour l'ajout d'une pièce jointe sans changement médical, on fait un amendement ; sinon un suivi. | IG E2B §3.5.1 ; E2D(R1) §6.6 | — | IG E2B | confirmé |
| REQ-M1-041 | **Substances désignées** : un vol se déclare à la police dans les 24 h puis au ministre dans les 72 h ; une perte inexpliquée au ministre dans les 72 h ; une transaction douteuse (détournement) au ministre dans les 72 h. Ces déclarations relèvent de M4. **M1 alerte M4 sans délai** dès qu'un cas évoque un vol, une perte ou un détournement. | RSD (DORS/2025-242) art. 68, 69 | 24 h / 72 h (M4) | https://laws-lois.justice.gc.ca/fra/reglements/DORS-2025-242/page-7.html | confirmé |
| REQ-M1-042 | ICH E2D(R1) est mise en œuvre par Santé Canada depuis le **12 janvier 2026**. | Page ICH de Santé Canada | — | page ICH de Santé Canada (URL REQ-M1-019) | confirmé |
| REQ-M1-043 | **Licence MedDRA** : un abonnement commercial (tarif selon le chiffre d'affaires, un seul pour toute l'entreprise) est nécessaire. Un éditeur de logiciel a un abonnement « System Developer ». | Fiche MSSO « Accessing MedDRA » (juillet 2026) | annuel | https://files.meddra.org/www/Website%20Files/Fact%20Sheets/meddra_factsheet1_accessing_meddra-8%20July%202026-A4.pdf | confirmé (tarif applicable à Biomed : à confirmer) |

---

## 3. Processus métier

### 3.1 Étapes

1. **Réception (intake)**. Chaque signalement crée un `IcsrIntake`, quel que soit le canal : formulaire web interne ouvert à **tout employé** (REQ-M1-034), boîte courriel PV (lecture par Microsoft Graph), saisie d'un appel téléphonique, fichier E2B ou CIOMS d'un partenaire, événement M3 (article), événement M4 (plainte qualité avec EI), extrait Canada Vigilance, hôpital, médias sociaux gérés par Biomed, programme de soutien aux patients. Le système horodate `receivedAt` (UTC) et enregistre `awarenessPartyOrgId` (Biomed ou le partenaire qui l'a reçu en premier) et `partnerReceivedAt`.
2. **Contrôle de validité** : vérification des 4 critères minimaux, dans des champs structurés (REQ-M1-006).
   - Si les critères sont remplis, `day0At` = la date la plus ancienne à laquelle les 4 critères étaient connus de Biomed ou de la partie mandatée (REQ-M1-005).
   - Sinon, l'intake passe à `incomplete` : une tâche de suivi s'ouvre pour obtenir l'élément manquant. Une « situation spéciale sans EI » (abus, surdose ou détournement sans effet) passe à `non_case_information` : elle est conservée pour M2 et transmise à M4 si elle touche une substance désignée.
3. **Détection des doublons** avant la création du cas : score sur des index aveugles HMAC (initiales, date de naissance, déclarant), produit, PT, date de début, sexe et âge, numéro de cas partenaire, numéro AER, DOI. On conclut à un nouveau cas, à un suivi d'un cas existant ou à un doublon confirmé (fusion) (REQ-M1-016).
4. **Création du cas** : `BIO-ICSR-AAAA-NNNNNN`, version 1 (`initial`), C.1.1 et C.1.8.1 attribués (REQ-M1-037).
5. **Saisie** : déclarants, patient, produits suspects et concomitants (avec lien vers `ProductPresentation` et le DIN), posologies, lots, réactions (verbatim plus langue), examens, antécédents, pièces jointes.
6. **Codage MedDRA** : LLT dans la version active, PT et SOC primaires dérivés, codage des indications et des antécédents (REQ-M1-020, REQ-M1-021).
7. **Triage** (proposé par le système, confirmé par un humain) :
   - gravité : critères E.i.3.2 par réaction, sans jamais déclasser l'avis du déclarant (REQ-M1-007) ;
   - caractère prévu ou imprévu : comparaison avec la **monographie canadienne** versionnée (RSI) en vigueur au moment de l'évaluation (REQ-M1-004) ;
   - pays de survenue (E.i.9 ; à défaut C.2.r.3 ; si inconnu, on traite le cas comme canadien par prudence) ;
   - type (spontané ou sollicité) et situations spéciales (G.k.10.r, grossesse, manque d'efficacité, substance désignée).
8. **Décision de déclarabilité** par destinataire (Santé Canada, concédant) : le moteur de règles (§6) programme les échéances `deadlines.schedule(...)`.
9. **Évaluation de causalité** par produit suspect et par réaction (G.k.9.i). Elle est obligatoire avant la soumission d'un cas sollicité (REQ-M1-008). Méthodes : OMS-UMC (par défaut), Naranjo, introspection globale.
10. **Récit** (H.1 en anglais, H.5.r en français) à partir d'un gabarit TipTap, avec les commentaires du déclarant (H.2) et de l'expéditeur (H.4) et le diagnostic de l'expéditeur (H.3.r).
11. **Revue médicale** par `medical_reviewer`, puis signature `reviewed`. **Approbation** par `pv_head` ou son délégué, signature `approved`. La version du cas est alors verrouillée et son instantané haché.
12. **Génération E2B**. `packages/e2b` produit le modèle canonique puis le XML R3 (ou R2 selon le profil). Le validateur applique la XSD, les règles ICH et les règles régionales de Santé Canada. Le XML est déposé en WORM.
13. **Soumission par M6** (`Submission` avec `authority = HC_CV`). L'envoi (signature `submitted`) émet `icsr.case.submitted`.
14. **Réception de l'ACK**. M6 transmet l'ACK, que M1 analyse et rapproche du message (numéros de lot et de message, C.1.1).
    - AA et CA : M1 marque l'échéance `met` (`deadlines.markMet`, preuve `submission_ack`), avec `metAt = Submission.hcOfficialReceiptAt` (horodatage de réception de Santé Canada porté par l'ACK ; à défaut `sentAt`, avec mention). Règle transverse INT-03 (`04_registres_transverses.md` §1). L'ACK est conservé comme preuve.
    - AE, AR ou CR : une tâche critique est créée, le message est corrigé, une nouvelle génération et un nouvel envoi suivent. L'échéance reste ouverte.
15. **Suivis**. Les demandes au déclarant sont faites selon un gabarit et relancées. Un renseignement nouveau et important crée une version `followup` avec un nouveau jour 0 (REQ-M1-014). Une correction sans information nouvelle crée une version `amendment`, sans nouveau jour 0 (REQ-M1-015).
16. **Échanges avec les concédants** (sortants et entrants) selon les conditions de l'entente de PV, puis réconciliation périodique (REQ-M1-017).
17. **Annulation** d'un doublon ou d'un cas erroné : version `nullification` avec C.1.11.1 = 1 et un motif, signée par `pv_head` (REQ-M1-016, REQ-M1-040).
18. **Clôture** du cas : suivi terminé ou arrêté de façon justifiée. Le cas reste consultable pendant 25 ans (REQ-M1-031).

### 3.2 Machine à états : réception (`IcsrIntake.status`)

| État | Événement | État suivant | Rôle autorisé | Contrôle |
|---|---|---|---|---|
| `received` | validité vérifiée, 4 critères OK | `valid` | pv_specialist | 4 critères dans des champs structurés ; `day0At` calculé |
| `received` | critère manquant | `incomplete` | pv_specialist | tâche de suivi créée ; motif obligatoire |
| `received` | situation spéciale sans EI | `non_case_information` | pv_specialist | catégorie obligatoire ; alerte M4 si substance désignée |
| `incomplete` | critère obtenu | `valid` | pv_specialist | `day0At` = date d'obtention du dernier critère |
| `valid` | rattaché à un nouveau cas | `linked_new_case` | pv_specialist | contrôle de doublons exécuté et tracé |
| `valid` | rattaché à un cas existant (suivi) | `linked_followup` | pv_specialist | cas cible désigné ; on évalue si l'information est importante |
| `valid` | doublon confirmé | `duplicate` | pv_specialist + medical_reviewer | cas principal désigné ; fusion des renseignements |
| tout état ouvert | hors produit Biomed (critères d'exclusion, REQ-M1-011) | `out_of_scope` | medical_reviewer | justification et critère d'exclusion cochés |

### 3.3 Machine à états : cas (`IcsrCase.status`)

| État | Événement | État suivant | Rôle autorisé | Contrôle |
|---|---|---|---|---|
| — | création depuis un intake valide | `data_entry` | pv_specialist | numéro attribué ; échéance provisoire programmée si le cas semble grave |
| `data_entry` | saisie terminée | `coding` | pv_specialist | champs E2B obligatoires remplis |
| `coding` | codage terminé | `triage` | pv_specialist | 100 % des réactions et indications codées dans la version MedDRA active |
| `triage` | gravité, caractère prévu et pays confirmés | `medical_review` | medical_reviewer | décision de déclarabilité enregistrée ; échéances (re)programmées |
| `medical_review` | revue signée (`reviewed`) | `approval` | medical_reviewer | causalité présente (obligatoire si sollicité) ; récit H.1 non vide |
| `medical_review` | renvoi | `data_entry` | medical_reviewer | motif |
| `approval` | approuvé (`approved`) ; non déclarable | `closed_pending_followup` | pv_head | version verrouillée ; justification de la non-déclarabilité |
| `approval` | approuvé (`approved`) ; déclarable | `submission_pending` | pv_head | version verrouillée ; message généré et valide (XSD + règles) |
| `submission_pending` | M6 confirme l'envoi | `submitted` | système (M6) | `Submission.sentAt` |
| `submitted` | ACK AA/CA | `acknowledged` | système | échéance `met` |
| `submitted` | ACK AE/AR/CR | `submission_rejected` | système | tâche critique pour pv_head |
| `submission_rejected` | correction et nouvel envoi | `submission_pending` | pv_specialist + pv_head | nouveau message ; l'ancien est `superseded` |
| `acknowledged` ou `closed_pending_followup` | suivi important reçu | `data_entry` (nouvelle version `followup`) | pv_specialist | nouveau jour 0 ; nouvelle échéance |
| `acknowledged` ou `closed_pending_followup` | correction sans information nouvelle | `data_entry` (version `amendment`) | pv_specialist | pas de nouveau jour 0 |
| `acknowledged` | doublon ou cas erroné confirmé | `nullification_pending` | pv_head | motif C.1.11.2 ; cas principal lié |
| `nullification_pending` | ACK de l'annulation | `nullified` | système | — |
| `acknowledged` ou `closed_pending_followup` | suivi terminé ou arrêté | `closed` | pv_specialist | justification de l'arrêt (REQ-M1-014) |
| `closed` | nouveau renseignement | `data_entry` | pv_specialist | réouverture auditée |

```mermaid
stateDiagram-v2
  [*] --> data_entry
  data_entry --> coding
  coding --> triage
  triage --> medical_review
  medical_review --> data_entry: renvoi
  medical_review --> approval: signé reviewed
  approval --> submission_pending: déclarable, signé approved
  approval --> closed_pending_followup: non déclarable
  submission_pending --> submitted: M6 envoyé
  submitted --> acknowledged: ACK AA/CA
  submitted --> submission_rejected: ACK AE/AR/CR
  submission_rejected --> submission_pending: corrigé
  acknowledged --> data_entry: suivi ou amendement
  closed_pending_followup --> data_entry: suivi ou amendement
  acknowledged --> nullification_pending
  nullification_pending --> nullified
  acknowledged --> closed
  closed_pending_followup --> closed
  closed --> data_entry: réouverture
```

### 3.4 Machine à états : message E2B (`IcsrE2bMessage.status`)

`generated` → (`validation_failed` | `valid`) → `approved_for_submission` → `queued` (M6) → `sent` → (`ack_accepted` | `ack_error` | `ack_rejected`). Un message corrigé fait passer le précédent à `superseded`. Les transitions vers `queued` et au-delà sont réservées au système (M6). `approved_for_submission` exige `pv_head` et la signature `submitted`.

---

## 4. Rôles et permissions

L = lecture ; É = écriture ; S = signature ; — = interdit. La PII est masquée par défaut pour tous ; le démasquage exige un motif et il est audité.

| Action | admin_system | pv_head | pv_specialist | medical_reviewer | qp_rsd | qa | regulatory_affairs | read_only_auditor | Tout employé (rôle de base `employee`) |
|---|---|---|---|---|---|---|---|---|---|
| Soumettre le formulaire interne d'EI | — | É | É | É | É | É | É | — | É (sans voir le cas) |
| Lire la boîte de réception (intakes) | — | L | L/É | L | — | L | — | L | — |
| Valider un intake, calculer le jour 0 | — | É | É | É | — | — | — | — | — |
| Créer ou modifier une version brouillon | — | É | É | É | — | — | — | — | — |
| Coder MedDRA | — | É | É | É | — | — | — | — | — |
| Confirmer gravité, caractère prévu, causalité | — | É | proposer | É | — | — | — | — | — |
| Signer la revue médicale (`reviewed`) | — | S | — | S | — | — | — | — | — |
| Approuver (`approved`) et soumettre (`submitted`) | — | S | — | — | — | — | — | — | — |
| Annuler un cas (nullification) | — | S | proposer | proposer | — | — | — | — | — |
| Confirmer un doublon | — | É | É (avec medical_reviewer) | É | — | — | — | — | — |
| Accorder une dérogation d'échéance (`waived`) | — | S | — | — | — | L | — | L | — |
| Gérer la RSI (monographies) | — | É | L | É | — | L | É | L | — |
| Charger ou activer une version MedDRA | É (chargement) | S (activation) | L | L | — | L | — | L | — |
| Paramétrer l'entente de PV, les partenaires, les règles et les indicateurs de configuration | É (technique) | S | L | L | — | L | L | L | — |
| Échanger avec un concédant, réconcilier | — | S | É | L | — | L | — | L | — |
| Lire les cas « substance désignée » (sans PII) | — | L | L | L | L | L | — | L | — |
| Démasquer la PII | — | É (motif) | É (motif) | É (motif) | — | — | — | L (motif, inspection) | — |
| Tableaux de bord de conformité | — | L | L | L | L (RSD) | L | L | L | — |
| Exports CIOMS I et listes linéaires | — | É | É | É | — | L | L | L | — |
| Journal d'audit du module | L | L | — | — | — | L | — | L | — |

---

## 5. Modèle de données du module

Fichier : `packages/db/schema/m1-icsr.prisma` (propriété M1). Références vers `core.prisma` (M0) sans redéfinition : `Organization`, `Partner`, `Product`, `ProductPresentation`, `Substance`, `User`, `Document`, `DocumentVersion`, `Signature`, `Deadline`, `Task`, `Submission`, `Attachment`.

Conventions obligatoires :
- `@@map("snake_case")` sur chaque modèle et `@map("snake_case")` sur chaque champ. Les `@map` de champs sont omis ci-dessous pour la lisibilité.
- Les champs marqués `/// PII` sont de type `Bytes`, chiffrés au niveau applicatif (enveloppe AES-256-GCM, clé dans le coffre de `@biovigil/config`). Ils sont masqués à l'affichage et exclus des journaux.
- Les champs `*Hmac` sont des index aveugles (HMAC-SHA-256 avec un poivre propre au module), utilisés **uniquement** pour la détection des doublons.
- Copie à l'écriture : les tables cliniques sont rattachées à `IcsrCaseVersion`. Une nouvelle version clone les lignes de la version précédente. Une version `locked` est immuable (déclencheur PostgreSQL qui refuse UPDATE et DELETE quand `locked_at IS NOT NULL`).
- Aucune suppression physique : `deletedAt`, `deletionReason` et l'audit couvrent les tables racines.

```prisma
// packages/db/schema/m1-icsr.prisma — propriété M1

enum IntakeChannel { web_form email phone partner literature quality_complaint canada_vigilance hospital social_media patient_support_program market_research regulatory_foreign other }
enum IntakeStatus { received incomplete valid non_case_information linked_new_case linked_followup duplicate out_of_scope }
enum CaseStatus { data_entry coding triage medical_review approval submission_pending submitted submission_rejected acknowledged closed_pending_followup nullification_pending nullified closed }
enum VersionKind { initial followup amendment nullification }
enum VersionStatus { draft in_review approved locked }
enum ReportType { spontaneous study other not_available }            // C.1.3 = 1..4
enum SourceNature { unsolicited solicited }
enum ReporterQualification { physician pharmacist other_hcp lawyer consumer unknown } // C.2.r.4
enum Sex { male female unknown masked }                               // D.5
enum AgeUnit { year month week day hour decade }                      // D.2.2b (UCUM)
enum AgeGroup { neonate infant child adolescent adult elderly }       // D.2.3
enum DrugRole { suspect concomitant interacting not_administered }    // G.k.1
enum ActionTaken { withdrawn dose_reduced dose_increased dose_not_changed unknown not_applicable } // G.k.8
enum Outcome { recovered recovering not_recovered recovered_with_sequelae fatal unknown }        // E.i.7
enum Rechallenge { yes_recurred yes_not_recurred yes_unknown not_done }                         // G.k.9.i.4
enum SpecialSituation { overdose medication_error misuse abuse dependence withdrawal diversion off_label occupational_exposure counterfeit lack_of_efficacy pregnancy_exposure breastfeeding_exposure paternal_exposure expired_product quality_defect accidental_exposure }
enum Destination { HC_CV LICENSOR }
enum E2bFormat { R3 R2 CIOMS_PDF }
enum MessageStatus { generated validation_failed valid approved_for_submission queued sent ack_accepted ack_error ack_rejected superseded }
enum AckBatchCode { AA AE AR }                                        // ACK.A.4
enum AckMessageCode { CA CR }                                         // ACK.B.r.6
enum DuplicateDecision { pending duplicate not_duplicate followup_of }
enum FollowUpStatus { planned sent answered no_answer closed }
enum ExchangeDirection { inbound outbound }
enum CausalityMethod { who_umc naranjo global_introspection reporter_opinion other }

model IcsrIntake {
  id                   String        @id @db.Uuid               // UUID v7
  intakeNumber         String        @unique                    // BIO-INT-AAAA-NNNNNN
  channel              IntakeChannel
  sourceNature         SourceNature  @default(unsolicited)
  status               IntakeStatus  @default(received)
  receivedAt           DateTime      @db.Timestamptz            // réception par Biomed
  receivedByUserId     String?       @db.Uuid                   // → User
  awarenessPartyOrgId  String        @db.Uuid                   // → Organization (Biomed ou partenaire)
  partnerReceivedAt    DateTime?     @db.Timestamptz            // date de connaissance par le partenaire
  minimumCriteria      Json                                     // {reporter,patient,suspectProduct,event}: {met, metAt, evidence}
  day0At               DateTime?     @db.Timestamptz            // calculé (REQ-M1-005)
  externalRef          String?                                  // n° cas partenaire, AER, id article M3, id plainte M4
  externalRefType      String?                                  // partner_case|cv_aer|m3_article|m4_complaint|psp_id
  rawAttachmentId      String?       @db.Uuid                   // → Attachment (courriel, fichier E2B, enregistrement)
  summaryFree          Bytes?        /// PII (texte libre initial, peut contenir des données de santé)
  specialSituations    SpecialSituation[]
  exclusionRationale   String?                                  // REQ-M1-011
  caseId               String?       @db.Uuid
  case                 IcsrCase?     @relation(fields: [caseId], references: [id])
  createdAt            DateTime      @default(now()) @db.Timestamptz
  deletedAt            DateTime?     @db.Timestamptz
  deletionReason       String?
  @@index([status, receivedAt])
  @@map("icsr_intake")
}

model IcsrCase {
  id                     String      @id @db.Uuid
  caseNumber             String      @unique                    // BIO-ICSR-AAAA-NNNNNN
  safetyReportId         String      @unique                    // C.1.1 : CA-BIOMED-AAAANNNNNN (stable pour toutes les versions)
  worldwideUid           String                                 // C.1.8.1 (repris tel quel d'un partenaire, sinon = C.1.1)
  firstSender            Int         @default(2)                // C.1.8.2 : 1 = autorité, 2 = autre
  status                 CaseStatus  @default(data_entry)
  reportType             ReportType                              // C.1.3
  sourceNature           SourceNature
  initialReceiptAt       DateTime    @db.Timestamptz            // C.1.4 (1re réception Biomed ou partenaire)
  day0At                 DateTime    @db.Timestamptz            // jour 0 de la version initiale
  isDomestic             Boolean                                 // pays de survenue = CA (inconnu ⇒ true)
  occurrenceCountry      String?     @db.Char(2)                // ISO 3166-1
  primarySourceCountry   String?     @db.Char(2)
  isSerious              Boolean     @default(false)            // dérivé : OU des réactions
  isUnexpectedAnySuspect Boolean     @default(false)            // dérivé : un couple (suspect Biomed, réaction) imprévu
  isControlledSubstance  Boolean     @default(false)            // dérivé de Substance.rsd_schedule ≠ none
  licensorPartnerId      String?     @db.Uuid                   // → Partner (concédant du produit suspect)
  cvAerNumber            String?                                // REQ-M1-013
  duplicateOfCaseId      String?     @db.Uuid
  currentVersionId       String?     @db.Uuid
  closedAt               DateTime?   @db.Timestamptz
  closureReason          String?
  nullifiedAt            DateTime?   @db.Timestamptz
  createdAt              DateTime    @default(now()) @db.Timestamptz
  deletedAt              DateTime?   @db.Timestamptz
  deletionReason         String?
  versions               IcsrCaseVersion[]
  intakes                IcsrIntake[]
  otherIdentifiers       IcsrOtherIdentifier[]
  linkedReports          IcsrLinkedReport[]   @relation("fromCase")
  followUps              IcsrFollowUpRequest[]
  exchanges              IcsrPartnerExchange[]
  @@index([status]) @@index([day0At]) @@index([isSerious, isDomestic])
  @@map("icsr_case")
}

model IcsrCaseNumberSequence {             // une ligne par (préfixe, année) ; incrément transactionnel (SELECT … FOR UPDATE)
  prefix   String
  year     Int
  lastSeq  Int
  @@id([prefix, year])
  @@map("icsr_case_number_sequence")
}

model IcsrCaseVersion {
  id                 String        @id @db.Uuid
  caseId             String        @db.Uuid
  case               IcsrCase      @relation(fields: [caseId], references: [id])
  versionNo          Int                                         // 1, 2, 3…
  kind               VersionKind
  status             VersionStatus @default(draft)
  latestInfoAt       DateTime      @db.Timestamptz              // C.1.5
  significantNewInfo Boolean       @default(false)              // vrai ⇒ nouveau jour 0 (REQ-M1-014)
  day0At             DateTime?     @db.Timestamptz              // null pour amendment (REQ-M1-015)
  changeSummary      String                                      // motif ou résumé des changements (non PII)
  nullificationReason String?                                   // C.1.11.2
  meddraVersion      String                                      // ex. "29.1" ; version de codage de la version
  rsiVersionId       String?       @db.Uuid                     // RSI utilisée pour le caractère prévu
  snapshot           Json?                                       // instantané canonique non chiffré SANS PII (PII par référence)
  snapshotSha256     String?
  reviewSignatureId  String?       @db.Uuid                     // → Signature (reviewed)
  approvalSignatureId String?      @db.Uuid                     // → Signature (approved)
  lockedAt           DateTime?     @db.Timestamptz
  createdById        String        @db.Uuid
  createdAt          DateTime      @default(now()) @db.Timestamptz
  reporters          IcsrReporter[]
  patient            IcsrPatient?
  products           IcsrProduct[]
  reactions          IcsrReaction[]
  tests              IcsrTest[]
  causalities        IcsrCausality[]
  expectedness       IcsrExpectedness[]
  narrative          IcsrNarrative?
  literatureRefs     IcsrLiteratureRef[]
  study              IcsrStudy?
  attachments        IcsrAttachmentLink[]
  flags              IcsrCaseFlag[]
  decisions          IcsrReportabilityDecision[]
  messages           IcsrE2bMessage[]
  @@unique([caseId, versionNo])
  @@map("icsr_case_version")
}

model IcsrReporter {                       // C.2.r
  id                 String   @id @db.Uuid
  caseVersionId      String   @db.Uuid
  caseVersion        IcsrCaseVersion @relation(fields: [caseVersionId], references: [id])
  seq                Int
  title              Bytes?   /// PII
  givenName          Bytes?   /// PII
  familyName         Bytes?   /// PII
  nameHmac           String?                                     // index aveugle (doublons)
  organisation       String?
  department         String?
  street             Bytes?   /// PII
  city               String?
  province           String?
  postcode           Bytes?   /// PII
  phone              Bytes?   /// PII
  email              Bytes?   /// PII
  country            String?  @db.Char(2)                       // C.2.r.3
  qualification      ReporterQualification                       // C.2.r.4
  isPrimaryForRegulatory Boolean @default(false)                 // C.2.r.5 (exactement un par version)
  consentToContact   Boolean?
  preferredLanguage  String?  @db.Char(2)
  @@map("icsr_reporter")
}

model IcsrPatient {                        // D
  id                 String   @id @db.Uuid
  caseVersionId      String   @unique @db.Uuid
  caseVersion        IcsrCaseVersion @relation(fields: [caseVersionId], references: [id])
  initials           Bytes?   /// PII (D.1)
  initialsHmac       String?
  recordNumbers      Bytes?   /// PII (D.1.1.1-4, JSON chiffré)
  birthDate          Bytes?   /// PII (D.2.1)
  birthDateHmac      String?
  ageAtOnsetValue    Decimal? @db.Decimal(6,2)                  // D.2.2a
  ageAtOnsetUnit     AgeUnit?                                    // D.2.2b
  gestationAtOnset   Json?                                       // D.2.2.1a/b (fœtus)
  ageGroup           AgeGroup?                                   // D.2.3
  weightKg           Decimal? @db.Decimal(6,2)                  // D.3
  heightCm           Decimal? @db.Decimal(5,1)                  // D.4
  sex                Sex      @default(unknown)                  // D.5
  lastMenstrualDate  Bytes?   /// PII (D.6)
  medicalHistoryText String?                                     // D.7.2 (relu : pas d'identifiant)
  concomitantTherapies Boolean?                                  // D.7.3
  deathDate          Bytes?   /// PII (D.9.1)
  autopsyDone        Boolean?                                    // D.9.3
  parent             Json?                                       // D.10 (structure chiffrée côté application si PII)
  medicalHistory     IcsrMedicalHistory[]
  pastDrugs          IcsrPastDrug[]
  deathCauses        IcsrDeathCause[]
  @@map("icsr_patient")
}

model IcsrMedicalHistory {                 // D.7.1.r
  id            String  @id @db.Uuid
  patientId     String  @db.Uuid
  patient       IcsrPatient @relation(fields: [patientId], references: [id])
  meddraVersion String
  lltCode       Int
  startDate     String?                                          // date partielle ISO (AAAA, AAAA-MM, AAAA-MM-JJ)
  continuing    Boolean?
  endDate       String?
  comments      String?
  familyHistory Boolean @default(false)
  @@map("icsr_medical_history")
}

model IcsrPastDrug {                       // D.8.r
  id            String  @id @db.Uuid
  patientId     String  @db.Uuid
  patient       IcsrPatient @relation(fields: [patientId], references: [id])
  nameAsReported String
  startDate     String?
  endDate       String?
  indicationLlt Int?
  reactionLlt   Int?
  meddraVersion String?
  @@map("icsr_past_drug")
}

model IcsrDeathCause {                     // D.9.2.r (reported) et D.9.4.r (autopsie)
  id            String  @id @db.Uuid
  patientId     String  @db.Uuid
  patient       IcsrPatient @relation(fields: [patientId], references: [id])
  kind          String                                           // reported|autopsy
  meddraVersion String
  lltCode       Int
  freeText      String?
  @@map("icsr_death_cause")
}

model IcsrProduct {                        // G.k
  id                   String   @id @db.Uuid
  caseVersionId        String   @db.Uuid
  caseVersion          IcsrCaseVersion @relation(fields: [caseVersionId], references: [id])
  seq                  Int
  role                 DrugRole                                  // G.k.1
  isBiomedProduct      Boolean
  productPresentationId String? @db.Uuid                        // → ProductPresentation (DIN Biomed)
  productId            String?  @db.Uuid                        // → Product
  nameAsReported       String                                    // G.k.2.2
  substances           Json                                      // G.k.2.3.r [{name, termIdVersion, termId, strength, unit}]
  countryObtained      String?  @db.Char(2)                     // G.k.2.4
  authorisationNumber  String?                                   // G.k.3.1 (DIN si canadien)
  authorisationCountry String?  @db.Char(2)                     // G.k.3.2
  mahName              String?                                   // G.k.3.3
  cumulativeDose       Json?                                     // G.k.5a/b
  gestationAtExposure  Json?                                     // G.k.6a/b
  actionTaken          ActionTaken?                              // G.k.8
  additionalInfoCodes  Int[]                                     // G.k.10.r (1..11)
  additionalInfoText   String?                                   // G.k.11
  dosages              IcsrDosage[]
  indications          IcsrIndication[]
  @@index([productPresentationId])
  @@map("icsr_product")
}

model IcsrDosage {                         // G.k.4.r
  id                 String  @id @db.Uuid
  productId          String  @db.Uuid
  product            IcsrProduct @relation(fields: [productId], references: [id])
  doseValue          Decimal? @db.Decimal(12,4)                 // .1a
  doseUnit           String?                                     // .1b UCUM
  numberOfUnits      Int?                                        // .2
  intervalValue      Decimal? @db.Decimal(8,2)                  // .3
  intervalUnit       String?                                     // .4 UCUM
  startDate          String?                                     // .5 (date partielle)
  endDate            String?                                     // .6
  batchLot           String?                                     // .7 (indexé pour M4)
  dosageText         String?                                     // .8
  doseFormText       String?                                     // .9.1
  doseFormTermId     String?                                     // .9.2b (EDQM)
  doseFormTermIdVer  String?                                     // .9.2a
  routeText          String?                                     // .10.1
  routeTermId        String?                                     // .10.2b
  routeTermIdVer     String?                                     // .10.2a
  parentRouteTermId  String?                                     // .11.2b
  @@index([batchLot])
  @@map("icsr_dosage")
}

model IcsrIndication {                     // G.k.7.r
  id            String @id @db.Uuid
  productId     String @db.Uuid
  product       IcsrProduct @relation(fields: [productId], references: [id])
  asReported    String?
  meddraVersion String?
  lltCode       Int?
  @@map("icsr_indication")
}

model IcsrReaction {                       // E.i
  id                  String   @id @db.Uuid
  caseVersionId       String   @db.Uuid
  caseVersion         IcsrCaseVersion @relation(fields: [caseVersionId], references: [id])
  seq                 Int
  verbatim            String                                     // E.i.1.1a (texte du déclarant ; revu sans identifiant)
  verbatimLanguage    String   @db.Char(3)                      // E.i.1.1b ISO 639-2
  translation         String?                                    // E.i.1.2
  meddraVersion       String                                     // E.i.2.1a
  lltCode             Int                                        // E.i.2.1b
  ptCode              Int                                        // dérivé
  primarySocCode      Int                                        // dérivé
  termHighlighted     Int?                                       // E.i.3.1 (1..4)
  seriousDeath        Boolean  @default(false)                   // E.i.3.2a
  seriousLifeThreat   Boolean  @default(false)                   // E.i.3.2b
  seriousHospital     Boolean  @default(false)                   // E.i.3.2c
  seriousDisability   Boolean  @default(false)                   // E.i.3.2d
  seriousCongenital   Boolean  @default(false)                   // E.i.3.2e
  seriousOtherMedical Boolean  @default(false)                   // E.i.3.2f
  seriousnessSource   String                                     // reporter|company|both (le déclarant prévaut)
  startDate           String?                                    // E.i.4
  endDate             String?                                    // E.i.5
  duration            Json?                                      // E.i.6a/b
  outcome             Outcome  @default(unknown)                 // E.i.7
  medicallyConfirmed  Boolean?                                   // E.i.8
  country             String?  @db.Char(2)                      // E.i.9
  @@index([ptCode])
  @@map("icsr_reaction")
}

model IcsrTest {                           // F.r
  id            String @id @db.Uuid
  caseVersionId String @db.Uuid
  caseVersion   IcsrCaseVersion @relation(fields: [caseVersionId], references: [id])
  testDate      String?
  meddraVersion String?
  lltCode       Int?
  testNameFree  String?
  resultCode    Int?                                             // F.r.3.1
  resultValue   String?
  resultUnit    String?
  normalLow     String?
  normalHigh    String?
  comments      String?
  moreInfo      Boolean?
  @@map("icsr_test")
}

model IcsrCausality {                      // G.k.9.i
  id                 String  @id @db.Uuid
  caseVersionId      String  @db.Uuid
  caseVersion        IcsrCaseVersion @relation(fields: [caseVersionId], references: [id])
  productId          String  @db.Uuid                           // → IcsrProduct
  reactionId         String  @db.Uuid                           // → IcsrReaction (G.k.9.i.1)
  source             String                                      // G.k.9.i.2.r.1 : reporter|company|regulator
  method             CausalityMethod                             // G.k.9.i.2.r.2
  result             String                                      // G.k.9.i.2.r.3 (ex. « possible »)
  reasonablePossibility Boolean                                  // règle de déclarabilité des cas sollicités
  onsetFromStart     Json?                                       // G.k.9.i.3.1a/b
  onsetFromLastDose  Json?                                       // G.k.9.i.3.2a/b
  rechallenge        Rechallenge?                                // G.k.9.i.4
  dechallenge        String?                                     // positive|negative|unknown|na (récit/H.4)
  assessedById       String? @db.Uuid
  assessedAt         DateTime? @db.Timestamptz
  @@unique([caseVersionId, productId, reactionId, source])
  @@map("icsr_causality")
}

model IcsrReferenceSafetyInfo {            // RSI = monographie canadienne versionnée
  id                 String   @id @db.Uuid
  productId          String   @db.Uuid                          // → Product
  documentVersionId  String   @db.Uuid                          // → DocumentVersion (monographie)
  effectiveFrom      DateTime @db.Timestamptz
  effectiveTo        DateTime? @db.Timestamptz
  meddraVersion      String
  terms              IcsrRsiTerm[]
  approvedSignatureId String? @db.Uuid
  @@index([productId, effectiveFrom])
  @@map("icsr_reference_safety_info")
}

model IcsrRsiTerm {
  id         String  @id @db.Uuid
  rsiId      String  @db.Uuid
  rsi        IcsrReferenceSafetyInfo @relation(fields: [rsiId], references: [id])
  ptCode     Int
  qualifier  String?                                             // gravité ou fréquence mentionnée (ex. « fatal » non listé)
  fatalListed Boolean @default(false)
  @@unique([rsiId, ptCode])
  @@map("icsr_rsi_term")
}

model IcsrExpectedness {
  id            String  @id @db.Uuid
  caseVersionId String  @db.Uuid
  caseVersion   IcsrCaseVersion @relation(fields: [caseVersionId], references: [id])
  productId     String  @db.Uuid                                // → IcsrProduct (suspect Biomed)
  reactionId    String  @db.Uuid
  rsiId         String  @db.Uuid
  systemProposal Boolean                                         // true = prévu selon la RSI
  expected      Boolean                                          // décision humaine
  rationale     String?                                          // obligatoire si ≠ proposition
  assessedById  String  @db.Uuid
  assessedAt    DateTime @db.Timestamptz
  @@unique([caseVersionId, productId, reactionId])
  @@map("icsr_expectedness")
}

model IcsrNarrative {                      // H
  id                  String  @id @db.Uuid
  caseVersionId       String  @unique @db.Uuid
  caseVersion         IcsrCaseVersion @relation(fields: [caseVersionId], references: [id])
  documentVersionId   String? @db.Uuid                          // → DocumentVersion (TipTap)
  narrativeEn         String                                     // H.1 (sans nom ni coordonnées ; contrôle automatique)
  narrativeFr         String?                                    // H.5.r.1a (langue « fre »)
  reporterComments    String?                                    // H.2
  senderDiagnosis     Json?                                      // H.3.r [{meddraVersion, lltCode}]
  senderComments      String?                                    // H.4
  @@map("icsr_narrative")
}

model IcsrLiteratureRef {                  // C.4.r
  id               String  @id @db.Uuid
  caseVersionId    String  @db.Uuid
  caseVersion      IcsrCaseVersion @relation(fields: [caseVersionId], references: [id])
  citation         String                                        // style Vancouver
  doi              String?
  m3ArticleId      String? @db.Uuid
  attachmentId     String? @db.Uuid                              // → Attachment (droits d'auteur : FLAG_LIT_ATTACH)
  @@index([doi])
  @@map("icsr_literature_ref")
}

model IcsrStudy {                          // C.5 (PSP, études de marché, études non interventionnelles)
  id               String @id @db.Uuid
  caseVersionId    String @unique @db.Uuid
  caseVersion      IcsrCaseVersion @relation(fields: [caseVersionId], references: [id])
  registrations    Json?                                         // C.5.1.r [{number, country}]
  studyName        String?                                       // C.5.2
  sponsorStudyNo   String?                                       // C.5.3
  studyTypeCode    Int?                                          // C.5.4 (CL8 révisée, package v1.11)
  programType      String?                                       // psp|market_research|nis
  @@map("icsr_study")
}

model IcsrAttachmentLink {                 // C.1.6.1.r
  id               String  @id @db.Uuid
  caseVersionId    String  @db.Uuid
  caseVersion      IcsrCaseVersion @relation(fields: [caseVersionId], references: [id])
  attachmentId     String  @db.Uuid                              // → Attachment (pii_flag)
  documentTitle    String                                        // C.1.6.1.r.1
  includeInE2b     Boolean @default(false)                       // C.1.6.1.r.2 (R3 uniquement)
  @@map("icsr_attachment_link")
}

model IcsrCaseFlag {
  id            String @id @db.Uuid
  caseVersionId String @db.Uuid
  caseVersion   IcsrCaseVersion @relation(fields: [caseVersionId], references: [id])
  situation     SpecialSituation
  m4NotifiedAt  DateTime? @db.Timestamptz                        // alerte M4 (REQ-M1-041)
  @@unique([caseVersionId, situation])
  @@map("icsr_case_flag")
}

model IcsrOtherIdentifier {                // C.1.9.1.r
  id         String @id @db.Uuid
  caseId     String @db.Uuid
  case       IcsrCase @relation(fields: [caseId], references: [id])
  source     String                                              // ex. « HC-CV », « LICENSOR:<nom> », « LIT »
  identifier String
  @@unique([source, identifier])
  @@map("icsr_other_identifier")
}

model IcsrLinkedReport {                   // C.1.10.r (parent/enfant, etc.)
  id           String @id @db.Uuid
  fromCaseId   String @db.Uuid
  fromCase     IcsrCase @relation("fromCase", fields: [fromCaseId], references: [id])
  toCaseId     String? @db.Uuid
  externalId   String?
  linkType     String                                            // parent_child|same_patient|other
  @@map("icsr_linked_report")
}

model IcsrDuplicateCandidate {
  id            String   @id @db.Uuid
  intakeId      String?  @db.Uuid
  caseAId       String?  @db.Uuid
  caseBId       String   @db.Uuid
  score         Decimal  @db.Decimal(5,2)
  ruleHits      Json                                              // détail des règles déclenchées (sans PII)
  decision      DuplicateDecision @default(pending)
  masterCaseId  String?  @db.Uuid
  decidedById   String?  @db.Uuid
  decidedAt     DateTime? @db.Timestamptz
  rationale     String?
  @@index([decision])
  @@map("icsr_duplicate_candidate")
}

model IcsrReportabilityDecision {
  id             String   @id @db.Uuid
  caseVersionId  String   @db.Uuid
  caseVersion    IcsrCaseVersion @relation(fields: [caseVersionId], references: [id])
  destination    Destination
  partnerId      String?  @db.Uuid                              // si LICENSOR
  required       Boolean
  ruleCode       String?                                         // ex. M1_HC_SERIOUS_DOMESTIC_ADR_15D
  ruleSetVersion String                                          // version du jeu de règles (REQ-M1-033)
  rationale      String
  deadlineId     String?  @db.Uuid                              // → Deadline
  decidedById    String   @db.Uuid
  decidedAt      DateTime @db.Timestamptz
  @@map("icsr_reportability_decision")
}

model IcsrFollowUpRequest {
  id              String   @id @db.Uuid
  caseId          String   @db.Uuid
  case            IcsrCase @relation(fields: [caseId], references: [id])
  reporterRef     String?                                        // id IcsrReporter (version courante)
  attemptNo       Int
  channel         String                                         // email|phone|mail|partner
  questions       Json                                           // liste de questions (gabarit)
  documentVersionId String? @db.Uuid                            // lettre générée
  plannedAt       DateTime @db.Timestamptz
  sentAt          DateTime? @db.Timestamptz
  dueAt           DateTime? @db.Timestamptz
  answeredAt      DateTime? @db.Timestamptz
  status          FollowUpStatus @default(planned)
  stopReason      String?                                        // REQ-M1-014
  @@map("icsr_follow_up_request")
}

model IcsrE2bMessage {
  id                 String        @id @db.Uuid
  caseVersionId      String        @db.Uuid
  caseVersion        IcsrCaseVersion @relation(fields: [caseVersionId], references: [id])
  destination        Destination
  partnerId          String?       @db.Uuid
  format             E2bFormat
  profile            String                                       // ex. hc-cv-r2@1.0, ich-r3@1.11
  batchNumber        String        @unique                        // N.1.2
  messageNumber      String        @unique                        // N.2.r.1
  senderId           String                                       // N.1.3
  receiverId         String                                       // N.1.4
  reportKind         VersionKind
  xmlAttachmentId    String?       @db.Uuid                       // → Attachment (WORM)
  xmlSha256          String?
  xsdValid           Boolean?
  ruleResults        Json?                                        // [{ruleId, severity, path, message}] sans PII
  status             MessageStatus @default(generated)
  submissionSignatureId String?    @db.Uuid                       // → Signature (submitted)
  submissionId       String?       @db.Uuid                       // → Submission (M6)
  sentAt             DateTime?     @db.Timestamptz
  supersededById     String?       @db.Uuid
  generatedById      String        @db.Uuid
  generatedAt        DateTime      @default(now()) @db.Timestamptz
  acks               IcsrE2bAck[]
  @@index([status])
  @@map("icsr_e2b_message")
}

model IcsrE2bAck {
  id                 String   @id @db.Uuid
  messageId          String?  @db.Uuid                            // null si non rapproché
  message            IcsrE2bMessage? @relation(fields: [messageId], references: [id])
  ackAttachmentId    String   @db.Uuid                            // → Attachment (XML brut)
  receivedAt         DateTime @db.Timestamptz
  ackBatchRef        String                                       // ACK.A.1 (lot ICSR acquitté)
  ackMessageRef      String?                                      // ACK.B.r.2 / C.1.1 acquitté
  batchCode          AckBatchCode                                 // ACK.A.4
  messageCode        AckMessageCode?                              // ACK.B.r.6
  receiverLocalNo    String?                                      // n° local attribué par SC (ex. AER), si fourni
  errors             Json?                                        // ACK.B.r.7
  reconciled         Boolean  @default(false)
  @@map("icsr_e2b_ack")
}

model IcsrSdeaTerms {                      // conditions d'échange par partenaire (paramètres d'entente)
  id                     String   @id @db.Uuid
  partnerId              String   @db.Uuid                       // → Partner
  agreementDocumentId    String   @db.Uuid                       // → Document (entente signée)
  effectiveFrom          DateTime @db.Timestamptz
  effectiveTo            DateTime? @db.Timestamptz
  productIds             String[] @db.Uuid
  inboundSeriousDays     Int                                      // partenaire → Biomed (cas graves)
  inboundNonSeriousDays  Int
  outboundSeriousDays    Int                                      // Biomed → partenaire
  outboundNonSeriousDays Int
  dayType                String   @default("calendar")            // calendar|business
  exchangeFormat         String                                   // e2b_r3|e2b_r2|cioms|line_listing
  literatureOwner        String                                   // biomed|partner (REQ-M1-010, éviter les doublons)
  foreignCasesScope      String                                   // règles d'exclusion (REQ-M1-011)
  reconciliationFrequency String                                  // monthly|quarterly
  hcSubmitter            String   @default("biomed")              // toujours Biomed (DAMM)
  @@map("icsr_sdea_terms")
}

model IcsrPartnerExchange {
  id              String   @id @db.Uuid
  partnerId       String   @db.Uuid
  caseId          String   @db.Uuid
  case            IcsrCase @relation(fields: [caseId], references: [id])
  caseVersionId   String?  @db.Uuid
  direction       ExchangeDirection
  partnerCaseNo   String?
  partnerAwareAt  DateTime? @db.Timestamptz                        // date de connaissance par le partenaire (jour 0)
  dueAt           DateTime? @db.Timestamptz
  exchangedAt     DateTime? @db.Timestamptz
  method          String                                           // e2b|cioms|secure_email|portal|sftp
  messageId       String?  @db.Uuid                                // → IcsrE2bMessage
  acknowledgedAt  DateTime? @db.Timestamptz
  lateDays        Int?
  @@map("icsr_partner_exchange")
}

model IcsrPartnerReconciliation {
  id              String   @id @db.Uuid
  partnerId       String   @db.Uuid
  periodStart     DateTime @db.Timestamptz
  periodEnd       DateTime @db.Timestamptz
  biomedCount     Int
  partnerCount    Int
  discrepancies   Json                                             // [{partnerCaseNo, caseNumber, issue}]
  status          String                                           // open|resolved
  documentVersionId String? @db.Uuid                              // rapport signé
  @@map("icsr_partner_reconciliation")
}

// ---- MedDRA (données de référence versionnées ; lecture exposée à M2/M3) ----
model MeddraVersion {
  version     String   @id                                         // "29.1"
  languages   String[]                                             // ["en","fr"]
  releasedAt  DateTime @db.Date
  loadedAt    DateTime @db.Timestamptz
  filesSha256 Json
  active      Boolean  @default(false)                             // une seule active
  activatedSignatureId String? @db.Uuid
  @@map("meddra_version")
}
model MeddraLlt {
  version  String
  code     Int
  nameEn   String
  nameFr   String?
  ptCode   Int
  current  Boolean
  @@id([version, code])
  @@index([version, ptCode])
  @@map("meddra_llt")
}
model MeddraPt {
  version      String
  code         Int
  nameEn       String
  nameFr       String?
  primarySoc   Int
  @@id([version, code])
  @@map("meddra_pt")
}
model MeddraHierarchy {                    // PT → HLT → HLGT → SOC (multiaxial)
  version  String
  ptCode   Int
  hltCode  Int
  hlgtCode Int
  socCode  Int
  primary  Boolean
  @@id([version, ptCode, hltCode, hlgtCode, socCode])
  @@map("meddra_hierarchy")
}
model MeddraTermName {                     // HLT, HLGT, SOC et SMQ (libellés)
  version String
  level   String                                                   // hlt|hlgt|soc|smq
  code    Int
  nameEn  String
  nameFr  String?
  @@id([version, level, code])
  @@map("meddra_term_name")
}
model MeddraSmqContent {                   // pour M2 (SMQ abus, dépendance et sevrage, etc.)
  version  String
  smqCode  Int
  termCode Int
  termLevel Int
  scope    String                                                  // narrow|broad
  @@id([version, smqCode, termCode])
  @@map("meddra_smq_content")
}
```

Contraintes supplémentaires, imposées par la migration SQL et testées :
- un seul `isPrimaryForRegulatory = true` par `caseVersionId` (index unique partiel) ;
- une seule `MeddraVersion.active = true` (index unique partiel) ;
- déclencheur d'immuabilité sur toutes les tables rattachées à une version verrouillée ;
- `IcsrCaseVersion.day0At IS NULL` si et seulement si `kind = 'amendment'`.

---

## 6. Règles d'échéance

Les règles sont déclarées dans `packages/contracts/deadlines/m1-icsr.ts`, par une demande de contrat à M0 (lot M1-01), et exécutées par `packages/deadlines`.

**Calcul commun** :
- La date du jour 0 est la date calendaire, en America/Toronto, de `day0At`.
- `due_at` = 23 h 59 min 59 s (America/Toronto) du jour 0 + N **jours civils**. Il n'y a aucun report pour les fins de semaine ni les jours fériés, ce qui est prudent et à confirmer (Q-07).
- La preuve de respect est `Submission.hcOfficialReceiptAt ≤ due_at` (horodatage de réception de Santé Canada ; à défaut `sentAt`, ce qui est signalé) **et** un ACK AA/CA rapproché. Un ACK AE/AR/CR ne vaut pas preuve. M1 appelle lui-même `deadlines.markMet` à la réception de `submission.e2b.ack_received` (INT-03).
- Rappels : J-5, J-2 et J0 (moteur M0). Jalons internes : triage à J+1, revue médicale à J+10, prêt à soumettre à J+13.
- Escalade : à J-2, `pv_head` ; à J0, `pv_head` + `qa` ; en cas de retard, `missed`, déviation et MCMP obligatoires (REQ-M1-035).

| RULE_CODE | Déclencheur | Jour 0 | Délai | Rappels / escalade | Preuve | REQ |
|---|---|---|---|---|---|---|
| `M1_HC_SERIOUS_DOMESTIC_ADR_15D` | cas grave (une réaction E.i.3.2 vraie), survenu au Canada ou pays inconnu, produit suspect Biomed, quel que soit le caractère prévu, spontané ou sollicité avec possibilité raisonnable | `IcsrCase.day0At` (version initiale) | 15 j | J-5/J-2/J0 ; pv_head, qa | ACK AA/CA du message R3/R2 | 002, 005 |
| `M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D` | cas grave **et** imprévu (monographie canadienne), survenu hors Canada, non exclu par les critères de l'Avis 4.3 | idem | 15 j | idem | idem | 003, 011 |
| `M1_HC_DOMESTIC_UNUSUAL_LOE_15D` | manque d'efficacité inhabituel au Canada, produit `isNewDrugDiv8 = true` (par défaut vrai, Q-05) | idem | 15 j | idem | idem | 025 |
| `M1_HC_SIGNIFICANT_FOLLOWUP_15D` | version `followup` avec `significantNewInfo = true` d'un cas déjà déclarable ; aussi un cas non grave qui devient grave | `IcsrCaseVersion.day0At` (réception du suivi) | 15 j | idem | ACK du message de suivi | 014 |
| `M1_HC_DOWNGRADE_STOP` | un cas grave reclassé non grave avant soumission | — | ferme l'échéance au statut `waived`, avec justification signée par pv_head | — | décision signée | 014 |
| `M1_HC_NULLIFICATION_INTERNAL_15D` | doublon ou cas erroné confirmé (déjà soumis) | date de confirmation | 15 j (**interne**, aucun délai réglementaire trouvé) | J-2 | ACK de l'annulation | 016, 040 |
| `M1_HC_AMENDMENT_INTERNAL_30D` | version `amendment` d'un cas déjà soumis | date de création de la version (pas de nouveau jour 0) | 30 j (interne) | J-5 | ACK | 015 |
| `M1_HC_ACK_EXPECTED_2BD` | message `sent` sans ACK | `sentAt` | 2 jours ouvrables (interne, à confirmer avec le BGRPC) | à l'échéance, tâche critique à pv_head (le délai de 15 j peut être menacé) | ACK reçu | 039 |
| `M1_HC_ACK_REJECT_RESUBMIT_1BD` | ACK AE/AR/CR | réception de l'ACK | 1 jour ouvrable, **et** au plus tard à l'échéance réglementaire d'origine | immédiat : pv_head | nouvel ACK AA/CA | 039 |
| `M1_PARTNER_OUTBOUND_SERIOUS` | cas grave sur un produit sous licence ; entente active | `day0At` | `IcsrSdeaTerms.outboundSeriousDays` (prudent par défaut : **2 jours civils**, à confirmer dans chaque entente) | J0 | `IcsrPartnerExchange.exchangedAt` + accusé du partenaire | 017 |
| `M1_PARTNER_OUTBOUND_NONSERIOUS` | cas non grave sur un produit sous licence | `day0At` | `outboundNonSeriousDays` (défaut 30 j) | J-5 | idem | 017 |
| `M1_PARTNER_INBOUND_TIMELINESS` | intake de canal `partner` | `partnerReceivedAt` | `inboundSeriousDays` / `inboundNonSeriousDays` | indicateur seulement (retard du partenaire) | écart calculé | 005, 017 |
| `M1_PARTNER_RECONCILIATION` | entente active | début de période | mensuelle par défaut (`reconciliationFrequency`) | J-5 | rapport de réconciliation signé | 017 |
| `M1_INT_FOLLOWUP_ATTEMPTS` | cas grave ou imprévu, ou grossesse, avec données manquantes | `day0At` | 1re demande à J+3, relances à J+14 et J+28, puis arrêt justifié | J0 | `IcsrFollowUpRequest` | 014, 026 |
| `M1_INT_PREGNANCY_OUTCOME` | indicateur `pregnancy_exposure` | `day0At` | date prévue d'accouchement + 30 j, puis suivi du nourrisson selon la PON | J-5 | réponse ou arrêt justifié | 026 |
| `M1_RSD_ALERT_TO_M4` | indicateur `diversion`, vol ou perte évoqué, ou `counterfeit`, sur une substance désignée | création de l'indicateur | **immédiat** (événement), avec accusé de M4 attendu dans les 4 h ouvrables | qp_rsd, pv_head | `IcsrCaseFlag.m4NotifiedAt` + accusé de M4 | 041 |
| `M1_HC_CASE_RETENTION_25Y` *(classe de conservation `RetentionClassDef` de M0, pas une échéance : INT-10)* | création du cas | `createdAt` | 25 ans | rappel à M7 avant toute purge (purge interdite par défaut) | — | 031 |
| `M1_MEDDRA_UPVERSION` | nouvelle version MSSO disponible (mars et septembre) | date de publication | activation dans 60 j (interne, à confirmer avec le BGRPC) | J-15 | `MeddraVersion.activatedSignatureId` | 020 |

**Indicateurs de configuration** (valeurs prudentes par défaut, modifiables seulement par `pv_head` avec signature) :

| Indicateur | Défaut | Motif |
|---|---|---|
| `HC_CV_FORMAT` | `R2` | R3 « en cours de mise en œuvre » (REQ-M1-019) ; passer à `R3` sur confirmation du BGRPC |
| `HC_REGIONAL_PROFILE` | `hc-cv-r2@draft` | spécifications régionales à obtenir |
| `TREAT_MEDICALLY_IMPORTANT_AS_SERIOUS` | `true` | Q-03 |
| `UNKNOWN_COUNTRY_IS_DOMESTIC` | `true` | prudence |
| `FATAL_NOT_LISTED_IS_UNEXPECTED` | `true` | un décès non mentionné dans la monographie rend le cas imprévu |
| `LOE_RULE_ENABLED_FOR_ALL_BIOMED_DINS` | `true` | Q-05 |
| `TRANSMIT_REPORTER_IDENTITY_TO_HC` | `false` (`nullFlavor MSK`) | Loi 25 ; à confirmer (Q-09) |
| `TRANSMIT_PATIENT_DOB_TO_HC` | `false` (âge transmis) | minimisation |
| `FLAG_LIT_ATTACH` | `false` | droits d'auteur des articles (C.4.r.2) |
| `CV_DB_IMPORT_ENABLED` | `true` (conscience et doublons) ; `CV_DB_CASES_AUTO_SUBMIT = false` | REQ-M1-012, Q-04 |
| `DUE_TIME_MODE` | `end_of_day_toronto` | Q-07 |
| `INTERNAL_TARGET_ON_TIME_RATE` | `0.95` | cible interne Biomed (aucun seuil officiel trouvé) |

---

## 7. API

Base : `/api/v1/m1`. Schémas Zod dans `packages/contracts/m1/*`. Toutes les écritures passent par `audit.record`. Aucune PII dans les URL ni dans les paramètres de requête.

| Méthode | Chemin | Rôle | Entrée | Sortie | Événements émis |
|---|---|---|---|---|---|
| POST | `/intakes` | tout employé authentifié (`employee`) | `IntakeCreateDto` (canal, texte, pièces jointes, date de connaissance) | `{id, intakeNumber}` | `icsr.intake.received` |
| POST | `/intakes/import/e2b` | pv_specialist | fichier XML (R2/R3) + `partnerId` | intakes créés + rapport d'analyse | `icsr.intake.received` (n) |
| POST | `/intakes/import/cioms` | pv_specialist | PDF + champs saisis | intake | `icsr.intake.received` |
| GET | `/intakes?status=&channel=&from=&to=` | pv_* , qa, auditor | filtres | liste paginée (PII masquée) | — |
| POST | `/intakes/{id}/validity` | pv_specialist | 4 critères + preuves + dates | intake avec `day0At` | `icsr.intake.validated` |
| POST | `/intakes/{id}/duplicate-check` | pv_specialist | — | candidats + scores | — |
| POST | `/intakes/{id}/link` | pv_specialist | `{mode: new_case\|followup\|duplicate, caseId?}` | cas / version | `icsr.case.created` ou `icsr.case.followup_received` |
| POST | `/intakes/{id}/out-of-scope` | medical_reviewer | critère d'exclusion + justification | intake | `icsr.intake.excluded` |
| GET | `/cases` | pv_*, qa, ra, auditor | filtres (statut, produit, DIN, gravité, échéance, partenaire) | liste | — |
| GET | `/cases/{id}` | idem | `?version=n&unmask=reason` | cas complet (PII masquée sauf motif) | (audit d'un démasquage) |
| PATCH | `/cases/{id}/versions/{v}` | pv_specialist, medical_reviewer | correctif JSON partiel (sections C/D/E/F/G/H) | version | `icsr.case.updated` |
| POST | `/cases/{id}/versions` | pv_specialist | `{kind: followup\|amendment, significantNewInfo, latestInfoAt, changeSummary}` | nouvelle version (clonée) | `icsr.case.version_created` |
| POST | `/cases/{id}/versions/{v}/transition` | selon §3.3 | `{to, reason}` | version / cas | `icsr.case.status_changed` |
| POST | `/cases/{id}/versions/{v}/triage` | medical_reviewer | gravité, caractère prévu, pays, situations | décisions de déclarabilité | `icsr.case.triaged` |
| PUT | `/cases/{id}/versions/{v}/causality` | medical_reviewer | liste `IcsrCausality` | — | — |
| POST | `/cases/{id}/versions/{v}/narrative/draft` | pv_specialist | — | brouillon de récit généré depuis les champs structurés (à relire) | — |
| POST | `/cases/{id}/versions/{v}/sign-challenge` | medical_reviewer / pv_head | `{meaning}` | `SignatureChallenge` (instantané canonique calculé par M1) | — |
| POST | `/cases/{id}/versions/{v}/sign` | medical_reviewer / pv_head | `{meaning: reviewed\|approved, esign: EsignProof}` | signature ; verrouillage si `approved` | `icsr.case.version_locked` |
| POST | `/cases/{id}/versions/{v}/messages` | pv_specialist | `{destination, partnerId?}` | message généré + résultats de validation | `icsr.message.generated`, `icsr.message.validated` ou `icsr.message.validation_failed` |
| GET | `/messages/{id}` / `/messages/{id}/xml` | pv_*, qa, auditor | — | métadonnées / XML (téléchargement audité) | — |
| POST | `/messages/{id}/submit` | pv_head | `{esign: EsignProof}` (signature `submitted`, unique pour cette `Submission`, INT-04) | M1 appelle `POST /api/v1/m6/submissions` (`authority = HC_CV`, `sourceRef` = message, `deadlineId`) ; retourne `{submissionId}` | `icsr.message.submission_requested` |
| — | (interne) consommateur de `submission.e2b.ack_received` | système | `{submissionId, icsrMessageId, ackCode, ackFileId}` puis lecture du fichier d'ACK | ACK rapproché | `icsr.message.acknowledged` ou `icsr.message.rejected` |
| POST | `/cases/{id}/nullify` | pv_head | `{reason, masterCaseId?, esign: EsignProof}` | version d'annulation + message | `icsr.case.nullification_requested` |
| POST | `/cases/{id}/follow-ups` | pv_specialist | demande (gabarit, questions, canal) | demande + lettre (DocumentVersion) | `icsr.followup.requested` |
| PATCH | `/follow-ups/{id}` | pv_specialist | réponse / arrêt + motif | — | `icsr.followup.closed` |
| GET/POST | `/duplicates` , `/duplicates/{id}/decision` | pv_specialist + medical_reviewer | décision | — | `icsr.case.duplicate_confirmed` |
| GET/POST/PUT | `/rsi` , `/rsi/{id}/terms` | medical_reviewer, regulatory_affairs | monographie (DocumentVersion) + PT | RSI | `icsr.rsi.activated` |
| GET | `/meddra/search?q=&lang=&version=` | pv_*, M2/M3 (service) | texte | LLT/PT/SOC | — |
| POST | `/meddra/versions` / `/meddra/versions/{v}/activate` | admin_system / pv_head (`esign: EsignProof`) | ZIP MSSO | version chargée / activée + rapport d'impact | `icsr.meddra_version.activated` |
| GET/PUT | `/partners/{id}/sdea-terms` | pv_head | `IcsrSdeaTerms` | — | — |
| POST | `/cases/{id}/exchanges` | pv_specialist | `{partnerId, direction, method}` | échange (+ message E2B ou CIOMS) | `icsr.partner_exchange.sent` |
| POST | `/partners/{id}/reconciliations` | pv_specialist | période + liste partenaire (CSV) | écarts | `icsr.reconciliation.completed` |
| GET | `/cases/{id}/exports/cioms?lang=fr\|en` | pv_*, qa | — | PDF/A et DOCX (via M0 documents) | (audit d'export) |
| GET | `/exports/line-listing?…` | pv_*, qa, ra | filtres | CSV + PDF/A | (audit d'export) |
| GET | `/dashboards/compliance?from=&to=&groupBy=` | pv_*, qa, auditor | — | indicateurs (§9) | — |
| GET | `/metrics/annual-summary?productId=&from=&to=` | pv_head, pv_specialist | période de 12 mois | agrégats (aperçu de l'écran §9.11, calculé depuis `/aggregate/cases`) | — |
| GET | `/aggregate/cases?substanceId&receivedFrom&receivedTo&asOf` | M2 (compte de service, permission `m1.aggregate.read`), pv_head | période ; `asOf` = instant de gel (reproductible : versions verrouillées à `asOf`) | par cas, **sans PII** : `caseId`, `receivedAt`, `day0`, `country`, `sourceType`, `serious`, `seriousnessCriteria[]`, `expectedness`, `outcome`, `ageGroup`, `sex`, `pts[]` (code, SOC, version MedDRA), `specialSituations[]`, `suspectPresentationIds[]`, `submittedToHcAt`, `nullified` (DC-M2-03, acceptée) | — |
| POST | `/cases/from-literature` | M3 (compte de service, permission `m1.case.create_from_literature`) | entrée DC-M3-01 (`m3OutcomeId` = clé d'idempotence ; `day0` imposé par M3, `day0At` = 00:00 HE de ce jour) | `{intakeId, intakeNumber, caseId?, caseNumber?, status: created\|followup_linked\|duplicate_review}` : M1 crée un `IcsrIntake` (`channel = literature`, `valid`), exécute le contrôle de doublons et crée le cas s'il n'y a aucun candidat ; sinon revue humaine (§3.1 étape 3) | `icsr.intake.received`, `icsr.case.created` (avec `sourceRef`) |
| GET | `/cases/search?pmid=&doi=` | M3 (compte de service) | identifiants de publication (pas de PII) | `[{caseId, caseNumber, literaturePatientIndex}]` (DC-M3-02, acceptée) | — |
| GET | `/config/flags` | pv_head, qa, auditor | — | indicateurs M1 (lecture). La modification passe par M0 (`/api/v1/m0/config-changes`, approbation `pv_head`) : flags déclarés dans le manifeste M1 (`ownerModule = m1`) | — (M0 émet `core.config.changed`) |

---

## 8. Événements

Les schémas vivent dans `packages/contracts/events/m1/*` (demande de contrat, lot M1-01). **Aucune PII dans les charges utiles** : seulement des identifiants, des codes MedDRA et des booléens.

**Publiés**

| Événement | Charge utile | Consommateurs |
|---|---|---|
| `icsr.intake.received` | `{intakeId, channel, receivedAt, awarenessPartyOrgId}` | M0 (tâches) |
| `icsr.intake.validated` | `{intakeId, day0At}` | M0 deadlines |
| `icsr.intake.excluded` | `{intakeId, exclusionCriterion}` | M7 (traçabilité) |
| `icsr.case.created` | `{caseId, caseNumber, productIds[], day0At, isControlledSubstance, sourceRef?: EntityRef}` (`sourceRef` = issue M3 ou plainte M4) | M0 search, M2, **M3** (lien `m1CaseId`), **M4** (lien `m1CaseId`) |
| `icsr.case.updated` / `icsr.case.version_created` / `icsr.case.status_changed` | `{caseId, versionNo, from?, to?, changedSections?}` | M0 search, M7 |
| `icsr.case.triaged` | `{caseId, versionNo, isSerious, isUnexpected, isDomestic, ruleCodes[]}` | M0 deadlines, M2 |
| `icsr.case.followup_received` | `{caseId, versionNo, significantNewInfo, day0At?}` | M0 deadlines |
| `icsr.case.version_locked` | `{caseId, versionNo, snapshotSha256, meddraVersion, productIds[], ptCodes[]}` | M2 (signaux), M7 |
| `icsr.case.special_situation_flagged` | `{caseId?, intakeId, intakeReceivedAt, awarenessPartyOrgId, situations[], substanceIds[], rsdSchedules[], batchLots[]}` (`caseId` absent pour une information `non_case_information`) | **M4** (incident RSD si vol, perte ou détournement d'une substance désignée : frontière INT-05), M2 |
| `icsr.case.quality_issue_flagged` | `{caseId, productPresentationId, batchLot, situation: counterfeit\|quality_defect\|expired_product}` | **M4** (plainte qualité) |
| `icsr.message.generated` / `icsr.message.validated` / `icsr.message.validation_failed` | `{messageId, caseId, format, profile, errorCount}` | M7 |
| `icsr.message.submission_requested` | `{messageId, caseId, destination, attachmentId, sha256, submissionId}` | M7 (traçabilité). La `Submission` est créée par l'appel synchrone `POST /api/v1/m6/submissions` (INT-02), pas par cet événement |
| `icsr.case.submitted` | `{caseId, versionNo, messageId, submissionId, sentAt, ruleCode, dueAt}` | M0 deadlines, M2 |
| `icsr.message.acknowledged` | `{messageId, batchCode, messageCode, receiverLocalNo?}` | M0 deadlines (`met`), M2 |
| `icsr.message.rejected` | `{messageId, batchCode, messageCode, errorCount}` | M0 tasks (critique) |
| `icsr.case.nullification_requested` / `icsr.case.nullified` | `{caseId, masterCaseId?, reasonCode}` | M2 |
| `icsr.case.duplicate_confirmed` | `{masterCaseId, duplicateCaseId}` | M2 |
| `icsr.followup.requested` / `icsr.followup.closed` | `{caseId, attemptNo, status}` | M0 tasks |
| `icsr.partner_exchange.sent` | `{caseId, partnerId, direction, dueAt, exchangedAt}` | M0 |
| `icsr.reconciliation.completed` | `{partnerId, period, discrepancyCount}` | M7 |
| `icsr.meddra_version.activated` | `{version, previousVersion}` | M2, M3 |
| `icsr.rsi.activated` | `{productId, rsiId, effectiveFrom}` | M2 |
| ~~`icsr.config.flag_changed`~~ | remplacé par `core.config.changed` (M0), les flags M1 étant gérés par M0 | — |

**Consommés**

| Événement | Producteur | Action de M1 |
|---|---|---|
| (aucun événement) | M3 | les cas de littérature arrivent par l'API `POST /cases/from-literature` (DC-M3-01 ; un seul chemin, INT-06) |
| `supply.complaint.adverse_event_detected` | M4 | crée un intake `quality_complaint`, lié à la plainte (`sourceRef`), jour 0 = `receivedAt` de la plainte |
| `supply.rsd_incident.detected` (avec `sourceRef` = cas ou intake M1) | M4 | renseigne `IcsrCaseFlag.m4NotifiedAt` (accusé de M4 de la règle `M1_RSD_ALERT_TO_M4`) |
| `submission.transmission.sent` / `submission.transmission.failed` | M6 | message `sent` / tâche critique |
| `submission.e2b.ack_received` | M6 | rapprochement de l'ACK (consommateur interne, ex-`/acks/import`) ; `markMet` si AA/CA |
| `core.deadline.reminder_sent` / `core.deadline.missed` | M0 | notification ; à l'échec, déviation (M7) |
| `regwatch.cv_extract.loaded` | M5 | import de l'extrait Canada Vigilance pour la détection des doublons (REQ-M1-012) ; M5 est seul à télécharger l'extrait |
| `homologation.labelling.updated` | M5 | tâche : mettre à jour la RSI (monographie Biomed approuvée) |
| `core.referential.updated` | M0 | rafraîchir le cache DIN et produit |

---

## 9. Écrans

1. **Déclarer un effet indésirable** (formulaire interne, FR/EN, pour tout employé). Champs minimaux guidés par les 4 critères, date et heure de connaissance, pièce jointe. Accusé avec numéro d'intake. L'employé ne voit pas le cas ensuite.
2. **Boîte de réception PV**. Liste des intakes par canal, avec compte à rebours vers le jour 0 + 15. Actions : valider, demander un complément, rattacher, exclure.
3. **Contrôle des doublons**. Comparaison côte à côte (PII masquée), score et règles déclenchées. Décision à deux personnes pour une fusion.
4. **Poste de travail du cas**, avec bandeau : numéro, statut, échéance, gravité, caractère prévu, pays, situations spéciales, badge « substance désignée ». Onglets : Général (C.1), Déclarants (C.2), Patient (D), Produits et posologies (G), Réactions (E), Examens (F), Causalité (matrice produit × réaction), Récit (éditeur TipTap FR/EN), Littérature et étude (C.4/C.5), Pièces jointes, Suivis, Versions (diff entre versions), Messages et ACK, Échanges partenaires, Audit.
5. **Codeur MedDRA**. Recherche LLT FR/EN, hiérarchie, version active, avertissement si un LLT est non courant.
6. **Gestion des RSI**. Monographies par produit, PT listés, dates d'effet.
7. **Messages E2B**. XML formaté, rapport de validation (XSD, ICH, Santé Canada), téléchargement audité, soumission (MFA).
8. **Suivi des ACK**. Messages sans ACK au-delà de 2 jours ouvrables, rejets, rapprochement manuel.
9. **Partenaires et ententes de PV**. Conditions, échanges en retard, réconciliations.
10. **Tableau de bord de conformité** :
    - taux de respect des 15 jours (soumis à temps / déclarables), par mois, produit, DIN, source, partenaire et règle, comparé à la cible interne ;
    - retards : nombre de jours, cause (partenaire, interne, technique, rejet d'ACK), MCMP liée ;
    - cas à J-5 et J-2 ;
    - délai médian du jour 0 à la soumission ;
    - taux de rejet des ACK ;
    - ponctualité des partenaires (date de connaissance du partenaire → réception Biomed) ;
    - suivis ouverts et grossesses en suivi ;
    - volume par canal ;
    - cas « substance désignée » et situations spéciales (abus, mésusage, dépendance, surdose, erreur de médication, détournement, manque d'efficacité).
11. **Métriques pour le sommaire annuel** (aperçu de l'API M2). Comptes par produit et DIN, gravité, caractère prévu, source, pays, SOC/PT, situations spéciales, sur une période de 12 mois.
12. **Paramètres M1**. Indicateurs de configuration, jeux de règles versionnés, versions MedDRA.

---

## 10. Documents, gabarits et exports

| Gabarit (M0 documents) | Champs fusionnés | Format | Signature |
|---|---|---|---|
| CIOMS I (FR, EN) | champs 1 à 25 depuis le modèle canonique (`packages/e2b/cioms`) | PDF/A + DOCX | aucune (copie de la version verrouillée) |
| Récit de cas (H.1/H.5) | patient (âge, sexe), chronologie, produits, réactions, évolution, causalité, commentaires | TipTap → texte | `authored` (version) |
| Lettre de suivi au déclarant (FR, EN ; professionnel ou consommateur) | n° de cas, questions, échéance de réponse | DOCX / PDF/A | aucune |
| Accusé de réception au déclarant | n° de cas | courriel (sans PII de santé) / PDF | aucune |
| Bordereau de transmission au concédant | n° Biomed, n° partenaire, version, dates | PDF/A | aucune |
| Rapport de réconciliation avec un partenaire | comptes, écarts, actions | DOCX / PDF/A | `reviewed` (pv_specialist), `approved` (pv_head) |
| Liste linéaire | n°, version, pays, gravité, caractère prévu, PT, produit, DIN, lot, issue | CSV + PDF/A | aucune |
| Message E2B(R3) / E2B(R2) | §5 → §10.1 | XML (WORM) | `submitted` (pv_head) |
| Justification de non-déclarabilité ou d'arrêt de suivi | règle, motif | intégrée à la version | `approved` |

### 10.1 Correspondance champs → E2B(R3) (éléments clés)

La colonne R2 (repli, `HC_CV_FORMAT = R2`) est **à confirmer** contre la DTD ICH ICSR 2.1 et le document technique du BGRPC.

| Champ BioVigil | E2B(R3) | E2B(R2) (repli) | Règle / remarque |
|---|---|---|---|
| `IcsrE2bMessage.batchNumber` | N.1.2 | `messagenumb` | unique ; 1 ICSR par lot (défaut) |
| `senderId` / `receiverId` | N.1.3 / N.1.4 | `messagesenderidentifier` / `messagereceiveridentifier` | identifiants attribués par le BGRPC (**à confirmer**) |
| `generatedAt` | N.1.5, N.2.r.4 | `messagedate` | format HL7 TS avec fuseau |
| `messageNumber` | N.2.r.1 | — | unique |
| `IcsrCase.safetyReportId` | C.1.1 | `safetyreportid` | `CA-BIOMED-AAAANNNNNN` (pays de la source principale) ; stable pour toutes les versions |
| `generatedAt` | C.1.2 | `transmissiondate` | — |
| `IcsrCase.reportType` | C.1.3 | `reporttype` | littérature : 1 sauf étude ; PSP : 2 (**à confirmer**, CL8 v1.11) |
| `IcsrCase.initialReceiptAt` | C.1.4 | `receivedate` | date de connaissance de Biomed ou du partenaire |
| `IcsrCaseVersion.latestInfoAt` | C.1.5 | `receiptdate` | — |
| `IcsrAttachmentLink` | C.1.6.1, C.1.6.1.r.1/.r.2 | `additionaldocument`, `documentlist` | pièces jointes en base64 seulement en R3 |
| décision `required` pour HC | C.1.7 | `fulfillexpeditecriteria` (1/2) | true si règle HC_*_15D |
| `IcsrCase.worldwideUid` / `firstSender` | C.1.8.1 / C.1.8.2 | `companynumb` / — | jamais modifié par un retransmetteur |
| `IcsrOtherIdentifier` | C.1.9.1, C.1.9.1.r.1/.r.2 | `duplicate`, `reportduplicate` (`duplicatesource`, `duplicatenumb`) | n° partenaire, n° AER Canada Vigilance |
| `IcsrLinkedReport` | C.1.10.r | `linkedreport.linkreportnumb` | parent/enfant |
| `IcsrCaseVersion.kind = nullification/amendment` | C.1.11.1 / C.1.11.2 | `casenullification` / `nullificationreason` | amendement : R3 seulement |
| `IcsrReporter.*` (nom, adresse) | C.2.r.1.x / C.2.r.2.x | `reportertitle`, `reportergivename`, `reporterfamilyname`, `reporterorganization`… | MSK si `TRANSMIT_REPORTER_IDENTITY_TO_HC = false` |
| `IcsrReporter.country` | C.2.r.3 | `reportercountry` | — |
| `IcsrReporter.qualification` | C.2.r.4 | `qualification` | 1 médecin, 2 pharmacien, 3 autre professionnel de la santé, 4 avocat, 5 consommateur |
| `isPrimaryForRegulatory` | C.2.r.5 | (1er `primarysource`) | exactement 1 |
| constantes Biomed (`Organization`) | C.3.1 (=1), C.3.2, C.3.3.x, C.3.4.x | `sender` | coordonnées professionnelles du service de PV |
| `IcsrLiteratureRef.citation` | C.4.r.1 (C.4.r.2 si `FLAG_LIT_ATTACH`) | `literaturereference` | Vancouver |
| `IcsrStudy` | C.5.1.r, C.5.2, C.5.3, C.5.4 | `study` (`studyname`, `sponsorstudynumb`, `observestudytype`) | sollicité |
| `IcsrPatient.initials` | D.1 | `patientinitial` | MSK si inconnu |
| `recordNumbers` | D.1.1.1-4 | `patientgpmedicalrecordnumb`… | non transmis par défaut (MSK) |
| `birthDate` | D.2.1 | `patientbirthdate` | non transmis par défaut ; âge envoyé |
| `ageAtOnsetValue/Unit` | D.2.2a/b | `patientonsetage`, `patientonsetageunit` | UCUM en R3 ; codes 800-805 en R2 |
| `gestationAtOnset` | D.2.2.1a/b | `gestationperiod`, `gestationperiodunit` | fœtus |
| `ageGroup` | D.2.3 | `patientagegroup` | — |
| `weightKg` / `heightCm` / `sex` | D.3 / D.4 / D.5 | `patientweight` / `patientheight` / `patientsex` | sexe : 1 M, 2 F ou nullFlavor |
| `lastMenstrualDate` | D.6 | `patientlastmenstrualdate` | — |
| `IcsrMedicalHistory` | D.7.1.r.1a/b, .2-.6 | `medicalhistoryepisode` | MedDRA LLT |
| `medicalHistoryText` / `concomitantTherapies` | D.7.2 / D.7.3 | `patientmedicalhistorytext` / — | — |
| `IcsrPastDrug` | D.8.r | `patientpastdrugtherapy` | — |
| `deathDate`, `IcsrDeathCause`, `autopsyDone` | D.9.1, D.9.2.r, D.9.3, D.9.4.r | `patientdeath`… | — |
| `parent` | D.10 | `parent` | cas parent/enfant |
| `IcsrReaction.verbatim` / `verbatimLanguage` | E.i.1.1a / E.i.1.1b | `primarysourcereaction` / — | mot pour mot (REQ-M1-021) |
| `translation` | E.i.1.2 | — | EN si la source est en FR |
| `meddraVersion` / `lltCode` | E.i.2.1a / E.i.2.1b | `reactionmeddraversionllt` / `reactionmeddrallt` (+ PT en R2) | version active |
| `termHighlighted` | E.i.3.1 | `termhighlighted` | — |
| `serious*` (6) | E.i.3.2a-f (par réaction ; true ou nullFlavor NI) | `serious` + `seriousnessdeath`… (au niveau du cas : OU logique) | réaction non grave : tous à NI |
| `startDate` / `endDate` / `duration` | E.i.4 / E.i.5 / E.i.6a/b | `reactionstartdate` / `reactionenddate` / `reactionduration` | dates partielles permises |
| `outcome` | E.i.7 (0-5) | `reactionoutcome` (1-6 ; 0 → 6) | **à confirmer** |
| `medicallyConfirmed` | E.i.8 | `medicallyconfirm` (cas) | — |
| `country` | E.i.9 | `occurcountry` (cas) | détermine `isDomestic` |
| `IcsrTest` | F.r.1-F.r.7 | `test` | — |
| `IcsrProduct.role` | G.k.1 (1-4) | `drugcharacterization` (1-3) | 4 « non administré » sans équivalent en R2 → G.k.11 |
| `nameAsReported` | G.k.2.2 | `medicinalproduct` | — |
| `substances` | G.k.2.3.r.1-.3 | `activesubstance.activesubstancename` | — |
| `countryObtained` | G.k.2.4 | `obtaindrugcountry` | — |
| `authorisationNumber` (DIN) / `authorisationCountry` (CA) / `mahName` (Biomed) | G.k.3.1 / G.k.3.2 / G.k.3.3 | `drugauthorizationnumb` / `drugauthorizationcountry` / `drugauthorizationholder` | pour un DIN Biomed : titulaire = Biomed |
| `IcsrDosage.*` | G.k.4.r.1-.11 | `drugstructuredosagenumb`, `drugstructuredosageunit`, `drugseparatedosagenumb`, `drugintervaldosageunitnumb`, `drugintervaldosagedefinition`, `drugstartdate`, `drugenddate`, `drugbatchnumb`, `drugdosagetext`, `drugdosageform`, `drugadministrationroute` | forme et voie : TermID EDQM en R3 ; code ICH de voie en R2 (**à confirmer**) |
| `cumulativeDose` / `gestationAtExposure` | G.k.5a/b / G.k.6a/b | `drugcumulativedosagenumb` / `reactiongestationperiod` | — |
| `IcsrIndication` | G.k.7.r.1-.2 | `drugindication` | MedDRA |
| `actionTaken` | G.k.8 (0,1-4,9) | `actiondrug` (1-6 ; 0 → 5, 9 → 6) | **à confirmer** |
| `IcsrCausality` | G.k.9.i.1, G.k.9.i.2.r.1-.3 | `drugreactionrelatedness` (`drugassessmentsource`, `drugassessmentmethod`, `drugresult`) | une ligne par source |
| `onsetFromStart` / `onsetFromLastDose` | G.k.9.i.3.1a/b / G.k.9.i.3.2a/b | `drugstartperiod` / `druglastperiod` | — |
| `rechallenge` | G.k.9.i.4 (1-4) | `drugrecurreadministration` (1-3) | — |
| `additionalInfoCodes` (depuis `IcsrCaseFlag`) | G.k.10.r | — (texte dans `drugadditional`) | 2 surdose, 7 erreur, 8 mésusage, 9 abus, 10 professionnelle, 11 hors indication, 1 contrefaçon |
| `additionalInfoText` | G.k.11 | `drugadditional` | — |
| `IcsrNarrative.narrativeEn` | H.1 (obligatoire) | `narrativeincludeclinical` | contrôle automatique : aucun nom ni coordonnée |
| `reporterComments` / `senderDiagnosis` / `senderComments` | H.2 / H.3.r / H.4 | `reportercomment` / `senderdiagnosis` / `sendercomment` | — |
| `narrativeFr` | H.5.r.1a/b (langue `fre`) | — | — |
| éléments régionaux canadiens | (aucun connu) | (aucun connu) | **à confirmer** auprès du BGRPC |

---

## 11. Intégrations externes

| Source / destination | Détail | Fréquence | Format | Erreurs / mode dégradé |
|---|---|---|---|---|
| **Canada Vigilance (envoi)** par M6 | Transport AS2 vers Canada Vigilance après inscription comme partenaire commercial (BGRPC : tpmo_bgpc@hc-sc.gc.ca). Tests de connexion et de messages exigés avant la production (**à confirmer** : procédure, environnements, identifiants). M1 ne parle qu'à l'API de M6. | à chaque cas déclarable | XML E2B(R2) ou E2B(R3) (`HC_CV_FORMAT`) | M6 indisponible ou plus de 48 h sans ACK : CIOMS I par le canal de repli indiqué par Canada Vigilance (télécopieur, courriel ou formulaire en ligne pour l'industrie, **à confirmer**), consigné comme `Submission.channel = email\|fax\|portal` avec preuve d'envoi (REQ-M1-022) |
| **Formulaire en ligne pour l'industrie** (Santé Canada) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medeffet-canada/declaration-effets-indesirables/formulaire-declaration-obligatoire-effets-indesirables-industrie.html | mode dégradé | web | saisie manuelle ; capture PDF jointe au cas |
| **Extrait de la base Canada Vigilance** | https://www.canada.ca/content/dam/hc-sc/migration/hc-sc/dhp-mps/alt_formats/zip/medeff/databasdon/extract_extrait.zip (fichiers ASCII compressés, mise à jour mensuelle) | mensuelle (tâche BullMQ) | ZIP + description de structure | import facultatif (REQ-M1-012) ; échec → nouvelle tentative J+1, alerte ; jamais de soumission automatique |
| **Courriel PV** | boîte partagée Microsoft 365 de Biomed (adresse à configurer), lue par Microsoft Graph | toutes les 5 min | MIME → intake + pièces jointes | file d'attente à rejouer ; alerte si la lecture échoue plus de 30 min ; la date de réception du courriel = `receivedAt` |
| **Téléphone** | saisie manuelle de l'appel (date et heure de l'appel = `receivedAt`) ; enregistrement facultatif en pièce jointe | à chaque appel | — | formulaire papier de prise d'appel (M7) saisi a posteriori avec la date réelle |
| **Partenaires et concédants** (Rusan Pharma, futurs concédants) | entrant : E2B (R2/R3), CIOMS ou liste linéaire par SFTP, portail ou courriel sécurisé ; sortant : idem selon l'entente | selon l'entente | XML / PDF / CSV | analyse en échec : intake `received` avec fichier brut, traitement manuel ; accusé au partenaire |
| **M3 Littérature** | événement + référence et article | à chaque article retenu | interne | — |
| **M4 Qualité / RSD** | événements dans les deux sens | temps réel | interne | si M4 est indisponible : courriel interne sans PII au `qp_rsd` + tâche |
| **MedDRA (MSSO)** | téléchargement manuel des fichiers ASCII (EN, FR) par un abonné ; chargement et contrôle des sommes | 2 fois par an | ZIP ASCII | ancienne version maintenue active jusqu'à l'activation signée |
| **ICH E2B(R3) package** | XSD (Appendix I(C)), listes de codes (I(F)), instances de référence (I(D)) et exemples (I(E)) depuis https://admin.ich.org/page/e2br3-individual-case-safety-report-icsr-specification-and-related-files | à chaque nouvelle version | ZIP | script `packages/e2b/scripts/fetch-ich-package.ts` ; sommes figées dans le dépôt |
| **EDQM Standard Terms** (forme posologique et voie) | liste de référence EDQM (accès et licence **à confirmer**) | trimestrielle | CSV/API | repli sur le texte libre (G.k.4.r.9.1/.10.1) |
| **BDPP / Product** (via M0/M5) | DIN, ingrédients, statut | à la demande | interne | — |

---

## 12. Piste d'audit et validation

**Ce qui est audité** (`audit.record`, chaîné par hachage) :
- création, modification et transition de chaque intake, cas et version, avec l'avant et l'après en JSON. La PII y est **chiffrée** ou remplacée par un marqueur `«pii:changed»` ;
- calcul et recalcul du jour 0, avec les dates d'entrée ;
- décisions de gravité, de caractère prévu, de causalité, de déclarabilité et de doublon, avec les motifs ;
- chaque démasquage de PII (qui, quand, motif) ;
- génération, validation, téléchargement, soumission, ACK et rapprochement des messages ;
- exports CIOMS et listes linéaires ;
- changements d'indicateurs de configuration, de jeux de règles, de RSI, de versions MedDRA et de conditions d'entente ;
- dérogations d'échéance.

**Contrôles de validation propres à M1** (alimentent M7, IQ/OQ/PQ) :
1. Le **moteur d'échéances** est testé par tableaux sur les jours limites : changement d'heure (mars et novembre), fin d'année, années bissextiles, `day0At` à 23 h 30 à Toronto (01 h 30 UTC le lendemain), suivi le jour même, amendement sans nouveau jour 0. Couverture ≥ 80 % (CLAUDE.md §3).
2. **XSD** : les instances de référence ICH (Appendix I(D)) passent ; des instances corrompues échouent avec un chemin d'erreur.
3. **Règles métier** : un test positif et un test négatif par règle (C.2.r.5 unique, H.1 obligatoire, E.i.3.2 à NI pour une réaction non grave, format de C.1.1, conditionnels « requis si »).
4. **Aller-retour** : `parse(serialize(x)) ≡ x` pour tous les cas synthétiques (R3 et R2).
5. **Règles de déclarabilité** : matrice de décision exhaustive (gravité × caractère prévu × pays × source × produit sous licence) avec résultat attendu. Le jeu de règles est versionné et chaque version est approuvée (REQ-M1-033).
6. **MedDRA** : contrôle des sommes des fichiers, comptes de termes par niveau, rapport d'impact du changement de version (LLT devenus non courants).
7. **PII** : test automatique qui balaie les journaux, les événements et les messages d'erreur à la recherche de valeurs PII synthétiques marquées (canaris). Aucune occurrence n'est tolérée.
8. **Immuabilité** : une tentative d'UPDATE sur une version verrouillée est refusée par la base.
9. **Rapprochement des ACK** : un ACK orphelin est signalé ; un message sans ACK déclenche l'escalade.
10. Le **mode dégradé** (CIOMS par courriel ou télécopieur) est exercé une fois par trimestre (M7).

---

## 13. Tests d'acceptation

Fichiers : `apps/api/tests/acceptance/m1/*.feature`. Données **synthétiques** uniquement.

```gherkin
# language: fr
Fonctionnalité: Jour 0 et échéance des cas graves canadiens

  @REQ-M1-002 @REQ-M1-005
  Scénario: Cas grave canadien reçu par le concédant avant Biomed
    Étant donné un produit "Bio-Oxycodone" sous licence du partenaire "Concédant-Synth"
    Et le partenaire a pris connaissance d'un cas complet le "2027-03-02T15:00:00-05:00"
    Et Biomed reçoit le cas du partenaire le "2027-03-04T10:00:00-05:00"
    Quand le spécialiste valide l'intake avec les 4 critères minimaux
    Alors le jour 0 est le "2027-03-02"
    Et une échéance "M1_HC_SERIOUS_DOMESTIC_ADR_15D" est due le "2027-03-17T23:59:59-04:00"
    Et l'indicateur de ponctualité du partenaire indique 2 jours

  @REQ-M1-006
  Scénario: Intake sans patient identifiable
    Étant donné un courriel qui décrit "des patients" sans aucun descripteur
    Quand le spécialiste vérifie la validité
    Alors l'intake passe à "incomplete"
    Et aucune échéance de 15 jours n'est créée
    Et une tâche de suivi est créée

  @REQ-M1-006
  Scénario: Descripteur présent seulement dans le récit
    Étant donné un intake dont l'âge du patient figure uniquement dans le texte libre
    Quand le spécialiste tente de marquer le critère "patient" comme rempli
    Alors le système exige un champ structuré (âge, sexe, initiales ou numéro)

Fonctionnalité: Triage et déclarabilité

  @REQ-M1-003 @REQ-M1-004
  Scénario: Cas étranger grave mais prévu
    Étant donné un cas survenu aux "US" avec une réaction grave dont le PT figure dans la monographie canadienne en vigueur
    Quand le médecin évaluateur confirme le triage
    Alors aucune échéance Santé Canada n'est créée
    Et la décision "non déclarable" est enregistrée avec sa justification

  @REQ-M1-003 @REQ-M1-011
  Scénario: Cas étranger d'une autorité étrangère, marque non identifiable
    Étant donné un cas grave et imprévu provenant d'une base étrangère, avec l'ingrédient "méthylphénidate" et une marque inconnue
    Quand le médecin évaluateur ne peut pas exclure le produit Biomed
    Alors le cas est déclarable selon "M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D"
    Et le récit mentionne que la marque n'a pas pu être identifiée

  @REQ-M1-007
  Scénario: Interdiction de déclasser la gravité du déclarant
    Étant donné une réaction que le déclarant a qualifiée de grave (hospitalisation)
    Quand le médecin évaluateur tente de décocher le critère de gravité
    Alors le système refuse
    Et invite à documenter l'opinion de Biomed dans H.4

  @REQ-M1-008
  Scénario: Cas sollicité d'un programme de soutien aux patients sans causalité
    Étant donné un cas grave venant d'un programme de soutien aux patients
    Quand l'approbation est demandée sans évaluation de causalité
    Alors la transition vers "approval" est refusée

  @REQ-M1-025
  Scénario: Manque d'efficacité inhabituel au Canada
    Étant donné un cas canadien non grave avec l'indicateur "lack_of_efficacy" jugé inhabituel
    Quand le triage est confirmé
    Alors une échéance "M1_HC_DOMESTIC_UNUSUAL_LOE_15D" est créée

Fonctionnalité: Suivis, amendements et annulations

  @REQ-M1-014
  Scénario: Suivi important qui relance l'horloge
    Étant donné un cas déjà soumis et accusé "AA/CA"
    Quand un suivi indiquant le décès du patient est reçu le "2027-05-10"
    Alors une version "followup" est créée avec le jour 0 "2027-05-10"
    Et une échéance "M1_HC_SIGNIFICANT_FOLLOWUP_15D" est créée

  @REQ-M1-015
  Scénario: Correction sans information nouvelle
    Étant donné un cas soumis contenant une faute de frappe dans le lot
    Quand le spécialiste crée une version "amendment"
    Alors la version n'a pas de jour 0
    Et le message porte C.1.11.1 = 2 lorsque le format est R3

  @REQ-M1-016 @REQ-M1-040
  Scénario: Annulation d'un doublon confirmé
    Étant donné deux cas soumis pour le même patient synthétique, dont la fusion est confirmée par deux personnes
    Quand le responsable PV signe l'annulation du doublon
    Alors un message d'annulation est généré avec C.1.11.1 = 1 et un motif
    Et les renseignements du doublon sont rattachés au cas principal

Fonctionnalité: Génération, validation et transmission E2B

  @REQ-M1-037 @REQ-M1-038
  Scénario: Message R3 valide pour un cas grave canadien
    Étant donné la version verrouillée d'un cas synthétique "cas-grave-ca"
    Quand le message R3 est généré
    Alors le XML est valide selon la XSD ISO/HL7 27953-2:2011
    Et C.2.r.5 apparaît exactement une fois
    Et H.1 n'est pas vide
    Et C.1.1 correspond au motif "^CA-BIOMED-[0-9]{10}$"

  @REQ-M1-037
  Scénario: Blocage d'un message invalide
    Étant donné une version dont le récit H.1 est vide
    Quand la génération est demandée
    Alors le message passe à "validation_failed"
    Et la soumission est impossible

  @REQ-M1-019
  Scénario: Repli E2B(R2) selon l'indicateur de configuration
    Étant donné l'indicateur "HC_CV_FORMAT" à "R2"
    Quand un message destiné à "HC_CV" est généré
    Alors le message suit la DTD ICH ICSR 2.1
    Et les critères de gravité sont regroupés au niveau du cas

  @REQ-M1-039
  Scénario: Rejet par ACK
    Étant donné un message envoyé
    Quand un ACK "AE" avec "CR" est reçu
    Alors l'échéance reste "open"
    Et une tâche critique est assignée au responsable PV
    Et le cas passe à "submission_rejected"

  @REQ-M1-039 @REQ-M1-002
  Scénario: Acceptation par ACK
    Étant donné un message envoyé le "2027-03-10" pour une échéance du "2027-03-17"
    Quand un ACK "AA" avec "CA" est rapproché
    Alors l'échéance est "met" avec la date "2027-03-10"

Fonctionnalité: Substances désignées et qualité

  @REQ-M1-041 @REQ-M1-024
  Scénario: Mention de détournement dans un cas d'opioïde
    Étant donné un cas "Bio-Hydromorphone inj." où le déclarant mentionne un vol de fioles à l'hôpital
    Quand le spécialiste ajoute l'indicateur "diversion"
    Alors l'événement "icsr.case.special_situation_flagged" est publié sans PII, avec le lot
    Et "m4NotifiedAt" est renseigné
    Et le qp_rsd reçoit une notification

  @REQ-M1-023
  Scénario: Surdose sans effet indésirable
    Étant donné un appel signalant une surdose accidentelle de "Bio-Méthadone" sans aucun effet
    Quand le spécialiste qualifie l'intake
    Alors l'intake passe à "non_case_information"
    Et il est compté dans les métriques de situations spéciales du sommaire annuel

Fonctionnalité: Partenaires et conformité

  @REQ-M1-017
  Scénario: Échange sortant en retard vers le concédant
    Étant donné une entente fixant 2 jours civils pour les cas graves sortants
    Et un cas grave sur un produit sous licence avec un jour 0 le "2027-04-01"
    Quand aucun échange n'est enregistré le "2027-04-03T23:59:59-04:00"
    Alors l'échéance "M1_PARTNER_OUTBOUND_SERIOUS" passe à "missed"
    Et le tableau de bord affiche le retard dans la colonne "partenaire sortant"

  @REQ-M1-035
  Scénario: Taux de respect des 15 jours
    Étant donné 20 cas déclarables en mars 2027, dont 19 accusés AA/CA avant l'échéance
    Quand le tableau de bord de conformité est consulté pour mars 2027
    Alors le taux affiché est de 95,0 %
    Et le cas en retard est listé avec sa cause et sa MCMP

  @REQ-M1-020
  Scénario: Changement de version MedDRA
    Étant donné la version "29.1" active et la version "30.0" chargée
    Quand le responsable PV active "30.0" avec une signature électronique
    Alors les nouveaux codages utilisent "30.0"
    Et les versions verrouillées conservent "29.1"
    Et un rapport liste les LLT devenus non courants dans les cas ouverts

  @REQ-M1-031 @REQ-M1-032
  Scénario: Immuabilité d'une version verrouillée
    Étant donné une version approuvée et verrouillée
    Quand une modification directe de la réaction est tentée
    Alors la base refuse la modification
    Et la tentative est journalisée
```

---

## 14. Lots de travail pour agents Claude Code

Légende **Par.** : **A** = parallélisable dès le démarrage ; **B** = parallélisable après les lots fondation (01 à 04) ; **C** = séquentiel (dépendance forte). Branche : `feat/m1-<NN>`.

| ID | Titre | Description courte | Dépend de | Fichiers possédés | Estim. (j-agent) | Par. | Critères de fin |
|---|---|---|---|---|---|---|---|
| M1-01 | Contrats M1 | Demande de contrat : DTO Zod, événements §8, règles d'échéance §6 (`packages/contracts/deadlines/m1-icsr.ts`) | M0 contrats v1 | `docs/contract-requests/*-m1-*.md` ; puis `packages/contracts/m1/**` (après accord de M0) | 1 | A | contrats publiés par M0 ; types générés |
| M1-02 | Prisma : intake, cas, version | Modèles `IcsrIntake`, `IcsrCase`, `IcsrCaseVersion`, séquence ; index ; déclencheur d'immuabilité | M1-01 | `packages/db/schema/m1-icsr.prisma` (section cœur), `packages/db/migrations/m1_01_*` | 1,5 | C | migration verte ; test d'immuabilité |
| M1-03 | Prisma : entités cliniques + PII | Déclarant, patient, produits, posologies, réactions, examens, causalité, récit, littérature, étude, pièces jointes, indicateurs ; chiffrement et HMAC | M1-02 | `m1-icsr.prisma` (section clinique), `apps/api/src/m1-icsr/crypto/**`, migration `m1_02_*` | 1,5 | C | test canari PII ; chiffrement aller-retour |
| M1-04 | Prisma : messages, ACK, partenaires, RSI, MedDRA | Tables §5 restantes | M1-02 | `m1-icsr.prisma` (section échanges), migration `m1_03_*` | 1 | B (avec M1-03) | migration verte |
| M1-05 | e2b : modèle canonique + listes de codes | Types Zod E2B(R3) N/C/D/E/F/G/H/ACK ; chargeur Appendix I(F) ; script de récupération du package ICH | — | `packages/e2b/src/model/**`, `src/codelists/**`, `scripts/fetch-ich-package.ts` | 1,5 | **A** | tests unitaires ; sommes du package figées |
| M1-06 | e2b : sérialiseur R3 (N, C, D) | Enveloppe de lot et de message, sections C et D, formats HL7 TS, nullFlavor | M1-05 | `packages/e2b/src/r3/serializer/{batch,c,d}.ts` | 2 | A (après 05) | instances golden ; XSD OK |
| M1-07 | e2b : sérialiseur R3 (E, F, G, H) | Réactions, examens, produits, matrice de causalité, récit | M1-05 | `packages/e2b/src/r3/serializer/{e,f,g,h}.ts` | 2 | A (en parallèle de 06) | idem |
| M1-08 | e2b : validateur | XSD (`xmllint-wasm`), règles ICH (requis-si, cardinalités), rapport `{ruleId, path, severity}` | M1-05 | `packages/e2b/src/validation/{xsd,ich-rules}/**`, `schemas/**` | 2 | A (après 05) | instances de référence I(D) acceptées ; 30 cas négatifs rejetés |
| M1-09 | e2b : profil Santé Canada + sérialiseur R2 | Profil régional configurable (`hc-cv-r2`, `hc-cv-r3`) ; conversion canonique → R2 (BFC Appendix I(B)) | M1-06, M1-07 | `packages/e2b/src/regions/hc/**`, `src/r2/serializer/**` | 2,5 | B | fixtures R2 valides selon la DTD 2.1 ; tableau §10.1 couvert |
| M1-10 | e2b : analyseurs R3/R2 | Import des fichiers partenaires vers le modèle canonique ; tolérance des nullFlavor | M1-05 | `packages/e2b/src/{r3,r2}/parser/**` | 2 | A (après 05) | aller-retour sur toutes les fixtures |
| M1-11 | e2b : ACK + fixtures synthétiques | Analyseur et générateur d'ACK (AA/AE/AR, CA/CR) ; jeu de 12 cas synthétiques (liste ci-dessous) | M1-05 | `packages/e2b/src/ack/**`, `packages/e2b/fixtures/**`, `packages/e2b/tests/**` | 1,5 | A | fixtures documentées ; aucun vrai patient |
| M1-12 | e2b : modèle CIOMS I | Correspondance canonique → champs CIOMS 1-25 (rendu par M0 documents) | M1-05 | `packages/e2b/src/cioms/**` | 1 | A | test de champs ; gabarit FR/EN fourni |
| M1-13 | MedDRA : chargement et recherche | Analyse des fichiers ASCII MSSO (EN, FR), import versionné, recherche plein texte, API `/meddra/*` | M1-04 | `apps/api/src/m1-icsr/meddra/**`, `apps/worker/src/m1/meddra-load.ts` | 2,5 | B | chargement d'un jeu de test (fichiers fictifs au format MSSO) ; recherche < 300 ms |
| M1-14 | MedDRA : changement de version | Activation signée ; rapport d'impact | M1-13 | `apps/api/src/m1-icsr/meddra/upversion/**` | 1 | B | scénario Gherkin REQ-M1-020 vert |
| M1-15 | Réception : formulaire, courriel, téléphone | API `/intakes`, lecteur Microsoft Graph, écran du formulaire interne et boîte de réception | M1-02 | `apps/api/src/m1-icsr/intake/**`, `apps/worker/src/m1/mailbox.ts`, `apps/web/app/[locale]/pv/intake/**` | 2,5 | B | les 3 canaux créent un intake ; audit |
| M1-16 | Réception : connecteurs M4/partenaires/Canada Vigilance | Consommateurs d'événements (M4, `regwatch.cv_extract.loaded` de M5 : M1 ne télécharge pas l'extrait), import E2B/CIOMS partenaire | M1-10, M1-15 | `apps/api/src/m1-icsr/intake/connectors/**`, `apps/worker/src/m1/cv-extract.ts` (import depuis l'objet déposé par M5) | 2 | B | intakes créés depuis chaque source ; reprise sur erreur |
| M1-17 | Validité, jour 0, numérotation | Contrôle des 4 critères, calcul du jour 0 (y compris partenaire), séquences de numéros | M1-02, M1-01 | `apps/api/src/m1-icsr/validity/**`, `numbering/**` | 1,5 | B | tests de jour 0 (fuseaux, changement d'heure) ≥ 80 % |
| M1-18 | Doublons | Index HMAC, blocage, score, écran de comparaison, décision à deux personnes, fusion | M1-03 | `apps/api/src/m1-icsr/duplicates/**`, `apps/web/app/[locale]/pv/duplicates/**` | 2,5 | B | précision et rappel mesurés sur 200 paires synthétiques |
| M1-19 | Service des cas versionné | CRUD des sections, copie à l'écriture, transitions §3.3, verrouillage, signatures | M1-03, M1-17 | `apps/api/src/m1-icsr/cases/**` | 2,5 | C | machine à états testée de façon exhaustive |
| M1-20 | Interface du poste de travail | Onglets §9.4, comparaison de versions, masquage PII, i18n | M1-19 | `apps/web/app/[locale]/pv/cases/**`, `apps/web/messages/{fr,en}/m1.json` | 3 | B | Playwright : saisie d'un cas complet |
| M1-21 | Triage et déclarabilité | Moteur de règles versionné (gravité, caractère prévu, pays, sollicité/spontané, manque d'efficacité, entente) ; programmation des échéances | M1-19, M1-22, M1-01 | `apps/api/src/m1-icsr/triage/**`, `rules/**` | 2,5 | C | matrice de décision exhaustive verte |
| M1-22 | RSI / monographies | Gestion des RSI versionnées et des termes, proposition de caractère prévu | M1-04 | `apps/api/src/m1-icsr/rsi/**`, `apps/web/app/[locale]/pv/rsi/**` | 1,5 | B | proposition correcte selon la date d'effet |
| M1-23 | Causalité | Matrice produit × réaction, OMS-UMC et Naranjo, règle des cas sollicités | M1-19 | `apps/api/src/m1-icsr/causality/**`, composant UI `causality-matrix` | 1,5 | B | Gherkin REQ-M1-008 vert |
| M1-24 | Récit | Gabarit TipTap, brouillon depuis les champs structurés, détecteur de PII dans H.1 | M1-19 | `apps/api/src/m1-icsr/narrative/**`, gabarits `docs/templates/m1/narrative.*` | 1,5 | B | aucune PII détectée sur les fixtures |
| M1-25 | Suivis | Demandes, lettres FR/EN, relances, arrêt justifié, versions `followup` et `amendment` | M1-19 | `apps/api/src/m1-icsr/followup/**`, gabarits de lettres | 2 | B | Gherkin REQ-M1-014/015 verts |
| M1-26 | Échéances M1 | Branchement sur `packages/deadlines` ; règles §6 ; jalons internes ; dérogations | M1-21 | `apps/api/src/m1-icsr/deadlines/**` | 1,5 | C | tests calendaires ≥ 80 % |
| M1-27 | Génération, envoi, ACK, rapprochement | Orchestration : génération → validation → signature `submitted` → M6 → ACK → `met` | M1-09, M1-08, M1-11, M1-26 | `apps/api/src/m1-icsr/submission/**` | 2,5 | C | bout en bout avec un M6 simulé (AA, AE, AR) |
| M1-28 | Annulation et correction | Versions `nullification` et `amendment`, messages associés, fusion avec le cas principal | M1-27, M1-18 | `apps/api/src/m1-icsr/nullification/**` | 1,5 | C | Gherkin REQ-M1-016/040 verts |
| M1-29 | Échanges avec les concédants | Conditions d'entente, échanges entrants et sortants, réconciliation, rapports | M1-27, M1-16 | `apps/api/src/m1-icsr/partners/**`, `apps/web/app/[locale]/pv/partners/**` | 2,5 | B | Gherkin REQ-M1-017 vert ; rapport de réconciliation signé |
| M1-30 | Exports CIOMS I et listes linéaires | Rendu via M0 documents (PDF/A, DOCX, CSV), export audité | M1-12, M1-19 | `apps/api/src/m1-icsr/exports/**`, `docs/templates/m1/cioms-*.docx` | 1,5 | B | PDF/A valide (veraPDF) ; FR/EN |
| M1-31 | Tableau de bord de conformité | Indicateurs §9.10, vues SQL matérialisées, filtres | M1-26, M1-27 | `apps/api/src/m1-icsr/dashboards/**`, `apps/web/app/[locale]/pv/dashboard/**`, migration `m1_04_views` | 2 | B | Gherkin REQ-M1-035 vert |
| M1-32 | API agrégée et métriques pour M2 | API `/aggregate/cases` (DC-M2-03, `asOf` reproductible, sans PII), `/metrics/annual-summary`, `/cases/search` (DC-M3-02) | M1-21 | `apps/api/src/m1-icsr/metrics/**`, `apps/api/src/m1-icsr/aggregate/**` | 2 | B | contrat validé par M2 et M3 ; test anti-PII ; même `asOf` = même résultat |
| M1-38 | Création depuis la littérature | `POST /cases/from-literature` (DC-M3-01) : idempotence sur `m3OutcomeId`, intake `literature` valide, jour 0 imposé, doublons, `sourceRef`, mention « marque non identifiée » | M1-17, M1-18 | `apps/api/src/m1-icsr/intake/literature/**` | 1,5 | B | rejouer l'appel ne crée pas de doublon ; Gherkin REQ-M1-010 vert |
| M1-33 | Liens avec M4 | Événements `special_situation_flagged` et `quality_issue_flagged`, accusé de M4, repli par notification | M1-19, M1-01 | `apps/api/src/m1-icsr/m4-bridge/**` | 1 | B | Gherkin REQ-M1-041 vert |
| M1-34 | RBAC, démasquage, audit | Gardes NestJS selon §4, démasquage avec motif, vérification de l'audit sur chaque écriture | M1-19 | `apps/api/src/m1-icsr/auth/**` | 1,5 | B | tests de matrice de rôles ; canari PII |
| M1-35 | Recette et traçabilité | Fichiers `.feature` §13, Playwright de bout en bout, références REQ pour M7 | M1-27 à M1-33 | `apps/api/tests/acceptance/m1/**`, `apps/web/tests/e2e/m1/**` | 2,5 | C | 100 % des REQ couverts ; CI verte |
| M1-36 | i18n et gabarits | Clés FR/EN, lettres, accusés | M1-20 | `apps/web/messages/{fr,en}/m1*.json`, `docs/templates/m1/**` (hors CIOMS) | 1 | B | aucun texte en dur (lint) |
| M1-37 | Mode dégradé | Procédure et écran de saisie a posteriori (date réelle conservée), envoi CIOMS consigné | M1-30 | `apps/api/src/m1-icsr/fallback/**`, `docs/specs/m1-mode-degrade.md` | 0,5 | B | exercice simulé réussi |

**Fixtures synthétiques** (`packages/e2b/fixtures/synthetic/`, M1-11) :
1. `01-grave-ca-initial.r3.xml` : hospitalisation, Bio-Méthylphénidate ER ;
2. `02-grave-ca-suivi-deces.r3.xml` : suivi du cas 01 ;
3. `03-amendement-lot.r3.xml` ;
4. `04-annulation-doublon.r3.xml` ;
5. `05-etranger-grave-imprevu.r3.xml` : US, marque inconnue ;
6. `06-litterature.r3.xml` : référence Vancouver fictive ;
7. `07-parent-enfant.r3.xml` : 2 cas liés (C.1.10.r) ;
8. `08-abus-surdose-opioide.r3.xml` : Bio-Oxycodone, G.k.10.r = 2 et 9 ;
9. `09-manque-efficacite.r3.xml` ;
10. `10-psp-sollicite.r3.xml` : C.5 et causalité ;
11. `11-partenaire.r2.xml` : import R2 ;
12. `ack-AA-CA.xml`, `ack-AE-CR.xml`, `ack-AR.xml`.

Chaque fixture a un `*.canonical.json` attendu et un `README.md` qui indique les REQ couverts. Tous les noms, dates et numéros sont fictifs (préfixe `SYNTH`).

**Vagues de parallélisation proposées** :
- **Vague 1** (jusqu'à 7 agents) : M1-01, M1-05, puis M1-06, M1-07, M1-08, M1-10, M1-11 et M1-12 dès que M1-05 est livré (environ 1,5 j).
- **Vague 2** : M1-02 → M1-03 et M1-04 ; puis M1-13, M1-15, M1-17, M1-22.
- **Vague 3** : M1-18, M1-19, M1-09, M1-16, M1-14.
- **Vague 4** : M1-20, M1-21, M1-23, M1-24, M1-25, M1-34.
- **Vague 5** : M1-26 → M1-27 → M1-28 ; en parallèle M1-29 à M1-33, M1-36, M1-38.
- **Vague 6** : M1-35, M1-37.

Effort total ≈ 67,5 jours-agent (38 lots ; somme exacte après intégration du 2026-11-28 : M1-32 porté à 2 j, M1-38 ajouté).

---

## 15. Questions ouvertes

| ID | Question | À qui | Comportement prudent en attendant |
|---|---|---|---|
| Q-01 | Format accepté par Canada Vigilance au 28 novembre 2026 (R2 seulement, ou R3 accepté ou exigé ?), calendrier de transition, spécifications régionales canadiennes (éléments, règles métier, listes de codes), identifiants N.1.3/N.1.4, protocole AS2, procédure de tests, délai d'ACK et format de l'ACK (R2 `ichicsrack` ou R3). | BGRPC (tpmo_bgpc@hc-sc.gc.ca) | `HC_CV_FORMAT = R2` ; R3 produit et validé en interne |
| Q-02 | Le BGRPC accepte-t-il les pièces jointes (C.1.6.1.r.2) et les articles de littérature joints ? | BGRPC | non joints ; fournis sur demande |
| Q-03 | Le critère « autre condition médicalement importante » (E.i.3.2f) est-il « grave » au sens de C.01.001 pour la déclaration en 15 jours ? | Santé Canada (Canada Vigilance) | traité comme grave |
| Q-04 | Depuis l'Avis 4.3 de 2026, faut-il soumettre un cas connu **uniquement** par la base Canada Vigilance ou par un hôpital déjà déclarant ? Faut-il citer le numéro AER ? | Canada Vigilance | création du cas, décision manuelle, AER cité dans C.1.9.1 |
| Q-05 | Les DIN Biomed (présentation administrative fondée sur l'avis de conformité du concédant) sont-ils des « drogues nouvelles » visées par C.08.007(1)h) et C.08.008 (manque d'efficacité inhabituel) ? | Santé Canada / affaires réglementaires Biomed | règle activée pour tous les DIN |
| Q-06 | Cas étrangers du **même produit** du concédant vendu à l'étranger : ces cas concernent-ils « le produit de Biomed » au sens des critères d'exclusion de l'Avis 4.3 ? | Canada Vigilance | considérés comme concernant le produit Biomed (déclarables s'ils sont graves et imprévus) |
| Q-07 | Calcul des 15 jours : l'échéance tombant un samedi, un dimanche ou un jour férié est-elle reportée ? Quelle heure limite et quel fuseau ? | Canada Vigilance | aucun report ; 23 h 59 (America/Toronto) |
| Q-08 | Délais d'échange dans les ententes avec Rusan Pharma et les futurs concédants (graves et non graves, jours civils ou ouvrables), propriétaire de la recherche bibliographique, format, fréquence de réconciliation. | Biomed (pv_head) / partenaires | 2 jours civils pour les cas graves, 30 j pour les non graves, réconciliation mensuelle |
| Q-09 | Identité du déclarant et date de naissance du patient dans les messages à Santé Canada : exigées, acceptées masquées ? (Loi 25, minimisation) | BGRPC / responsable de la protection des renseignements personnels de Biomed | masquées (MSK) ; âge transmis |
| Q-10 | Langue du récit H.1 acceptée par Canada Vigilance (FR, EN, les deux ?). | Canada Vigilance | H.1 en anglais + H.5.r en français |
| Q-11 | Version MedDRA exigée par Canada Vigilance et délai de bascule après une version MSSO (« exclusivement la version courante ») ; tarif de l'abonnement de Biomed ; disponibilité du français de la version 29.1. | Canada Vigilance / MSSO | activation dans les 60 j ; abonnement à confirmer avant la 1re vente |
| Q-12 | Accès et licence EDQM Standard Terms (formes et voies) pour G.k.4.r.9/10 en R3. | EDQM / BGRPC | texte libre |
| Q-13 | Contenu de la nouvelle **GUI-0063** (classification des observations de BPV, consultation 2025) : impact sur les indicateurs de conformité. | Santé Canada (gvp-bpv@hc-sc.gc.ca) | cible interne de 95 % |
| Q-14 | Valeurs de la liste de codes CL8 révisée (C.1.3 et C.5.4, package v1.11) pour les programmes de soutien aux patients et les études de marché. | Appendix I(F) ICH / BGRPC | C.1.3 = 2 et C.5.4 = « autres études » |
| Q-15 | ~~Noms définitifs des événements M3 et M4 consommés (§8).~~ **Résolu** : registre `04_registres_transverses.md` §3 | — | — |
| Q-16 | Faut-il déclarer à Santé Canada les situations spéciales **sans EI** (abus, mésusage, détournement) touchant des substances désignées, en dehors des déclarations RSD de M4 ? Aucune exigence n'a été trouvée. | Santé Canada (Canada Vigilance, Bureau des substances contrôlées) | non soumises ; conservées, comptées pour M2 et transmises à M4 |

---

## 16. Sources

Toutes les pages ont été consultées le **2026-11-28**.

1. *Règlement sur les aliments et drogues*, art. C.01.016 à C.01.020.1 (page 48) — https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/page-48.html
2. RAD, art. C.01.017 — https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.017.html
3. RAD, art. C.01.001 (définitions) — https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.001.html
4. RAD, art. C.01.018 — https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.018.html
5. RAD, art. C.08.007 et C.08.008 — https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.08.007.html ; https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.08.008.html
6. Santé Canada, « Déclaration des effets indésirables des produits de santé commercialisés — Document d'orientation à l'intention de l'industrie » (2018) — https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/rapports-publications/medeffet-canada/declaration-effets-indesirables-produits-sante-commercialises-orientation-industrie/document-dorientation.html ; version anglaise : https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html
7. Santé Canada, « Précision à la section 4.3 de la ligne directrice… : Avis » (19 février 2026) — https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/annonces/precision-section-4-3-ligne-directrice-intitulee-declaration-effets-indesirables-produits-sante-commercialises-avis.html
8. Santé Canada, GUI-0102, Aperçu (version du 22 mai 2026) — https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102.html
9. GUI-0102, Système de pharmacovigilance — https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/systeme-pharmacovigilance.html
10. GUI-0102, Règlement — https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html
11. Consultation sur la mise à jour des lignes directrices BPV (GUI-0102, GUI-0063), du 15 septembre au 30 octobre 2025 — https://www.canada.ca/fr/sante-canada/programmes/consultation-mise-jour-lignes-directrices-inspections-bonnes-pratiques-pharmacovigilance-bpv.html
12. Santé Canada, « Déclarez une réaction indésirable à un médicament : industrie » — https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medeffet-canada/declaration-effets-indesirables/drogue/industrie.html
13. Santé Canada, Formulaire de déclaration obligatoire pour l'industrie — https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medeffet-canada/declaration-effets-indesirables/formulaire-declaration-obligatoire-effets-indesirables-industrie.html
14. Santé Canada, lignes directrices de l'ICH (statut E2B(R3) « en cours de mise en œuvre » ; E2D(R1) mise en œuvre le 2026-01-12) — https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/international-conference-harmonisation/safety.html
15. Santé Canada, « Au sujet du Dictionnaire médical des affaires réglementaires » — https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medeffet-canada/base-donnees-effets-indesirables/au-sujet-dictionnaire-medical-affaires-reglementaires-base-donnees-ligne-effets-indesirables-canada-vigilance.html
16. Santé Canada, Extrait de la base de données en ligne de Canada Vigilance — https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medeffet-canada/base-donnees-effets-indesirables/extrait-donnees-base-donnees-canada-vigilance.html
17. Santé Canada, Déclaration obligatoire des hôpitaux, Module 2 — https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medeffet-canada/declaration-effets-indesirables/declaration-obligatoire-hopitaux/education/module-2.html
18. *Règlement sur les substances désignées* (DORS/2025-242), art. 67 à 70 — https://laws-lois.justice.gc.ca/fra/reglements/DORS-2025-242/page-7.html
19. ICH, E2B(R3) ICSR Specification and Related Files (package v1.11, janvier 2026) — https://admin.ich.org/page/e2br3-individual-case-safety-report-icsr-specification-and-related-files
20. ICH, E2B(R3) Implementation Guide v5.03 (18 juillet 2025) — https://database.ich.org/sites/default/files/ICH_E2B(R3)_EWG_IWG_ICSR_Implementation_Guide_(QA%20integration)_Step3_2025_0718_Assembly_Approved_0.pdf
21. ICH, E2B(R3) Guideline Summary / Training Module II (juin 2025) — https://database.ich.org/sites/default/files/ICH_E2B(R3)_EWG_IWG_Guideline%20Summary_FINAL_2025_0626.pdf
22. ICH E2D(R1), version de l'étape 5 (EMA/CHMP/ICH/59123/2024) — https://www.ema.europa.eu/en/documents/scientific-guideline/ich-e2dr1-guideline-post-approval-safety-data-definitions-standards-management-reporting-individual-case-safety-reports-step-5_en.pdf ; page EMA : https://www.ema.europa.eu/en/scientific-guidelines/ich-e2d-post-approval-safety-data-management
23. MedDRA MSSO, « Accessing MedDRA » (fiche, 8 juillet 2026) — https://files.meddra.org/www/Website%20Files/Fact%20Sheets/meddra_factsheet1_accessing_meddra-8%20July%202026-A4.pdf
24. MedDRA MSSO, « English MedDRA Version 29.1 is now available for download » (titre consulté dans les résultats de recherche ; contenu de la page non lisible par l'outil) — https://www.meddra.org/news-and-events/news/english-meddra-version-291-now-available-download

Sources secondaires (non officielles, citées seulement pour justifier des points « à confirmer ») :
- Veeva Vault Safety Help, « Standard Agency ICSR Submissions » (mise à jour du 10 novembre 2026 : Santé Canada en E2B(R2) par AS2) — https://safety.veevavault.help/en/lr/01245/
- Bernaus C.G., Bournissen M.L., *Frontiers in Drug Safety and Regulation*, 2026 (Canada : R2 opérationnel, R3 non exigé) — https://www.frontiersin.org/journals/drug-safety-and-regulation/articles/10.3389/fdsfr.2026.1821686/full
