# Questions ouvertes à faire confirmer avant la mise en production

> Version 0.1 — 28 novembre 2026. Consolidation, sans doublon, des sections « Questions ouvertes » (§15) et des points « à confirmer » des 8 specs de modules, regroupés par destinataire. **Tant qu'une question n'a pas de réponse écrite**, le code applique la « valeur prudente » au moyen d'un indicateur de configuration (`CLAUDE.md` §7). Une réponse reçue est versée dans BioVigil (M5 `M5AuthorityQuestion` ou document M0), puis le flag est modifié par demande de changement (M0 `ConfigChangeRequest`, approbation du responsable du domaine et de l'AQ) et la question est marquée « répondue » ici.
>
> Colonne « Sources » : renvoi aux questions d'origine (ex. `M1 Q-03` = question Q-03 du §15 de M1). Colonne « Lot » : lot qui porte le flag ou le comportement.

## 1. Santé Canada — DPSC (MHPD) et Canada Vigilance (dont TPMO / BGRPC)

| ID | Question | Sources | Valeur prudente appliquée | Module / lot |
|---|---|---|---|---|
| QO-01 | Format accepté par Canada Vigilance (R2 seulement, R3 accepté ou exigé), calendrier de transition, spécifications régionales, identifiants N.1.3/N.1.4, canal (AS2 direct vers CVP ou CESG), algorithmes, procédure de tests, délai et format de l'ACK | M1 Q-01 ; M6 Q5 ; REQ-M1-019, REQ-M6-023 | `HC_CV_FORMAT = R2` ; R3 produit et validé en interne ; canal `cvp_as2` derrière flag ; ACK attendu en 2 jours ouvrables comptés civils (`M1_HC_ACK_EXPECTED_2BD`) ; 24 h pour `M6_E2B_ACK_OVERDUE` | M1-09, M1-27, M6-16 |
| QO-02 | Pièces jointes (C.1.6.1.r.2) et articles de littérature joints acceptés ? | M1 Q-02 | Non joints ; fournis sur demande (`FLAG_LIT_ATTACH = false`) | M1-27 |
| QO-03 | Le critère E2B « autre condition médicalement importante » est-il « grave » au sens de C.01.001 ? | M1 Q-03 | Traité comme grave | M1-21 |
| QO-04 | Cas connus uniquement par la base Canada Vigilance ou par un hôpital déjà déclarant (loi de Vanessa) : faut-il les soumettre ? Citer le numéro AER ? | M1 Q-04 ; REQ-M1-013 | Cas créé, décision manuelle, AER cité (C.1.9.1) ; `CV_DB_CASES_AUTO_SUBMIT = false` | M1-16, M1-21 |
| QO-05 | Cas étrangers et articles visant le **produit du concédant** vendu à l'étranger (même formulation, marque étrangère) : concernent-ils le DIN Bio- ? | M1 Q-06 ; M3 Q2 | Considérés comme concernant le produit Biomed (déclarables s'ils sont graves et imprévus) | M1-21, M3-09 |
| QO-06 | Report au jour ouvrable suivant (Loi d'interprétation art. 26) pour les délais PV (15 jours) et autres délais ; heure limite et fuseau | M0 Q-10 ; M1 Q-07 | Aucun report (`holidayPolicy = none`) ; échéance 23 h 59 59 HE ; preuve = réception officielle (INT-03) | M0-06, M0-45, M1-26 |
| QO-07 | Identité du déclarant et date de naissance du patient dans les messages : exigées ou acceptées masquées ? | M1 Q-09 | Masquées (`nullFlavor MSK`) ; âge transmis | M1-09 (minimisation Loi 25, voir §8) |
| QO-08 | Langue du récit H.1 acceptée (FR, EN, les deux) | M1 Q-10 | H.1 en anglais + H.5.r en français | M1-24 |
| QO-09 | Version MedDRA exigée et délai de bascule après une version MSSO | M1 Q-11 ; REQ-M1-020 | Activation dans les 60 j (`M1_MEDDRA_UPVERSION`) | M1-14 |
| QO-10 | Valeurs CL8 (C.1.3, C.5.4) pour les programmes de soutien aux patients et études de marché ; EDQM Standard Terms (G.k.4.r.9/10) | M1 Q-12, Q-14 | C.1.3 = 2 et C.5.4 = « autres études » ; texte libre pour EDQM | M1-09 |
| QO-11 | Situations spéciales **sans EI** (abus, mésusage, détournement) touchant des substances désignées : à déclarer à Canada Vigilance ? | M1 Q-16 | Non soumises ; conservées, comptées pour M2 et transmises à M4 (INT-05) | M1-33, M4-14 |
| QO-12 | Adressage des dépôts PV par le CESG : direction (`HC_MHPD`) et type d'activité REP pour RSA, RSSP, avis de changement important, mesures étrangères, **PGR** (DPSC ou BPPI ?) | M2 Q10 ; DC-M2-01 (`HC_OSIP` refusé) | `authority = HC_MHPD` ; type d'activité saisi par la RA à partir du XML REP | M2-10, M6-06 |
| QO-13 | Un seul RSA pour plusieurs DIN d'une même substance ? PBRER mondial du concédant + addenda canadien acceptable comme RSA de Biomed ? | M2 Q1, Q2 | Un RSA par substance (tous DIN) ; addenda canadien préparé par Biomed | M2-03, M2-07 |
| QO-14 | Convention de la DLP (veille de l'anniversaire de l'IBD ?) ; première période plus courte acceptable ? | M2 Q3 | DLP = veille de l'anniversaire ; première période ≤ 12 mois, sans écart | M2-03 |
| QO-15 | « Sans tarder » (changement important) : attente chiffrée ? | M2 Q4 ; REQ-M2-004 | 72 h (`m2.sigChange.targetHours`) | M2-17 |
| QO-16 | C.01.050 (72 h) et jour 0 des cas : l'heure 0 court-elle dès la connaissance par le concédant ou un tiers mandaté (ex. Rusan) ? | M2 Q5 ; REQ-M1-005 ; M3 §3.2 | Connaissance par le tiers lorsque l'entente lui confie la veille ou la réception | M2-16, M1-17, M3-09 |
| QO-17 | Autorités vétérinaires de la liste des 22 autorités : à surveiller pour un titulaire de produits humains seulement ? | M2 Q6 | Surveillées (désactivation seulement avec justification signée) | M2-15 |
| QO-18 | CSO-tRMP : Bio-Hydromorphone inj. exemptée (administration sous supervision) ? Buprénorphine/naloxone et tapentadol « à priorité élevée » ? Adhésion au plan du concédant ou à un plan conjoint ? Opioïdes visés pour un DIN licencié ? | M2 Q7 ; M5 D-6 | Aucune exemption présumée ; règles `M2_HC_CSO_*` actives dès la lettre | M2-19 |
| QO-19 | Contenu de la ligne directrice PGR consolidée (automne 2026), texte de C.01.701 et de C.01.053 | M2 Q8 ; REQ-M2-029, 031 | Ligne directrice PGR de 2025 + CSO-tRMP 2018 appliquées | M2-18, M2-19 |
| QO-20 | Formulaires officiels (changement important, mesures étrangères, note au réviseur RSA, gabarit CRPS) : à obtenir ; champs remplissables ; génération par la plateforme permise ? | M2 Q9 ; P-14 | Gabarits Biomed versionnés ; formulaire officiel rempli à la main si non remplissable | M2-07, M2-16, M2-17, M2-20 |
| QO-21 | Jour 0 d'un cas de littérature : disponibilité de la notice ou lecture par l'évaluateur ? Texte intégral : délai d'obtention acceptable ? | M3 Q1 | Date de première récupération de la notice (`m3.day0.policy = retrieval`) ; texte intégral demandé en 1 j | M3-09 |
| QO-22 | Fréquence au moins bimensuelle de la veille : par source (dont Embase en import manuel) ou pour l'ensemble ? | M3 Q3 | Par source ; 7 j par défaut, 14 j au plus sans justification | M3-05 |
| QO-23 | Les DIN Bio- (présentation administrative) sont-ils des « drogues nouvelles » visées par C.08.007(1)h) et C.08.008 (manque d'efficacité inhabituel) ? | M1 Q-05 ; REQ-M1-025 | Règle `M1_HC_DOMESTIC_UNUSUAL_LOE_15D` active pour tous les DIN | M1-21 |
| QO-24 | Nouvelle GUI-0063 (classification des observations BPV) : impact sur les indicateurs ; édition de GUI-0102 qui fait foi (22 mai 2026 ou métadonnées 2011) ; délai attendu pour répondre à un avis de fin d'inspection ; attentes sur la validation d'un système de PV développé à l'interne | M1 Q-13 ; M0 Q-13 ; M7 Q5 | Version consultée le 2026-11-28 ; cible interne 95 % ; réponse d'inspection en 15 j | M1-31, M7-21, M7-23 |

## 2. Santé Canada — CESG, REP et eReview (BPPI)

| ID | Question | Sources | Valeur prudente appliquée | Module / lot |
|---|---|---|---|---|
| QO-25 | L'USP et l'API d'ESG NextGen acheminent-ils vers le centre « HC » ? En-têtes AS2 (centre, type) ou identifiant de routage pour HC ? Environnement d'essai propre à Santé Canada ? | M6 Q1 ; REQ-M6-003 | `cesg_usp` et `cesg_api` désactivés ; AS2 seulement après essai | M6-04, M6-13 |
| QO-26 | Format exigé (eCTD ou non-eCTD) pour une présentation administrative fondée sur une LoA lorsque le dossier du concédant est en eCTD ; description de transaction REP | M6 Q2 ; REQ-M6-019 | Non-eCTD par défaut ; contrôle eCTD sous flag | M6-08, M6-10 |
| QO-27 | Règles de validation eCTD (avis du 2025-01-10) et lignes directrices sur demande (eCTD, non-eCTD, REP) | M6 Q3 ; REQ-M6-018, 020 ; P-02 | Règles eCTD « à confirmer » sous flag ; non-eCTD v5.3 appliquées | M6-08, M6-10 |
| QO-28 | Format du numéro de compagnie ; adresse d'envoi du modèle CO ; format eCTD du numéro de dossier (`e` + 6 chiffres ?) | M6 Q4 | Contrôle `^(e\d{6}\|[pdmvcq]\d{6}\|f\d{7})$` | M6-03 |
| QO-29 | Profil PDF/A attendu (1b, 2b ; polices, signets, aucune sécurité) | M0 Q-07 | PDF/A-2b, polices incorporées, sans chiffrement | M0-27, M6-09 |
| QO-30 | Politique de la DGPSA sur les signatures électroniques (acceptation au cas par cas) | REQ-M6-021 | Signature électronique BioVigil + page de signatures ; manuscrite numérisée si refus | M6-11 |
| QO-31 | Jours fériés retenus pour le jour réputé de réception (fédéraux, Ontario) | M6 §6, Q11 | Calendriers `CA_FED` + `ON` ; jour réputé le plus tardif retenu (INT-03) | M0-45, M6-22 |

## 3. Santé Canada — Bureau des substances contrôlées (BSC)

| ID | Question | Sources | Valeur prudente appliquée | Module / lot |
|---|---|---|---|---|
| QO-32 | Adresses à jour sous le RSD : licences (cds-sdc@hc-sc.gc.ca ou hc.cds-sdc.sc@canada.ca), permis (permitspermis@…), rapport mensuel, destructions, déclarations d'importation et d'exportation ; formulaires adaptés au RSD | M4 Q13 ; M6 Q6 ; M5 D-12 ; REQ-M4-044, REQ-M6-030 | Envoi aux deux adresses connues ; accusé exigé | M4-14, M4-15, M4-16, M6-17 |
| QO-33 | Signature électronique acceptée pour la déclaration de destruction, la commande écrite et les formulaires ? | M4 Q12 ; M6 Q6 | Signature manuscrite numérisée en plus (`m4.rsd.wetInkDestruction = true`) | M4-16, M4-10 |
| QO-34 | Jour 0 des art. 68 (perte, vol) : découverte par le mandataire (3PL) ou prise de connaissance par Biomed ? | M4 Q11 | Découverte par le mandataire (`m4.rsd.day0FromAgentDiscovery = true`) | M4-14 |
| QO-35 | Modèle de rapport mensuel de la SSN (XLSX ? unités ou mg ? pertes inexpliquées) ; délai d'un rapport révisé | M4 Q9, Q10 | XLSX + PDF, unités et mg ; révision en 5 j | M4-15 |
| QO-36 | Retours sous le RSD : la commande écrite (art. 92(3) ou 56) suffit-elle pour un rappel (GUI-0039 renvoie à l'ancienne partie G) ? Retours des hôpitaux (art. 158) et des praticiens (art. 128) | M4 Q7, Q8 | Commande écrite obligatoire pour tout retour ; blocage si la base légale n'est pas choisie | M4-10 |
| QO-37 | Personne officielle du portail SSCP : le RQ peut-il l'être ? Profil CléGC de l'entreprise ; repli si le portail est indisponible | M4 Q14 ; M6 Q6 | RQ + RQS inscrits ; repli PDF par courriel | M4-14, M6-18 |
| QO-38 | Installation des stocks (Biomed ou 3PL) : le 3PL est-il mandataire (art. 4) ou distributeur autorisé distinct ? Qui produit le rapport mensuel ? Distributeur sans possession physique ? | M4 Q19 ; M5 D-10 | Un rapport par licence RSD de Biomed | M4-15, M5-05 |
| QO-39 | Licence RSD : les 9 substances dès le dépôt ? DIN d'un produit contrôlé avant la licence (nom sur l'étiquette, art. 54) ? Aucun permis si le concédant fabrique au Canada ? Délai de l'avis de l'art. 26 ; norme de service (270 j civils ou 30 j ouvrables selon les métadonnées) | M5 D-3, D-9, D-11 ; M5 Q7, Q10 ; REQ-M5-010, 014 | Toutes les substances listées (avertissement contournable) ; avis art. 26 à 30 j ; 270 j civils | M5-04, M5-05 |
| QO-40 | Classement de la lisdexamfétamine | M5 D-8 | Annexe la plus restrictive retenue | M5-29c |

## 4. Santé Canada — ROEB (Unité Est de la conformité, LEPP) et Direction des médicaments pharmaceutiques (DIN, présentations)

| ID | Question | Sources | Valeur prudente appliquée | Module / lot |
|---|---|---|---|---|
| QO-41 | Canal exact d'envoi du FRM-0356 (courriel régional ou national) ; contact hors heures ; champs remplissables du PDF | M6 Q7 ; M4 Q6 ; REQ-M6-031 | qoc-coq@hc-sc.gc.ca + appel consigné pour un type I ; annexe de données + saisie manuelle | M4-07, M4-11, M6-17 |
| QO-42 | Jours ouvrables de GUI-0039 (avis aux clients, rapports préliminaires) : calendrier applicable | M4 Q5 | Comptés en jours civils (`m4.deadlines.businessDays = false`) | M4-02 |
| QO-43 | LEPP 101061-B : dépôt et portée de la modification (catégorie 5, sections 4.0 et 5.0) ; examen parallèle à la licence RSD ; nouvelle modification pour chaque produit contrôlé ajouté ; frais d'une modification et des bâtiments étrangers ; avis de 60 jours pour le stérile | M5 D-1, D-2, D-4, D-7 ; M5 Q11 ; REQ-M5-018 | Modification par produit ; avis stérile à 60 j (`M5_STERILE_ACTIVITY_NOTICE_60D`) | M5-05, M5-03 |
| QO-44 | Division 1 ou 8 (méthadone, testostérone, hydromorphone) ; réduction PME et crédit de 25 % pour une présentation administrative ; première facture du droit de vendre ; découpage de la norme « Administratif » (45 j ou 45 + 45) ; date limite de l'avis annuel de drogue | M5 D-5, D-13 ; M5 Q8, Q10 ; REQ-M5-003, 005, 008 | Norme 45 j au total ; avis annuel au 15 août ; aucune réduction présumée | M5-03, M5-04 |
| QO-45 | Pénuries (Unité des pénuries, GUI-0120) : jour 0 d'une pénurie prévue (signal interne ou confirmation) ; statut final de GUI-0120 (jours civils, représentant désigné) ; adresse du ministre pour les avis C.01.014.7 et C.01.014.71 ; codes de raison du site ; API de dépôt ; repli officiel si le site est indisponible | M4 Q1 à Q4, Q20 ; M6 Q8 ; M5 S10 | Jour 0 = signal (`m4.shortage.day0FromSignal = true`) ; jours civils ; envoi à drug.shortages-penurie.de.medicament@hc-sc.gc.ca + affichage HPS ; saisie manuelle avec preuve | M4-12, M4-13, M6-18 |

## 5. RAMQ, INESSS et APP (Québec)

| ID | Question | Sources | Valeur prudente appliquée | Module / lot |
|---|---|---|---|---|
| QO-46 | Canal et obligation (ou pratique attendue) d'avis par le **fabricant** d'une rupture, d'un rappel ou d'une cessation ; effet d'une cessation sur l'engagement (prix garanti) ; coordonnées des fabricants | M4 Q15 ; REQ-M4-035 | Avis écrit à la RAMQ pour tout événement touchant un DIN inscrit | M4-13, M6-17 |
| QO-47 | Fichiers structurés de la Liste et des mises à jour ; procédure et délai de reconnaissance du fabricant ; lecture automatisée du site permise ; mode de transmission des statistiques de ventes | M5 Q5 ; M6 Q9 ; REQ-M5-019 | Mode manuel par défaut ; courriel pour les formulaires 4081 | M5-23, M6-17 |
| QO-48 | APP : accès au « Generic Categories Report » ; pourcentages d'entrée sous l'entente prolongée ; frais | M5 Q6 ; REQ-M5-020 | Paliers de la page APP ; « 55 % après 3 mois » non appliqué sans confirmation | M5-25 |
| QO-49 | INESSS : repli si le portail est indisponible | M6 Q9 | Courriel generique@inesss.qc.ca + preuve | M6-18 |

## 6. Fournisseurs

| ID | Question | Destinataire | Valeur prudente appliquée | Module / lot |
|---|---|---|---|---|
| QO-50 | Services offerts en **Azure Canada Est** (PostgreSQL 16 géré, Redis, conteneurs, stockage immuable, HSM) ; région jumelée des sauvegardes ; stockage objet « compatible S3 » avec verrou d'objet sur Azure | Microsoft / hébergeur | Région principale Canada Est ; adaptateur `ObjectStore` abstrait ; aucune réplication hors Québec sans EFVP | M0-18, M0-52, M7-11 (P-07, P-10) |
| QO-51 | Entra ID : claim qui prouve la MFA à la réauthentification (`amr`, `acrs`), comportement de `prompt=login` avec Windows Hello ou SSO, identifiant stable (`oid` ou `sub`) | Microsoft / TI Biomed | Contexte d'authentification MFA + `auth_time` ≤ 120 s exigés, sinon signature refusée | M0-12, M0-25 |
| QO-52 | Courriel : Graph ou SMTP ? Résidence des données d'Exchange Online ; boîte partagée M365 | Microsoft / TI | Notifications internes seulement (`notifications.email_enabled = false`) ; canal courriel M6 désactivé hors bac à sable | M0-47, M6-17 |
| QO-53 | Licence TipTap (« Comments », « Track changes », « Collaboration ») | Tiptap / achats | Hocuspocus auto-hébergé + extensions maison ; TipTap Cloud exclu | M0-31, M0-32 |
| QO-54 | MedDRA : tarif de l'abonnement de Biomed ; disponibilité du français de la version 29.1 | MSSO | Abonnement requis avant la première vente ; fichiers fictifs en dev | M1-13 |
| QO-55 | Embase : conditions de la licence (export, utilisateurs, fouille de textes, API) ; fournisseur de veille externe éventuel (entente, droit d'audit) | Elsevier ; fournisseur | Import manuel ; API désactivée (`m3.embase.api.enabled = false`) | M3-06 |
| QO-56 | NCBI : enregistrement `tool`/`email` (adresse générique), clé API ; sémantique exacte de `edat` | NCBI | Chevauchement de 7 jours si `edat` n'est pas confirmé | M3-04 |
| QO-57 | Sources de veille lisibles par machine : 22 autorités étrangères (RSS, API) ; API des pénuries (URL, schéma, conditions) ; extrait Canada Vigilance (fréquence) ; extraits AC, BDPP, GSUR, brevets, RDI (fréquence, licence LGO, version française) | Santé Canada, autorités étrangères | Revue manuelle avec preuve si la source n'est pas confirmée ; connecteur désactivé | M2-15, M5-10 à M5-22 |
| QO-58 | Moteur AS2 (OpenAS2 ou autre) ; URL publique du récepteur ; fournisseur de télécopie hébergé au Canada ; horodatage qualifié RFC 3161 (utile ? fournisseur canadien ?) | Fournisseurs / TI | Composant libre auto-hébergé (DC-M6-03) ; télécopie manuelle consignée ; ancrage WORM horaire sans RFC 3161 | M6-13, M6-19, M0-19 |

## 7. Biomed — décisions internes (direction, AQ, PV, RQ, AR, TI)

| ID | Question | Sources | Valeur prudente appliquée | Module / lot |
|---|---|---|---|---|
| QO-59 | Désignations : responsable de la protection des RP (PDG par défaut) et délégation écrite ; PSQ (`qhp`) et suppléants couvrant les 72 h (fins de semaine, astreinte) ; RQ/RQS ; approbateur du rapport mensuel au PDG | M7 Q1 ; M2 Q14 ; M5 Q12 | `qa` assume `privacy_officer` avec délégation ; PSQ = `medical_reviewer` ou `pv_head` (`m2.qhpRoles`) ; rapport mensuel approuvé par `qp_rsd` | M0-42, M7-18 (P-16) |
| QO-60 | Délais internes à inscrire dans des SOP : signaux (validation 30 j, évaluation 30/60/90 j), triage des mesures étrangères (4 h), suivi (30 j), réunions d'innocuité (30 j), tri littérature (L1 3 j, texte intégral 1 j, L2 3 j, transmission 2 j, contrôle qualité 10 %), plaintes (triage 1 j ouvrable, enquête 30 j), CAPA, déviations, Loi 25 (72 h), blocage de la formation | M2 Q13 ; M3 Q7 ; M4 §6 ; M7 Q4 | Valeurs indiquées dans les specs (04 §2, « interne ») | M2, M3, M4, M7 (P-17) |
| QO-61 | Fréquences et valeurs de contrôle : revue des accès (90 j), revue de la piste d'audit (30/90 j), évaluation périodique (365/730 j), lisibilité des archives (365 j), test de continuité (annuel), revue des SOP (24 mois), rappel simulé (annuel) ; délai d'inactivité 15 min, verrouillage 5 échecs/15 min, démasquage 15 min, fichiers ≤ 200 Mo ; RPO ≤ 15 min, RTO ≤ 8 h ouvrables | M0 Q-05, Q-11, Q-18 ; M4 Q18 | Valeurs indiquées (la plus courte en cas de doublon, INT-16) | M0-12, M0-50, M7-20 |
| QO-62 | L'AQ retient-elle les exigences internes de signification, de manifestation et de réauthentification (REQ-M0-031, 032) ; l'application de l'Annexe 11 et de PI 041 à tout le système ; l'interprétation de GAMP 5 (guide complet non consulté) ; scellement PAdES | M0 Q-04, Q-08, Q-22 ; M7 Q8 | Appliquées (plus prudent) ; PAdES désactivé | M0-25, M7-32 |
| QO-63 | Délais des ententes avec Rusan Pharma et les concédants : échanges de cas (graves, non graves ; jours civils ou ouvrables), propriétaire de la recherche bibliographique, réconciliation ; avis de plainte, de rappel et de rupture d'approvisionnement ; obligations envers grossistes et CAG | M1 Q-08 ; M4 Q16, Q17 | Cas graves 2 j civils, non graves 30 j, réconciliation mensuelle ; plainte critique 24 h, sinon 5 j ouvrables ; avis aux clients dans le délai HPS | M1-29, M4-05, M4-13 |
| QO-64 | Seuils de perte explicable (données à l'appui) ; politique de conservation au-delà des minimums légaux ; classes de conservation non PV (BPF, RSD 2 ans selon art. 87 à vérifier, registre Loi 25 ≥ 5 ans, ententes, formation) | M4 Q21 ; M0 Q-12 ; M7 Q10 ; REQ-M0-052 | Seuil 0 (toute perte inexpliquée) ; aucune purge automatique ; document non classé = conservation indéterminée | M4-14, M0-29 |
| QO-65 | Sources des ventes (ERP, 3PL), DDD par substance, exposition mondiale du concédant | M2 Q12 | Exposition « non disponible » justifiée ; méthode constante | M2-05, M4-03 |
| QO-66 | Revues locales et congrès à suivre (non indexés) ; fréquence par défaut 7 ou 14 j ; abonnement Embase | M3 Q4, Q5 | Liste provisoire du §11 de M3 ; 7 j | M3-12 |
| QO-67 | Plan de référence D (valeurs et prévisions initiales), adresse de l'installation RSD (5605, av. De Gaspé ou 3PL), variante R2 de la VAN et taux d'actualisation, résumé par modèle de langue (`M5_LLM_SUMMARY`) | M5 Q9, Q13 à Q15 | Gel par la RA après validation du pilote ; variante R2 désactivée ; résumé automatique désactivé | M5-28, M5-29a, M5-30 |
| QO-68 | Liste des jours fériés retenue (QC, fédéraux, Ontario) et seuils internes des alertes M6 (heures) | M6 Q11 | Calendriers CA_FED, QC, ON ; seuils du §6 de M6 | M0-45, M6-22 |
| QO-69 | Fonctions Prisma (`uuid(7)`, multifichier, `postgresqlExtensions`) selon la version retenue ; validation du schéma `core.prisma` | M0 Q-20 | Génération applicative UUID v7 ; `prisma validate` au lot M0-04 | M0-04 |
| QO-70 | Accès d'un inspecteur de Santé Canada aux PII (démasquage sur place ou export) | M0 Q-14 | Démasquage seulement sur demande écrite approuvée par `pv_head`, audité (M0) | M0-22, M7-22 |

## 8. Juridique et Loi 25 (responsable de la protection des RP, conseiller juridique)

| ID | Question | Sources | Valeur prudente appliquée | Module / lot |
|---|---|---|---|---|
| QO-71 | Hébergement, réplication ou traitement hors Québec (ex. Azure Canada Central, Toronto ; région jumelée des sauvegardes ; support du fournisseur) : EFVP et entente conformes à l'art. 17 | M0 Q-01, Q-02 ; M7 Q2 ; REQ-M0-058, REQ-M7-040 | **Traité comme visé** : région principale Canada Est ; EFVP + entente avant production (`01` §8, P-07) | M0-52, M7-24, M7-33 |
| QO-72 | Échanges PV avec **Rusan Pharma (Inde)** : la SDEA couvre-t-elle l'art. 17 ? Avenant nécessaire ? | M0 Q-17 ; M7 Q3 | Paquets avec PII vers Rusan bloqués sans `DataTransferAuthorization` (P-08) | M0-28, M1-29 |
| QO-73 | Transit des transactions CESG par la **passerelle de la FDA** (États-Unis) et services Microsoft : EFVP ; les ICSR doivent-elles éviter le CESG ? | M7 §11 | EFVP + contrôle anti-PII avant envoi ; ICSR par CVP seulement (P-09) | M6-13, M6-15, M6-16 |
| QO-74 | Délai légal de réponse aux demandes d'accès et de rectification et articulation avec l'intégrité des dossiers PV (rectification par ajout, sans écrasement) | M0 Q-19 ; REQ-M0-062 | Correction auditée ; délai de 30 jours (prudent, à confirmer) | M0-53 |
| QO-75 | CAI : mode de dépôt actuel de l'avis d'incident ; point de départ exact des 5 ans de conservation du registre (règlement, art. 8) | M7 Q6, Q7 | Courriel ou poste avec preuve (M6, autorité `CAI`) ; 5 ans depuis la prise de connaissance | M7-25 |
| QO-76 | Droit d'auteur des articles (copie interne à des fins de PV, conservation 25 ans, transmission à Santé Canada, indexation du texte intégral) | M3 Q6 ; REQ-M3-023 | Voie d'obtention obligatoire ; filigrane ; texte intégral non indexé ; partage avec SC journalisé | M3-11 |
| QO-77 | Valeur probante : scellement PAdES par certificat d'organisation (LCCJTI art. 40) ; horodatage qualifié | M0 Q-08, Q-21 | Désactivés ; lien probant = enregistrement `Signature` + hachage + ancrage WORM | M0-27, M0-19 |
| QO-78 | La confidentialité par défaut (art. 9.1, produits offerts au public) s'applique-t-elle à un système interne ? | REQ-M0-063 | Appliquée par prudence | M0-47, M0-53 |

## 9. Module M8 — Statistiques (ajout du 2026-11-28 ; spec v0.2 en vigueur le 2026-11-29, valeurs prudentes appliquées, validation de Biomed attendue)

| ID | Question | Sources | Valeur prudente appliquée | Module / lot |
|---|---|---|---|---|
| QO-79 | Seuil de petits nombres et périmètre d'application | M8 QO-M8-01 ; REQ-M8-002 | **Appliquée** : 5 ; exports externes, instantanés externes et `executive_reader` (flags `m8.small_cell.*`) ; masquage primaire et complémentaire | M8-06 |
| QO-80 | Registre des études post-commercialisation et de bioéquivalence d'un façonnier : absent de M0 à M7 | M8 QO-M8-02 | **Appliquée** : section E2 (c) « non disponible » ; aucune donnée inventée (flag `m8.post_market_studies.enabled = false`) | M8-13 |
| QO-81 | Rapport mensuel à la direction : un rapport consolidé ou deux (M5 + M8) ? | M8 QO-M8-03 | **Appliquée** : deux rapports ; le rapport M8 renvoie à `M5_MONTHLY_REPORT` sans le dupliquer (flag `m8.exec_report.consolidate_m5 = false`) | M8-10 |
| QO-82 | Taux par patients-années : DDD et source des ventes | M8 QO-M8-04 ; QO-65 | **Appliquée** : KPI-M8-007 « non disponible » sans jeu M2-05 validé couvrant l'intervalle | M8-03 |
| QO-83 | Comités destinataires des instantanés signés et fréquence | M8 QO-M8-05 | **Appliquée** : instantanés sur demande ; aucun calendrier imposé | M8-09 |

## 10. Questions soulevées pendant la vague 0 (2026-11-28)

| ID | Question | Sources | Valeur prudente appliquée | Module / lot |
|---|---|---|---|---|
| QO-84 | « 4 h ouvrables » (`M6_CESG_HC_ACK_OVERDUE`, accusé de `M1_RSD_ALERT_TO_M4`) : faut-il une forme « heures ouvrables » ? INT-05 dit que M4 n'envoie pas d'accusé, alors que le registre en attend un | 04 §2 ; INT-05 | Heures d'horloge (délai plus court) | M0-06, M1, M4, M6 |
| QO-85 (**tranchée 2026-11-28** : action, pas de calcul ; M0-59b) | `M1_HC_DOWNGRADE_STOP` est-elle une règle datée ou seulement la clôture (`waived`) d'une échéance ? | 04 §2 | Conservée comme règle active | M1-26 |
| QO-86 (**tranchée 2026-11-28** : `anchor.atLocalTime` ; M0-59b) | Forme `anchor` : « fin de mois » (`M4_RSD_MONTH_END_COUNT`) mal couverte par `day_of_next_month` / `fixed_annual` | 04 §2 ; M0 §6.1 | À trancher par demande de contrat M4/M5 avant M0-06 final | M0-06, M4-02 |
| QO-87 | Motifs en texte libre dans `core.user.deactivated` et `core.signature.invalidated` : risque de PII | M0 §8.1 | Limités à 500 caractères ; remplacement par un code de motif proposé | M0-05 |
| QO-88 | Symbole RSD de la testostérone (annexe 2 partie 3) dans le référentiel | M0-04 seed ; M5 | « C » provisoire, à valider par `qp_rsd` | M0-04, M5 |
| QO-89 | Invalidation d'une signature d'instantané d'entité (M1, M2) : permise ? | M0 §5.2 | Refusée | M0-25 |

## 11. Rédaction assistée par IA du RSA (IA-01, 2026-12-04)

Spec `ia/IA-01_redaction_assistee_RSA.md` §11 (D1 décidée : option A, Bedrock, données publiques seulement, aucun appel réel ; 2026-12-04 : production retenue en options B/C, modèle ouvert auto-hébergé en Azure Canada Est, QO-IA-11). Indicateur `m2.ai.asr_drafting.enabled = false` (propriétaire `qa`) ; paramètres `m2.ai.*` de `@biovigil/contracts/ai` (lot L1).

| ID | Question | Sources | Valeur prudente appliquée | Module / lot |
|---|---|---|---|---|
| QO-IA-01 | Confirmer sur les pages officielles AWS : régions Bedrock d'Ergo (Canada ?), identifiant du modèle et profils d'inférence, licence exacte, sortie structurée, format de requête, prix | IA-01 §4.1 | Flag désactivé ; `m2.ai.provider = disabled` ; modèle, région et profil vides ; `FakeProvider` en CI ; adaptateur Bedrock « non configuré » | IA L1, L2 |
| QO-IA-02 | Option A (Bedrock, public seulement) acceptable pour la conformité et la Loi 25 ? EFVP requise même sans PII ? | IA-01 §4.2 ; `01` §8 ; INT-01 | Aucun appel réel ; organisation du fournisseur vide (`m2.ai.provider_organization_id`) = refus de `OutboundGuard` | IA L0, L2 ; M7 |
| QO-IA-03 | Les résumés de cas publiés (âge, sexe d'un patient dans un article) sont-ils traités comme PII ? | IA-01 §3 ; REQ-M3-021 | Traités comme PII : seuls titre et résumé ; un passage qui contient un âge ou des initiales de patient est refusé par `OutboundGuard` | IA L2, L3 |
| QO-IA-04 | Monographie : uniquement la RSI interne (M1), ou aussi téléchargement depuis la BDPP ? | IA-01 §1, D3 | RSI interne seulement | IA L3 |
| QO-IA-05 | Sources québécoises (INESSS, etc.) attendues dans le RSA ? | IA-01 §3 | Aucune | IA L3 |
| QO-IA-06 | Seuil de phrases rejetées par le vérificateur avant « rédaction manuelle » de la section | IA-01 §5.3 | 20 % (`m2.ai.verifier.max_rejected_sentence_ratio = 0.2`) | IA L1, L4 |
| QO-IA-07 (**tranchée 2026-12-04** par le propriétaire du produit : pas dans le rapport remis à Santé Canada) | Mention « assistance IA » : seulement dans le manifeste de signature, ou aussi dans le rapport remis à Santé Canada ? | IA-01 §7 ; REQ-IA-012 ; demande `docs/contract-requests/2026-12-04-ia-qo07.md` | Décision appliquée : la mention reste **dans BioVigil seulement** (raison de l'enregistrement de signature `@biovigil/esign` marquée `reasonRecordOnly`, piste d'audit, écrans internes) ; elle n'est jamais rendue dans le DOCX ni le PDF/A du rapport vérifié, corrigé et validé | IA L7 ; M0 |
| QO-IA-08 | Plafond de coût (jetons) par rapport et par mois | IA-01 §8 | 0 (`m2.ai.tokens.max_per_report = 0`, `m2.ai.tokens.max_per_month = 0`) : aucun appel réel | IA L1, L2 |
| QO-IA-09 | DDD (OMS) : utilisation de l'index ATC/DDD permise et source officielle ? | IA-01 §2 ; QO-82 | Valeur saisie par l'utilisateur avec sa source | IA L4 ; M2 |
| QO-IA-10 (**tranchée 2026-12-04** par le propriétaire du produit : liste acceptée telle quelle) | Liste de contrôle QA définitive par section (items, contrôles automatiques) | IA-01 §7 ; REQ-IA-009 | Décision appliquée : les cinq items du §7 (`m2.ai.review.qa_checklist`) : chiffres conformes à l'instantané (auto), chaque citation ouverte par le relecteur (auto), aucun « [À JUSTIFIER] » (auto), cohérence avec la monographie, langue et terminologie | IA L7 |
| QO-IA-11 | Modèle ouvert auto-hébergé en Azure Canada Est (options B/C retenues pour la production) : modèle et révision des poids, licence commerciale vérifiée, serveur d'inférence et version, point de terminaison interne (TLS, jeton), mode de sortie structurée, plafonds ; EFVP et entente si un tiers héberge ou administre | IA-01 §4.2 ; `docs/runbooks/ia-deploiement-modele.md` | `m2.ai.provider = disabled` ; `m2.ai.self_hosted.base_url` et `allowed_hosts` vides ; HTTPS et jeton exigés ; `max_output_tokens = 0` ; PII toujours refusées même en interne | IA L9 ; M7 |
