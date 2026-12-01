# M6 — Soumissions et échanges électroniques avec Santé Canada

> Propriétaire : agent F. Dépend de : M0 (audit, esign, documents, deadlines, events, tasks, notifications), M1 (XML E2B), M2 (ASR, IRSR, avis de changement important), M4 (rappels, pénuries, RSD), M5 (homologations, présentations administratives).
> Date de référence : 28 novembre 2026. Paquet de code : `packages/gateway` (+ `apps/api/src/m6-submissions`, `apps/worker/src/m6`, `apps/web/app/[locale]/submissions`).

---

## 1. Objectif et périmètre

M6 prépare, valide, signe, transmet et trace tout envoi réglementaire de Biomed : par le CESG (via la passerelle de la FDA, en AS2 ou en paquet à téléverser), en E2B vers Canada Vigilance, ou par un canal hors CESG (courriel, portail, télécopieur, poste) avec une preuve d'envoi. M6 tient le profil de l'entreprise (numéro de compagnie, contacts), les dossiers (numéros de dossier, séquences), la file d'envoi, les accusés de réception, le rapprochement, le journal des transmissions et le plan de repli.
**Hors périmètre :** le contenu scientifique et le calcul des échéances métier (M1, M2, M4, M5) ; la génération du XML E2B (M1, `packages/e2b`) ; la rédaction d'une séquence eCTD complète (v1 : import d'une séquence produite par un outil externe, voir §11) ; la saisie dans les modèles REP de Santé Canada (v1 : import et contrôle du XML produit par ces modèles).
**Règle cardinale :** aucune « soumission directe » vers un canal tant que les démarches externes de Biomed pour ce canal ne sont pas terminées et que le connecteur n'a pas été qualifié (OQ/PQ, M7). Jusque-là, M6 produit un « paquet à télécharger ».

---

## 2. Exigences réglementaires

Statut `confirmé` : vérifié dans la source citée le 2026-11-28. Statut `à confirmer` : source muette, ancienne, non officielle ou non lisible ; le comportement est mis sous indicateur de configuration (feature flag) avec la valeur la plus prudente.

| REQ | Exigence (en clair) | Base | Délai / fréquence | Source (URL consultée) | Statut |
|---|---|---|---|---|---|
| REQ-M6-001 | Depuis le 1er oct. 2020, le REP et le CESG sont obligatoires pour les médicaments pour usage humain (titre 1 et titre 8 du RAD), en format eCTD ou non-eCTD. Les fichiers XML du modèle de compagnie REP et les transactions de moins de 10 Go passent par le CESG. Une transaction visée qui est déposée sans le REP n'est pas acceptée. | Avis 20-1052634-535 (6 juil. 2020) | Permanent | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/regulatory-enrolment-process/notice.html | confirmé |
| REQ-M6-002 | Pour utiliser le CESG, Biomed doit s'inscrire comme partenaire commercial (*trading partner*) auprès de la passerelle de la FDA (ESG), avec un compte WebTrader ou AS2. Elle choisit ensuite le centre « HC », et l'envoi est redirigé vers Santé Canada. | Instructions CESG (mod. 2024-05-23) | Avant le 1er envoi | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/common-electronic-submissions-gateway/instructions-benefits-common-electronic-submissions-gateway.html | confirmé |
| REQ-M6-003 | La FDA a remplacé WebTrader par le *Unified Submission Portal* (USP) d'ESG NextGen. L'AS2 reste pris en charge, et une API (dépôt, état, accusés) s'ajoute. La page de Santé Canada parle encore de WebTrader. Il reste à confirmer que l'USP et l'API acheminent vers le centre « HC ». | FDA ESG NextGen (pages à jour au 2026-11-04 et 2026-11-16) | — | https://www.fda.gov/esg ; https://www.fda.gov/industry/getting-started-esg-nextgen/user-guides | à confirmer (portée HC) |
| REQ-M6-004 | La lettre de non-répudiation (*Letter of Non-Repudiation*) est exigée par la FDA (21 CFR 11.100(c)(2)). Aucune lettre d'autorisation n'est envoyée à Santé Canada, seulement à la FDA. | FAQ CESG ; FAQ FDA ESG | Avant l'activation du compte | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/common-electronic-submissions-gateway/frequently-asked-questions.html ; https://www.fda.gov/industry/create-esg-account/frequently-asked-questions-process | confirmé |
| REQ-M6-005 | Le certificat AS2 doit être X.509 v3, avec tous les champs *Issuer* et *Subject* remplis et une validité de 1 à 3 ans. Un seul certificat est associé à un compte ; on le remplace à son expiration sans créer de nouveau compte. | FAQ FDA ESG | Renouvellement avant expiration | https://www.fda.gov/industry/create-esg-account/frequently-asked-questions-process | confirmé |
| REQ-M6-006 | Exigences AS2 : envoi signé et chiffré, HTTPS sur le port 4080, URL publique du partenaire, en-têtes personnalisés (centre, type de soumission) ou identifiant de routage. Un envoi de plusieurs fichiers forme un seul répertoire converti en `.tar.gz`. Les messages sans en-têtes personnalisés échouent. | FDA ESG, chap. 5 | Chaque envoi | https://www.fda.gov/industry/about-esg/esg-chapter-5-as2-gateway-gateway-electronic-submissions | confirmé |
| REQ-M6-007 | Étapes d'essai : compte d'essai, configuration réciproque, envoi d'essai planifié avec le centre, vérification du MDN et de l'accusé, puis demande d'un compte de production. Un test de grande taille est exigé si les envois dépassent 1 Go. | FDA ESG, chap. 5 | Avant la production | idem | confirmé (déroulé propre au centre HC : à confirmer) |
| REQ-M6-008 | Un envoi au centre « HC » produit trois messages : (1) le MDN de la FDA (Message ID) ; (2) l'accusé de la FDA (Message ID + Core ID) ; (3) l'*ACK Receipt* de Santé Canada (Core ID). L'horodatage de ce dernier est l'heure officielle de réception. L'accusé peut prendre une heure ou plus. | FAQ CESG (mod. 2020-01-17) | Chaque envoi | URL FAQ CESG ci-dessus | confirmé |
| REQ-M6-009 | Une transaction reçue après 17 h (HNE), une fin de semaine ou un jour férié est réputée reçue le jour ouvrable suivant de Santé Canada. Pour un envoi de 5 à 10 Go, Santé Canada recommande d'envoyer après 16 h 30. | FAQ CESG | Chaque envoi | idem | confirmé |
| REQ-M6-010 | Chaque transaction d'un dossier part seule. On attend l'*ACK* de Santé Canada avant d'envoyer la suivante. Un envoi hors séquence crée une transaction manquante et l'erreur de validation A07 (« Sequence Numbering »). | FAQ CESG | Chaque envoi | idem | confirmé |
| REQ-M6-011 | Sans accusé reçu, on ne renvoie pas d'emblée : on écrit à hc.cesg-pcde.sc@canada.ca et on ne renvoie que sur demande de Santé Canada. Après le MDN, les questions vont à ereview@hc-sc.gc.ca. Sans MDN, elles vont à ESGHelpDesk@fda.hhs.gov. | FAQ CESG ; page CESG (mod. 2024-05-23) | Sur incident | idem ; https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/common-electronic-submissions-gateway.html | confirmé |
| REQ-M6-012 | Une transaction de plus de 10 Go part sur support physique. | Avis CESG (déc. 2016) ; FAQ CESG | Chaque envoi | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/notice-mandatory-requirements-using-common-electronic-submissions-gateway.html | confirmé |
| REQ-M6-013 | Le dossier de premier niveau est inclus (exemple eCTD : `e004567/0000`). Le chemin, nom du fichier compris, compte au plus 200 caractères. | FAQ CESG | Chaque paquet | URL FAQ CESG | confirmé |
| REQ-M6-014 | Une transaction en échec de validation est rejetée, et un rapport d'erreurs part par courriel au promoteur (PDF joint). Le promoteur peut renvoyer une version corrigée. | Règles non-eCTD v5.3 ; FAQ CESG | Sur rejet | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/annonces/avis-regles-validation-electronique-format-autre-ectd.html | confirmé |
| REQ-M6-015 | Modèles REP : un modèle de transaction réglementaire (RT, `rt-*.xml`) accompagne chaque transaction et exige un numéro de dossier. Le modèle de renseignements sur le produit (PI) vaut pour un sous-ensemble de transactions (section 2.5.2 de la ligne directrice REP). Le modèle de compagnie (CO) sert à obtenir ou à mettre à jour le numéro de compagnie et les contacts, et il se transmet par courriel. Versions au 2026-11-28 : CO 2026-10-15, RT 2025-09-10, PI 2024-02-12. | Avis REP ; page des modèles REP | Chaque transaction | https://health-products.canada.ca/rep-pir/index.html ; https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/regulatory-enrolment-process.html | confirmé |
| REQ-M6-016 | La demande de numéro de dossier se fait au plus 8 semaines avant le dépôt d'une transaction. Elle est requise pour un nouveau dossier, une conversion de non-eCTD à eCTD ou un numéro inconnu. | Page « Dépôt des soumissions par voie électronique » (mod. 2026-07-17) | ≤ 8 semaines avant le dépôt | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/filing-submissions-electronically.html | confirmé |
| REQ-M6-017 | Règles non-eCTD v5.3, en vigueur depuis le 31 mai 2025. Le numéro de dossier du dossier de premier niveau correspond à celui du XML RT ou FM (I06). Format : `[pdmvcq]` + 6 chiffres, ou `f` + 7 chiffres (I08). Il n'y a pas de dossier de séquence `nnnn` (C05), le chemin compte au plus 200 caractères et le nom de fichier au plus 64 (C05). Pas de dossier vide (A01). Un seul XML RT ou FM est permis (I10), avec `product_name` et `company_id` non vides (I09) et une `software_version` acceptée (I11). Taille : PDF de 150 à 200 Mo en avertissement, PDF de plus de 200 Mo en erreur (A03). Extensions permises, en minuscules (A08). Les règles PDF B01 à B49 s'appliquent (protection, signets, JavaScript, pièces jointes, texte non interrogeable). | Avis 24-111718-360 (10 janv. 2025) | Chaque paquet non-eCTD | URL règles non-eCTD ci-dessus | confirmé |
| REQ-M6-018 | Règles de validation eCTD (avis du 2025-01-10) : contenu détaillé non lu (page inaccessible à l'outil). Le module 1 canadien suit le schéma v2.2 (2012). | Avis eCTD | Chaque séquence eCTD | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/ectd/notice-validation-rules-regulatory-transactions-submitted-health-canada-electronic-common-technical-document-format-2016-12-1.html | à confirmer |
| REQ-M6-019 | Le format eCTD est obligatoire pour les PDN, SPDN, PADN et SPADN. Une fois un dossier en eCTD, les activités suivantes (dont les PM) restent en eCTD. Seul l'avis préalable de 2016 a été lu ; il visait le 1er janv. 2018. Le format exigé pour une présentation administrative fondée sur une LoA est à confirmer. | Avis 16-107677-18 (8 juil. 2016) | — | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/notice-mandatory-requirements-using-common-electronic-submissions-gateway-technical-document-format.html | à confirmer |
| REQ-M6-020 | Les lignes directrices de préparation eCTD (2020-03-31) et non-eCTD (2025-11-27) et la ligne directrice REP (2025-03-17) ne sont fournies que sur demande, par courriel à no-reply.ereview.non-reponse@hc-sc.gc.ca, avec un objet imposé. | Pages REP et « Dépôt électronique » | Avant le lot M6-07 | URL REQ-M6-016 | confirmé |
| REQ-M6-021 | Les signatures électroniques sont acceptées selon la politique de la DGPSA sur les signatures électroniques, au cas par cas. Cette politique est fournie sur demande. | FAQ CESG | Chaque document signé | URL FAQ CESG | confirmé (contenu de la politique : à confirmer) |
| REQ-M6-022 | ICSR : la déclaration électronique est la méthode privilégiée. Le DAMM s'inscrit comme partenaire commercial auprès du Bureau de gestion des partenaires commerciaux (TPMO, tpmo_bgpc@hc-sc.gc.ca), qui fournit les exigences techniques et les règles d'affaires. | Ligne directrice sur la déclaration des effets indésirables (mod. 2026-02-19) | Avant le 1er envoi E2B | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html | confirmé |
| REQ-M6-023 | Version E2B : la ligne directrice cite E2B(R2), et Santé Canada indique E2B(R3) « en voie de mise en œuvre », sans date. M6 transmet le message produit par M1 dans la version fixée par le TPMO. | Page ICH de Santé Canada | — | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/international-council-harmonisation/guidelines.html | à confirmer (version et canal) |
| REQ-M6-024 | Tant que Biomed n'est pas inscrite au TPMO, elle envoie le formulaire CIOMS I au Programme Canada Vigilance par télécopieur (613-957-0335) ou par la poste (repère 1908C, 200, promenade Eglantine, Ottawa K1A 0K9). Ne pas envoyer de déclaration par courriel. | Ligne directrice EI | 15 jours civils (règle M1) | URL REQ-M6-022 | confirmé |
| REQ-M6-025 | Le délai d'une déclaration accélérée est de 15 jours civils à compter du jour 0. M6 ne doit jamais retarder un envoi et doit afficher le délai restant et le risque d'une réception le jour ouvrable suivant. | RAD C.01.017 ; ligne directrice EI | 15 j | URL REQ-M6-022 | confirmé |
| REQ-M6-026 | ASR : l'ASR est transmis seulement sur demande de Santé Canada ou en vertu d'une condition. Pour un produit avec DIN, il passe par l'ESG avec le REP, en eCTD ou en non-eCTD, en français ou en anglais, avec la « note au réviseur » (DIN, motif, date d'approbation finale, date de gel des données, période). Le délai est celui de la lettre de demande. | Page « Submitting annual summary reports » (mod. 2026-09-04) | Délai de la lettre | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/submitting-annual-summary-reports.html | confirmé |
| REQ-M6-027 | Avis de changement important des risques et avantages : formulaire de Santé Canada transmis en eCTD ou en non-eCTD par l'ESG avec le REP, sans lettre d'accompagnement. | Page « Preparing ASR (FDR) » (mod. 2026-09-04) | « Sans délai » (règle M2) | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/preparing-annual-summary-reports-fdr.html | confirmé |
| REQ-M6-028 | BSC, licence de distributeur : la demande de licence, de renouvellement ou de modification part par courriel à hc.cds-sdc.sc@canada.ca, sur formulaires PDF remplissables à jour, avec la liste de vérification (annexe A). Un accusé automatique est généré. Un courriel envoyé directement à un agent est supprimé. | Politique du BSC (2020-06-15, antérieure au RSD) | Selon l'événement (M5) | https://www.canada.ca/en/health-canada/services/health-concerns/controlled-substances-precursor-chemicals/controlled-substances/applications-controlled-drugs-substances-dealers-licences.html | confirmé (mise à jour RSD : à confirmer) |
| REQ-M6-029 | BSC, pertes et vols : déclaration par le portail des services en ligne du BSC (CSPS, connexion GCKey ou Partenaire de confiance). Tout utilisateur peut rédiger, mais seul un « représentant officiel » soumet. Le portail confirme automatiquement, et un courriel automatique suit. Formulaire PDF de rechange ; courriel ocs.reporting-rapporter.bsc@hc-sc.gc.ca. | Page « Reporting loss or theft » (mod. 2026-06-19) | 24 h (police) / 72 h (ministre), règle M4 | https://www.canada.ca/en/health-canada/services/health-concerns/controlled-substances-precursor-chemicals/controlled-substances/compliance-monitoring/loss-theft.html | confirmé |
| REQ-M6-030 | BSC, rapport mensuel (15 du mois suivant) et déclarations d'importation et d'exportation : adresses tirées de CS-GD-016 dans le dossier antérieur (`revision.md`, A-31, A-32). Ce document n'a pas été rouvert pour M6. | RSD art. 85 ; CS-GD-016 | Mensuel | voir /home/claude/revision.md (A-31, A-32) | à confirmer |
| REQ-M6-031 | Rappels : le formulaire FRM-0356 est transmis dans les 24 h suivant la décision de rappel, et la stratégie dans les 72 h. Au Québec, l'interlocuteur est l'Unité de conformité des produits de santé Est (qoc-coq@hc-sc.gc.ca, 1-800-561-3350). | GUI-0039 (mod. 2026-08-10) | 24 h / 72 h (règle M4) | https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/recalls/guidance-drug-natural-health-products/guidance.html ; …/references.html | confirmé (canal exact d'envoi du formulaire : à confirmer) |
| REQ-M6-032 | Pénuries : le site désigné « Pénuries de produits de santé Canada » (healthproductshortages.ca) est en service depuis le 18 janv. 2026. Mot de passe à réinitialiser tous les 90 jours ; expéditeur do-not-reply@healthproductshortages.ca à mettre en liste blanche ; connexions API à reprogrammer. Aucun canal de repli n'est publié. | Bulletin LEPP (2026-01-22, mod. 2026-04-10) | Délais : règle M4 | https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/establishment-licences/drug-establishment-licensing-bulletin/new-website-health-product-shortages.html | confirmé |
| REQ-M6-033 | INESSS : le dépôt électronique par le portail est obligatoire pour les fabricants de médicaments multisources depuis le 30 janv. 2020. Un « gestionnaire des accès » est désigné, et l'adhésion se demande à inscription@inesss.qc.ca. | Page INESSS, fiche 6 | Selon le calendrier INESSS | https://www.inesss.qc.ca/en/themes/medicaments/manufacturer-information-centre/sign-up-for-electronic-submission-of-a-registration-application-checklist-6.html | confirmé |
| REQ-M6-034 | RAMQ : le rapport annuel des génériques (formulaire 4081, en Excel) et la déclaration 4081-1 partent par courriel à verification.ventesFab@ramq.gouv.qc.ca au plus tard le 1er mars. | Page RAMQ, formulaire 4081 | Annuel, 1er mars | https://www.ramq.gouv.qc.ca/fr/professionnels/fabricants-medicaments/formulaires/Pages/4081.aspx | confirmé |
| REQ-M6-035 | APP : depuis le 21 déc. 2023, une soumission de détermination de prix à l'APP précède toute demande à l'INESSS pour un générique, même pour le Québec seul. Formulaire du cadre de tarification par paliers : generics@pcpacorp.ca. Pour l'INESSS : generique@inesss.qc.ca ; pour la RAMQ : fabricants@ramq.gouv.qc.ca. | Infolettre RAMQ 242 | Avant l'INESSS | https://www.ramq.gouv.qc.ca/SiteCollectionDocuments/professionnels/infolettres/2023/info242-23.pdf | confirmé |
| REQ-M6-036 | Les dossiers de pharmacovigilance (dont la preuve de transmission) sont conservés 25 ans et accessibles dans les 72 h. | Ligne directrice EI | 25 ans | URL REQ-M6-022 | confirmé |
| REQ-M6-037 | Un système qui échange des données par voie électronique comporte des contrôles intégrés de saisie et de traitement exacts et sûrs. Les interfaces sont validées, avec sommes de contrôle ou chiffrement. | Annexe 11 (GUI-0050) §5 ; PIC/S PI 041-1 §9.4 | Chaque échange | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/annexe-11-lignes-directrices-systemes-informatises-gui-0050.html ; https://picscheme.org/docview/4234 | confirmé |

---

## 3. Processus métier

### 3.1 Étapes (canal CESG)
1. **Préalable (une fois)** : profil de l'entreprise complet (numéro de compagnie REP), démarches externes du canal au statut `production` (§11.1), certificat valide et connecteur qualifié par M7. Sinon le mode est forcé à `package`.
2. **Demande** : un module amont (M1, M2, M4, M5) crée une `Submission` (entité commune) par `POST /api/v1/m6/submissions` avec les versions de documents signées et l'échéance amont (`Deadline` liée).
3. **Dossier** : M6 rattache la soumission à un `M6Dossier`. S'il n'en existe pas, M6 crée une tâche « Demander un numéro de dossier » (≤ 8 semaines avant le dépôt, REQ-M6-016).
4. **XML REP** : l'utilisateur importe le XML RT (et PI au besoin) produit par le modèle de Santé Canada. M6 vérifie le schéma, la version (I11), `company_id` et `product_name` (I09) et le numéro de dossier (I06).
5. **Assemblage** : arborescence (dossier de premier niveau = numéro de dossier ; séquence `nnnn` en eCTD seulement), rendu PDF des versions signées (M0 `documents`), nommage, puis archives `.zip` (téléchargement) et `.tar.gz` (AS2), avec un manifeste SHA-256 et MD5.
6. **Validation avant envoi** : règles de Santé Canada (non-eCTD v5.3, eCTD : à confirmer), règles PDF et règles BioVigil (taille, séquence attendue, heure limite). Une erreur bloque. Un avertissement exige une justification de `regulatory_affairs`.
7. **Signature** : `esign.sign({meaning:'submitted'})` sur le manifeste du paquet, qui devient immuable (WORM). **Une seule signature `submitted` par `Submission` (INT-04)** : pour un message E2B, la signature `submitted` apposée par le `pv_head` dans M1 (`POST /api/v1/m1/messages/{id}/submit`) vaut pour la `Submission` ; M6 ne la redemande pas et scelle le paquet E2B par son seul hachage.
8. **Mise en file** : verrou par dossier ; une seule transaction en vol par dossier jusqu'à l'*ACK Receipt* de Santé Canada (REQ-M6-010).
9. **Transmission** : mode `direct` (AS2 ou, si confirmé, API NextGen) ou mode `package` (l'utilisateur téléverse dans l'USP et consigne la preuve).
10. **Accusés** : MDN, puis accusé de la FDA (Core ID), puis *ACK Receipt* de Santé Canada (heure officielle). Si un courriel de rejet de validation arrive, la transaction passe à `hc_validation_failed`, avec ouverture d'une correction et nouvelle version du paquet.
11. **Rapprochement** : chaque jour, chaque `Submission` envoyée doit avoir ses accusés. Une anomalie crée une tâche.
12. **Clôture** : `Submission.status = acknowledged` et l'événement `submission.receipt.confirmed` est publié ; le module amont marque son échéance `met` avec la preuve `hc_official_receipt_at` (INT-03).

### 3.2 Étapes (canaux hors CESG)
1. M6 génère le message ou le formulaire (gabarit §10), les destinataires viennent de `M6ChannelConfig`, et l'utilisateur approuve.
2. **Courriel** : envoi par la boîte partagée de Biomed (Microsoft Graph). Le `.eml`, son Message-ID et ses en-têtes sont conservés ; la réponse automatique est captée et rapprochée.
3. **Portail** (CSPS du BSC, site des pénuries, portail de l'INESSS) : M6 crée une tâche assistée (lien, données à copier, liste de contrôle). L'utilisateur dépose la confirmation (PDF ou capture, numéro de confirmation) dans un délai d'un jour ouvrable.
4. **Télécopieur** : envoi par le fournisseur de télécopie et conservation du rapport de transmission. Pour Canada Vigilance (REQ-M6-024), on utilise le télécopieur et jamais le courriel.
5. **Poste ou messagerie** : bordereau et numéro de suivi en preuve.

### 3.3 Machine à états de la transmission (`M6Transmission.status`)

| État | Événement | État suivant | Rôle autorisé | Contrôle |
|---|---|---|---|---|
| — | paquet signé + mise en file | `queued` | regulatory_affairs, pv_head, qp_rsd (selon l'autorité) | Paquet `signed` ; aucune autre transaction en vol pour ce dossier |
| `queued` | le travailleur prend la tâche | `sending` | système | Mode `direct` permis (barrière §11.1) ; certificat valide |
| `queued` | mode `package` | `manual_pending` | système | Paquet téléchargeable ; tâche créée |
| `sending` | HTTP 2xx AS2 | `sent_awaiting_mdn` | système | Message ID enregistré |
| `sending` | erreur réseau avant réception | `failed_transport` | système | Reprise automatique (max. 3, délai exponentiel) |
| `failed_transport` | reprise | `sending` | système | Même `idempotencyKey`, même paquet |
| `sent_awaiting_mdn` | MDN reçu | `mdn_received` | système | Signature MDN vérifiée ; condensé du message (MIC) conforme |
| `mdn_received` | accusé de la FDA (Core ID) | `gateway_ack` | système | Core ID enregistré |
| `gateway_ack` | *ACK Receipt* de Santé Canada | `hc_receipt_received` | système | `hcOfficialReceiptAt` = horodatage de l'ACK |
| `hc_receipt_received` | courriel de rapport d'échec rapproché | `hc_validation_failed` | regulatory_affairs (confirme) | Rapport PDF joint |
| `hc_receipt_received` | confirmation manuelle d'acceptation, ou délai paramétré sans rejet | `accepted` | regulatory_affairs | Justification ; aucun rejet rapproché |
| `manual_pending` | preuve de téléversement et ACK consignés | `manual_recorded` → `hc_receipt_received` | regulatory_affairs | Fichiers d'accusés importés et analysés |
| `sent_awaiting_mdn` / `gateway_ack` | délai dépassé sans accusé | (inchangé) + alerte | système | **Pas de renvoi automatique** (REQ-M6-011) ; tâche « contacter le CESG » |
| tout état non terminal | annulation motivée | `cancelled` | pv_head, regulatory_affairs | Raison obligatoire ; audit |
| (E2B) `mdn_received` | ACK E2B accepté | `accepted` | système | Code d'accusé (ex. AA) rapproché avec le n° de message ICSR |
| (E2B) `mdn_received` | ACK E2B rejeté | `rejected` | système | Événement `submission.e2b.ack_received` (`ackCode` AE/AR), consommé par M1 qui émet `icsr.message.rejected` |

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> sending: mode direct
  queued --> manual_pending: mode package
  sending --> sent_awaiting_mdn
  sending --> failed_transport
  failed_transport --> sending: reprise (≤3)
  sent_awaiting_mdn --> mdn_received
  mdn_received --> gateway_ack
  gateway_ack --> hc_receipt_received
  manual_pending --> manual_recorded
  manual_recorded --> hc_receipt_received
  hc_receipt_received --> hc_validation_failed
  hc_receipt_received --> accepted
  mdn_received --> accepted: E2B AA
  mdn_received --> rejected: E2B AR/AE
  queued --> cancelled
```

### 3.4 Machine à états du paquet (`M6SubmissionPackage.status`)
`draft` → `assembling` → `assembled` → `validating` → (`validation_failed` → `draft`) | `validated` → `signed` (immuable) → `superseded` (quand une version corrigée est signée). Seul un paquet `signed` peut être mis en file.

---

## 4. Rôles et permissions

| Action | admin_system | pv_head | pv_specialist | qp_rsd | qa | regulatory_affairs | medical_reviewer | read_only_auditor |
|---|---|---|---|---|---|---|---|---|
| Voir le profil, les dossiers et le journal | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (lecture) |
| Modifier le profil, les contacts et les dossiers | — | ✓ | — | — | — | ✓ | — | — |
| Configurer les canaux, certificats et inscriptions externes | ✓ (technique) | — | — | — | approuve | ✓ (métier) | — | — |
| Passer un canal en mode `direct` | — | — | — | — | co-approuve (M7) | ✓ | — | — |
| Assembler et valider un paquet | — | ✓ | ✓ | ✓ (BSC) | — | ✓ | — | — |
| Accepter un avertissement de validation | — | ✓ | — | ✓ (BSC) | — | ✓ | — | — |
| Signer « submitted » | — | ✓ (PV) | — | ✓ (BSC) | — | ✓ (RA) | — | — |
| Envoyer ou consigner un envoi manuel | — | ✓ | ✓ | ✓ | — | ✓ | — | — |
| Déclarer une panne de canal et activer le repli | ✓ | ✓ | — | ✓ | — | ✓ | — | — |
| Annuler une transmission | — | ✓ | — | ✓ | — | ✓ | — | — |
| Valider le rapprochement | — | ✓ | — | — | ✓ | ✓ | — | — |
| Exporter le journal des transmissions | — | ✓ | — | ✓ | ✓ | ✓ | — | ✓ |

Règle : la signature d'un envoi au BSC exige `qp_rsd` (RQ ou RQS). Le portail CSPS exige que la soumission soit faite par le « représentant officiel » (REQ-M6-029). L'utilisateur qui consigne une preuve n'a pas à être le signataire, mais l'action est auditée.

---

## 5. Modèle de données du module

Fichier : `packages/db/schema/m6.prisma`. Il référence sans les redéfinir : `Organization`, `Person`, `User`, `Product`, `ProductPresentation`, `Submission`, `DocumentVersion`, `Signature`, `Attachment`, `Deadline`, `Task`. Aucun champ `PII` patient n'est stocké par M6 : l'XML E2B est un fichier chiffré au repos, référencé par `fileRef` et jamais journalisé. Les coordonnées professionnelles des contacts sont des renseignements personnels au sens de la Loi 25 : accès restreint, exclus des journaux applicatifs.

```prisma
enum M6DossierFormat   { ectd non_ectd }
enum M6DossierKind     { human_drug master_file clinical_trial other }
enum M6Channel         { cesg_as2 cesg_usp cesg_api cvp_as2 email portal fax mail physical_media }
enum M6Mode            { direct package }
enum M6Environment     { test production }
enum M6PackageStatus   { draft assembling assembled validating validation_failed validated signed superseded }
enum M6TransmissionStatus { queued sending failed_transport sent_awaiting_mdn mdn_received gateway_ack hc_receipt_received hc_validation_failed accepted rejected manual_pending manual_recorded cancelled }
enum M6AckType         { as2_mdn fda_ack hc_ack_receipt hc_validation_report e2b_ack email_auto_reply portal_confirmation fax_report courier_receipt other }
enum M6Severity        { error warning info }
enum M6EnrollmentKind  { fda_esg_account_test fda_esg_account_prod fda_lnr hc_rep_company_id tpmo_e2b_test tpmo_e2b_prod ocs_csps_portal ocs_email_confirmed shortages_site inesss_portal ramq_contacts pcpa_contacts fax_provider shared_mailbox hpfb_esign_policy guidance_documents_received }
enum M6EnrollmentStatus { not_started in_progress test_passed production suspended expired }
enum M6ContactRole     { regulatory_primary regulatory_alternate pv_primary pv_alternate billing ocs_official_individual qp_rsd esg_administrator inesss_access_manager shortages_poster other }
enum M6ProofKind       { eml email_headers auto_reply portal_confirmation_pdf portal_screenshot fax_report courier_tracking manual_note }

model M6CompanyProfile {
  id                      String   @id @db.Uuid            // UUID v7
  organizationId          String   @unique @db.Uuid        // FK Organization (Biomed)
  hcCompanyId             String?  @unique                 // numéro de compagnie REP (format à confirmer)
  repCoDocumentVersionId  String?  @db.Uuid                // FK DocumentVersion (dernier XML CO transmis)
  repCoLastSentAt         DateTime? @db.Timestamptz
  createdAt               DateTime @default(now()) @db.Timestamptz
  updatedAt               DateTime @updatedAt @db.Timestamptz
  contacts                M6RegulatoryContact[]
}

model M6RegulatoryContact {
  id               String   @id @db.Uuid
  companyProfileId String   @db.Uuid
  personId         String?  @db.Uuid      // FK Person
  role             M6ContactRole
  authority        String?                // HC_CV, HC_OCS, INESSS… (valeurs de Submission.authority)
  fullName         String                 // renseignement personnel (professionnel)
  email            String
  phone            String?
  fax              String?
  validFrom        DateTime @db.Timestamptz
  validTo          DateTime? @db.Timestamptz
  deletedAt        DateTime? @db.Timestamptz
  deletedReason    String?
  companyProfile   M6CompanyProfile @relation(fields: [companyProfileId], references: [id])
  @@index([role, authority])
}

model M6Dossier {
  id               String   @id @db.Uuid
  dossierCode      String   @unique              // ex. e123456 (eCTD) ; p123456 (non-eCTD) ; contrôle regex I08
  format           M6DossierFormat
  kind             M6DossierKind
  productId        String?  @db.Uuid             // FK Product
  lastSequence     Int?                          // eCTD : dernière séquence reçue (ACK HC)
  nextSequence     Int?                          // eCTD : réservée
  convertedFromId  String?  @db.Uuid             // conversion non-eCTD → eCTD
  status           String   @default("active")   // active | requested | closed
  createdAt        DateTime @default(now()) @db.Timestamptz
  packages         M6SubmissionPackage[]
  @@index([productId])
}

model M6DossierIdRequest {
  id                   String   @id @db.Uuid
  productId            String?  @db.Uuid
  plannedFilingDate    DateTime @db.Date
  requestDocVersionId  String?  @db.Uuid          // formulaire de demande (DocumentVersion)
  sentSubmissionId     String?  @db.Uuid          // FK Submission (canal courriel)
  assignedDossierId    String?  @db.Uuid          // FK M6Dossier une fois reçu
  status               String   @default("draft") // draft | sent | assigned | cancelled
  createdAt            DateTime @default(now()) @db.Timestamptz
}

model M6SubmissionPackage {
  id                      String   @id @db.Uuid
  submissionId            String   @db.Uuid       // FK Submission (commune)
  packageVersion          Int                     // 1, 2… (correction après rejet)
  dossierId               String   @db.Uuid
  format                  M6DossierFormat
  sequence                String?                 // "0000"… (eCTD seulement)
  regulatoryActivityType  String?                 // tiré du XML RT
  transactionDescription  String?                 // tiré du XML RT
  repRtFileRef            String?                 // objet S3 (XML RT importé)
  repPiFileRef            String?
  repTemplateVersion      String?                 // software_version lue (I11)
  topLevelFolder          String                  // = dossierCode
  zipRef                  String?                 // archive de téléchargement
  tarGzRef                String?                 // archive AS2 (FDA Appendix B)
  archiveSha256           String?
  totalBytes              BigInt   @default(0)
  fileCount               Int      @default(0)
  status                  M6PackageStatus @default(draft)
  manifestDocumentVersionId String? @db.Uuid      // manifeste signé
  signatureId             String?  @db.Uuid       // FK Signature (meaning=submitted)
  lockedAt                DateTime? @db.Timestamptz
  createdById             String   @db.Uuid
  createdAt               DateTime @default(now()) @db.Timestamptz
  dossier                 M6Dossier @relation(fields: [dossierId], references: [id])
  files                   M6PackageFile[]
  validationRuns          M6ValidationRun[]
  @@unique([submissionId, packageVersion])
  @@index([dossierId, sequence])
}

model M6PackageFile {
  id                       String  @id @db.Uuid
  packageId                String  @db.Uuid
  relativePath             String  @db.VarChar(200)   // REQ-M6-013/017
  fileName                 String  @db.VarChar(64)    // REQ-M6-017 (non-eCTD)
  bytes                    BigInt
  sha256                   String
  md5                      String                     // eCTD index-md5 / contrôle
  mime                     String
  sourceDocumentVersionId  String? @db.Uuid
  sourceAttachmentId       String? @db.Uuid
  pdfVersion               String?
  pageCount                Int?
  hasBookmarks             Boolean?
  isSearchable             Boolean?
  package                  M6SubmissionPackage @relation(fields: [packageId], references: [id])
  @@unique([packageId, relativePath])
}

model M6ValidationRun {
  id                     String   @id @db.Uuid
  packageId              String   @db.Uuid
  rulesetCode            String                    // HC_NONECTD | HC_ECTD | BIOVIGIL_PRE | PDF
  rulesetVersion         String                    // ex. "5.3"
  startedAt              DateTime @db.Timestamptz
  finishedAt             DateTime? @db.Timestamptz
  errorCount             Int      @default(0)
  warningCount           Int      @default(0)
  result                 String                    // pass | fail
  reportDocumentVersionId String? @db.Uuid
  package                M6SubmissionPackage @relation(fields: [packageId], references: [id])
  findings               M6ValidationFinding[]
}

model M6ValidationFinding {
  id             String     @id @db.Uuid
  runId          String     @db.Uuid
  ruleCode       String                       // ex. NONECTD-A03b, PDF-B24, BV-SEQ-01
  severity       M6Severity
  filePath       String?
  messageKey     String                       // clé i18n
  messageParams  Json?
  acceptedById   String?    @db.Uuid          // avertissement accepté seulement
  acceptedReason String?
  run            M6ValidationRun @relation(fields: [runId], references: [id])
}

model M6ChannelConfig {
  id                 String   @id @db.Uuid
  channel            M6Channel
  authority          String                  // valeur de Submission.authority
  environment        M6Environment
  mode               M6Mode   @default(package)
  enabled            Boolean  @default(false)
  endpointUrl        String?                 // AS2 / API
  as2LocalId         String?
  as2PartnerId       String?
  routingHeaders     Json?                   // centre=HC, type de soumission…
  certificateId      String?  @db.Uuid
  partnerCertificateId String? @db.Uuid
  recipients         Json?                   // courriel(s) ; télécopieur(s)
  portalUrl          String?
  validationRecordId String?                 // référence OQ/PQ (M7) exigée pour mode=direct
  approvedById       String?  @db.Uuid
  approvedAt         DateTime? @db.Timestamptz
  healthStatus       String   @default("unknown")
  lastHealthCheckAt  DateTime? @db.Timestamptz
  @@unique([channel, authority, environment])
}

model M6Certificate {
  id                 String   @id @db.Uuid
  purpose            String                  // as2_own | as2_partner_fda | as2_partner_cvp | tls
  environment        M6Environment
  subjectDn          String
  issuerDn           String
  serialNumber       String
  fingerprintSha256  String   @unique
  notBefore          DateTime @db.Timestamptz
  notAfter           DateTime @db.Timestamptz
  keyVaultRef        String?                 // clé privée dans le coffre (jamais en base)
  publicCertRef      String                  // objet S3
  status             String   @default("active")  // active | pending | expired | revoked
}

model M6Transmission {
  id                    String   @id @db.Uuid
  submissionId          String   @db.Uuid        // FK Submission
  packageId             String?  @db.Uuid
  channel               M6Channel
  environment           M6Environment
  mode                  M6Mode
  attempt               Int      @default(1)
  idempotencyKey        String   @unique         // submissionId + packageVersion + channel
  status                M6TransmissionStatus @default(queued)
  queuedAt              DateTime @db.Timestamptz
  sentAt                DateTime? @db.Timestamptz
  messageId             String?                  // AS2 Message-ID / Message-ID courriel
  coreId                String?                  // FDA Core ID
  hcOfficialReceiptAt   DateTime? @db.Timestamptz // REQ-M6-008
  deemedReceiptDate     DateTime? @db.Date        // jour ouvrable HC (REQ-M6-009)
  lastErrorCode         String?                  // jamais de PII
  nextRetryAt           DateTime? @db.Timestamptz
  initiatedById         String   @db.Uuid
  fallbackOfId          String?  @db.Uuid        // transmission de repli
  outageId              String?  @db.Uuid
  acknowledgements      M6Acknowledgement[]
  proofs                M6DeliveryProof[]
  @@index([submissionId])
  @@index([status, channel])
}

model M6Acknowledgement {
  id               String   @id @db.Uuid
  transmissionId   String?  @db.Uuid             // null tant que non rapproché
  type             M6AckType
  receivedAt       DateTime @db.Timestamptz
  rawRef           String                        // objet S3 WORM
  rawSha256        String
  parsed           Json                          // champs extraits, sans PII
  messageId        String?
  coreId           String?
  officialTimestamp DateTime? @db.Timestamptz
  ackCode          String?                       // E2B : AA / AE / AR (à confirmer)
  matchMethod      String?                       // message_id | core_id | subject | manual
  matchedById      String?  @db.Uuid
  transmission     M6Transmission? @relation(fields: [transmissionId], references: [id])
  @@index([messageId])
  @@index([coreId])
}

model M6DeliveryProof {
  id                 String   @id @db.Uuid
  transmissionId     String   @db.Uuid
  kind               M6ProofKind
  fileRef            String
  sha256             String
  confirmationNumber String?
  capturedAt         DateTime @db.Timestamptz
  capturedById       String   @db.Uuid
  transmission       M6Transmission @relation(fields: [transmissionId], references: [id])
}

model M6ChannelOutage {
  id            String   @id @db.Uuid
  channel       M6Channel
  authority     String?
  startedAt     DateTime @db.Timestamptz
  endedAt       DateTime? @db.Timestamptz
  source        String                    // monitoring | hc_notice | fda_notice | user
  declaredById  String   @db.Uuid
  description   String
  externalRef   String?                   // n° de billet FDA/HC
}

model M6ExternalEnrollment {
  id                 String   @id @db.Uuid
  kind               M6EnrollmentKind
  environment        M6Environment?
  status             M6EnrollmentStatus @default(not_started)
  ownerPersonId      String?  @db.Uuid
  startedAt          DateTime? @db.Timestamptz
  testPassedAt       DateTime? @db.Timestamptz
  productionAt       DateTime? @db.Timestamptz
  expiresAt          DateTime? @db.Timestamptz
  evidenceDocumentIds String[] @db.Uuid
  notes              String?
  @@unique([kind, environment])
}

model M6Reconciliation {
  id            String   @id @db.Uuid
  runAt         DateTime @db.Timestamptz
  periodFrom    DateTime @db.Timestamptz
  periodTo      DateTime @db.Timestamptz
  checkedCount  Int
  anomalies     Json                       // [{transmissionId, code}]
  reviewedById  String?  @db.Uuid
  reviewedAt    DateTime? @db.Timestamptz
}

// M6BusinessDay : RETIRÉ (intégration INT-09, 04 §6). Les jours ouvrables de Santé Canada viennent du
// HolidayProvider de M0 (calendriers CA_FED + ON, table core HolidayCalendarDay ; liste à confirmer).
```

**Contraintes applicatives :** `dossierCode` vérifie `^(e\d{6}|[pdmvcq]\d{6}|f\d{7})$`. Le format eCTD `e` + 6 chiffres est tiré de l'exemple de la FAQ ; il est à confirmer. Un paquet `signed` est immuable, et toute écriture lève une erreur. Il ne peut y avoir qu'une `M6Transmission` non terminale par `dossierId` (index partiel SQL dans la migration).

**DC-M6-01 (M0), acceptée** (M0 §5.2, ajout A19) sur `Submission` : ajouter `channel` ∈ {`CESG_USP`, `CESG_API`, `CVP_AS2`, `physical_media`}, `authority` ∈ {`HC_MHPD`, `HC_SHORTAGES`} et l'énumération `status` {`draft`, `packaging`, `ready`, `queued`, `sent`, `acknowledged`, `rejected`, `cancelled`}, plus `hc_official_receipt_at` et `deemed_receipt_date`.

---

## 6. Règles d'échéance

Les échéances réglementaires (15 jours ICSR, 24 h rappel, 72 h BSC, délai de la lettre ASR…) appartiennent aux modules amont. M6 définit des **règles techniques** qui protègent ces échéances (`packages/contracts/deadlines/m6.ts`). Les règles en heures sont internes (non réglementaires) et paramétrables.

| RULE_CODE | Jour 0 | Délai | Rappels | Escalade | Preuve de respect |
|---|---|---|---|---|---|
| `M6_CESG_HC_ACK_OVERDUE` | Réception du MDN | 4 h ouvrables (param.) | +2 h | `regulatory_affairs`, puis `pv_head` à +24 h ; tâche « écrire à hc.cesg-pcde.sc@canada.ca » | `M6Acknowledgement` `hc_ack_receipt` |
| `M6_MDN_OVERDUE` | `sentAt` | 1 h (param. ; plusieurs heures si > 1 Go) | — | Tâche « ESGHelpDesk » ; pas de renvoi | MDN rapproché |
| `M6_E2B_ACK_OVERDUE` | MDN de CVP | 24 h (à confirmer, TPMO) | +12 h | `pv_head` | ACK E2B |
| `M6_CUTOFF_RISK` | `Deadline.due_at` amont | Alerte si pas en file au moins 1 jour civil avant l’échéance amont (`offset_before`, INT-FINAL) | 24 h et 4 h avant l’échéance | `pv_head` / `qp_rsd` | `deemedReceiptDate` ≤ échéance |
| `M6_DOSSIER_ID_WINDOW` | `plannedFilingDate` | Ouvre à J-56 ; alerte si pas de numéro à J-10 | J-56, J-21, J-10 | `regulatory_affairs` | `M6DossierIdRequest.status=assigned` |
| `M6_CERT_EXPIRY` | `M6Certificate.notAfter` | J-90 | J-90, J-60, J-30, J-7 | `admin_system` + `regulatory_affairs` ; à J-7, le mode `direct` est bloqué | Nouveau certificat `active` enregistré à la FDA |
| `M6_SHORTAGES_PASSWORD` | Dernière réinitialisation | 90 jours (REQ-M6-032) | J-10, J-2 | `regulatory_affairs` | Date consignée |
| `M6_PORTAL_PROOF` | Création de la tâche d'envoi manuel | 1 jour ouvrable | +4 h | Responsable du module amont | `M6DeliveryProof` |
| `M6_FALLBACK_SWITCH` | Déclaration de panne | Si une échéance amont tombe dans moins de 24 h, la tâche de repli est créée immédiatement | — | `pv_head` / `qp_rsd` | Transmission de repli `sent` |
| `M6_REP_VERSION_WATCH` | Chaque lundi | Lecture de la page des versions REP ; alerte si changement | — | `regulatory_affairs` | Version consignée |
| `M6_RECONCILIATION_DAILY` | 06 h HE chaque jour | Rapprochement J-1 | — | `qa` si anomalie > 1 jour | `M6Reconciliation.reviewedAt` |

**Jours ouvrables de Santé Canada :** `HolidayProvider` de M0, calendriers `CA_FED` + `ON` (lundi au vendredi hors jours fériés ; INT-09). La liste des jours fériés à retenir (fédéraux, Ontario) est à confirmer. `deemedReceiptDate` = date (HE) de l'*ACK Receipt* si elle tombe avant 17 h un jour ouvrable, sinon le jour ouvrable suivant.

---

## 7. API

Préfixe `/api/v1/m6`. Schémas Zod dans `packages/contracts/m6`. Toutes les écritures passent par `audit.record`.

| Méthode | Chemin | Rôle | Entrée | Sortie | Événements |
|---|---|---|---|---|---|
| GET | `/company-profile` | tous (lecture) | — | profil + contacts | — |
| PUT | `/company-profile` | regulatory_affairs, pv_head | `{hcCompanyId, …}` + raison | profil | `submission.company_profile.updated` |
| POST/PATCH/DELETE | `/company-profile/contacts[/:id]` | regulatory_affairs, pv_head | contact (suppression logique + raison) | contact | `submission.contact.changed` |
| GET/POST | `/dossiers` | lecture / regulatory_affairs | `{dossierCode, format, kind, productId}` | dossier | `submission.dossier.created` |
| POST | `/dossier-id-requests` | regulatory_affairs | `{productId, plannedFilingDate}` | demande + tâche | `submission.dossier_id.requested` |
| POST | `/submissions` | modules amont (compte de service), regulatory_affairs | `{authority, channelHint, documentVersionIds[], dossierId?, deadlineId?, sourceRef}` | `Submission` + `M6SubmissionPackage` v1 | `submission.request.received` |
| POST | `/packages/:id/rep-xml` | regulatory_affairs, pv_head, qp_rsd | fichier XML (RT/PI) | analyse + constats | — |
| POST | `/packages/:id/assemble` | idem | `{format}` | paquet `assembled` | `submission.package.assembled` |
| POST | `/packages/:id/validate` | idem | — | `M6ValidationRun` | `submission.package.validated` / `…validation_failed` |
| POST | `/packages/:id/findings/:fid/accept` | regulatory_affairs, pv_head, qp_rsd | `{reason}` (avertissement seulement) | constat | — |
| POST | `/packages/:id/sign` | signataire autorisé | `{esign: EsignProof}` → `esign` (`submitted`) | paquet `signed` | `submission.package.signed` |
| GET | `/packages/:id/download?format=zip|targz` | auteur, regulatory_affairs | — | flux binaire (audit `export`) | — |
| POST | `/packages/:id/transmit` | idem | `{channel, environment}` | `M6Transmission` `queued` | `submission.transmission.queued` |
| POST | `/transmissions/:id/manual-record` | idem | `{proofs[], ackFiles[], sentAt}` | transmission | `submission.transmission.sent` |
| POST | `/transmissions/:id/cancel` | pv_head, regulatory_affairs, qp_rsd | `{reason}` | transmission | `submission.transmission.cancelled` |
| GET | `/transmissions` | tous (lecture) | filtres (autorité, état, période, dossier) | liste paginée | — |
| GET | `/transmissions/:id` | tous (lecture) | — | détail + chronologie des accusés et preuves | — |
| POST | `/inbound/as2` | public (AS2 signé) | message AS2 (MDN, ACK) | MDN synchrone | `submission.ack.received` |
| POST | `/acknowledgements/import` | regulatory_affairs | fichier (ACK téléchargé, PDF de rejet, `.eml`) | ACK analysé + proposition de rapprochement | `submission.ack.received` |
| POST | `/acknowledgements/:id/match` | regulatory_affairs | `{transmissionId}` | ACK rapproché | `submission.receipt.confirmed` |
| GET/PUT | `/channels[/:id]` | admin_system, regulatory_affairs ; `qa` approuve le mode direct | config | config | `submission.channel.mode_changed` |
| GET/POST | `/certificates` | admin_system | certificat public (PEM) ; référence du coffre | certificat | `submission.certificate.registered` |
| GET/PUT | `/enrollments[/:kind]` | regulatory_affairs | statut + preuves | inscription | `submission.enrollment.status_changed` |
| POST | `/outages` / PATCH `/outages/:id/close` | admin_system, pv_head, qp_rsd, regulatory_affairs | `{channel, description}` | panne | `submission.channel.outage_declared` / `…outage_closed` |
| POST | `/transmissions/:id/fallback` | pv_head, qp_rsd, regulatory_affairs | `{channel}` | nouvelle transmission liée | `submission.transmission.fallback_started` |
| GET | `/reconciliations` ; POST `/reconciliations/:id/review` | qa, regulatory_affairs | — | rapport | `submission.reconciliation.reviewed` |
| GET | `/dashboard` | tous (lecture) | période | indicateurs §9 | — |

---

## 8. Événements

Noms alignés sur le registre `04_registres_transverses.md` §3 (DC-M6-02 acceptée). **Règle INT-02** : un module amont demande une transmission par l'appel synchrone `POST /api/v1/m6/submissions` (idempotent sur `sourceModule` + `sourceRef`) ; M6 ne crée jamais de `Submission` à partir d'un événement amont.

**Publiés**

| Événement | Charge utile |
|---|---|
| `submission.request.received` | `{submissionId, authority, sourceModule, sourceRef, deadlineId?}` |
| `submission.package.assembled` / `.validated` / `.validation_failed` / `.signed` | `{packageId, submissionId, packageVersion, errorCount?, warningCount?, archiveSha256?}` |
| `submission.transmission.queued` / `.sent` / `.failed` / `.cancelled` / `.fallback_started` | `{transmissionId, submissionId, channel, mode, environment, attempt, sentAt?, errorCode?}` |
| `submission.ack.received` | `{ackId, type, transmissionId?, messageId?, coreId?, officialTimestamp?}` |
| `submission.receipt.confirmed` | `{submissionId, transmissionId, sourceModule, sourceRef, deadlineId?, hcOfficialReceiptAt, deemedReceiptDate, channel}` : le **module propriétaire** de l'échéance amont appelle `deadlines.markMet` (INT-03) ; M0 ne fait qu'un contrôle croisé |
| `submission.hc.validation_rejected` | `{submissionId, transmissionId, reportAckId}` |
| `submission.e2b.ack_received` | `{submissionId, icsrMessageId, ackCode, ackFileId, hcOfficialReceiptAt?}` (pas de PII) : consommé par M1 |
| `submission.channel.outage_declared` / `.outage_closed` / `.mode_changed` | `{channel, authority?, outageId?, mode?}` |
| `submission.certificate.expiring` | `{certificateId, notAfter, daysLeft}` |
| `submission.enrollment.status_changed` | `{kind, environment, status}` |

**Consommés**

| Événement (producteur) | Effet dans M6 |
|---|---|
| *(aucun événement amont)* | Les demandes de M1 (E2B, `HC_CV` : canal `cvp_as2` si l'inscription est en production, sinon tâche CIOMS I par télécopieur), M2 (CESG + REP), M4 (canal hors CESG configuré), M5 (présentation administrative, PM…) et M7 (CAI, réponse d'inspection) arrivent par `POST /submissions` (INT-02). Les événements `*.submission_requested` des modules amont ne servent qu'à la traçabilité |
| `core.deadline.escalated` / `core.deadline.reminder_sent` (M0), pour l'échéance amont `Submission.deadlineId` | Réévalue `M6_CUTOFF_RISK` (planifiée dès `POST /submissions` à partir de `deadlineId`) |
| `validation.connector.qualified` (M7) | Permet `mode=direct` pour le canal visé |

---

## 9. Écrans

| Écran | Contenu | Actions |
|---|---|---|
| **Profil et contacts** | Organisation, numéro de compagnie REP, contacts par rôle et par autorité, dernier XML CO envoyé | Modifier (raison), générer la tâche « mettre à jour le modèle CO » |
| **Dossiers** | Liste (numéro, format, produit, dernière séquence, transaction en vol), demandes de numéros | Créer, demander un numéro, voir l'historique |
| **Démarches externes** | Liste de contrôle (§11.1) : état, responsable, preuves, échéances (certificats) | Mettre à jour un état, joindre une preuve |
| **Assembleur de paquet** | Arborescence, fichiers (taille, condensé, PDF : version, signets), XML REP importé, aperçu du nom du chemin (compteur 200/64) | Importer le XML REP, ajouter ou retirer des fichiers, assembler |
| **Rapport de validation** | Erreurs et avertissements par règle (code, fichier, message), historique des exécutions | Relancer, accepter un avertissement (raison), exporter le PDF/A |
| **Signature et envoi** | Résumé (autorité, canal, mode, environnement, échéance amont, heure limite 17 h HE, jour de réception réputé) | Signer, envoyer (direct) ou télécharger le paquet (mode paquet) |
| **Journal des transmissions** | Tableau filtrable (autorité, canal, état, période), export | Ouvrir le détail, exporter (audité) |
| **Détail d'une transmission** | Chronologie : mise en file → envoi → MDN → accusé de la FDA → *ACK Receipt* de Santé Canada ; preuves ; fichiers bruts ; liens vers l'échéance amont | Consigner un envoi manuel, importer un accusé, rapprocher, annuler, lancer le repli |
| **File d'attente** | Transmissions `queued`/`sending`/`failed_transport`, verrous par dossier | Relancer une erreur de transport, mettre en pause un canal |
| **Canaux et certificats** | Configuration par canal × autorité × environnement, état de santé, certificats (expiration) | Modifier (admin), demander le mode direct (double approbation RA + QA) |
| **Pannes et repli** | Pannes ouvertes, échéances menacées, canaux de repli proposés | Déclarer, clore, lancer le repli |
| **Rapprochement** | Anomalies (sans MDN, sans accusé HC, accusé non rapproché, preuve manquante) | Revoir et signer la revue |
| **Tableau de bord** | Indicateurs : transmissions par autorité et par mois ; délai médian envoi → *ACK Receipt* ; taux de rejet de validation HC ; ACK en retard ; envois manuels sans preuve ; certificats < 60 j ; % des envois avant l'échéance amont ; canaux en panne | Filtres, export |

Accessibilité WCAG 2.1 AA ; libellés i18n FR/EN ; aucune PII affichée dans M6, sauf les contacts (masqués par défaut pour `read_only_auditor`).

---

## 10. Documents, gabarits et exports

| Gabarit (M0 `documents`) | Champs fusionnés | Sortie | Signature |
|---|---|---|---|
| Lettre d'accompagnement générique (FR/EN) | organisation, numéro de compagnie, dossier, produit, DIN, type d'activité, contact | DOCX → PDF/A | `approved` puis `submitted` |
| Courriel de transmission au BSC (licence, demande) | n° de licence, objet normalisé, liste des pièces, nom de l'agent si connu | `.eml` + PDF/A des pièces | `submitted` (qp_rsd) |
| Courriel de déclaration de rappel (FRM-0356 joint) | n° de rappel M4, produit, lots | `.eml` | `submitted` |
| Courriel de demande de numéro de dossier | produit, date prévue du dépôt | `.eml` | `approved` |
| Demande des lignes directrices sur demande (eCTD, non-eCTD, REP) | objet imposé (REQ-M6-020) | `.eml` | — |
| Page de garde de télécopie (Canada Vigilance) | nombre de pages, expéditeur ; **aucune donnée patient sur la page de garde** | PDF | — |
| Manifeste de paquet | liste des fichiers, tailles, SHA-256, MD5, version des règles, résultat de validation | PDF/A + JSON | `submitted` |
| Rapport de validation avant envoi | constats, acceptations motivées | PDF/A | — |
| Fiche de preuve de transmission | canal, horodatages, Message ID, Core ID, *ACK Receipt*, preuves | PDF/A | — |
| Journal des transmissions (période) | tableau §9 | PDF/A, CSV | `reviewed` (qa) pour la revue périodique |
| Note au réviseur (ASR) | à demander à Santé Canada (REQ-M6-026) ; M6 ne fait que l'inclure | — | — |

Archives : `.zip` (téléchargement, mode paquet) et `.tar.gz` (AS2, FDA Appendix B). Le dossier de premier niveau est toujours inclus. Tous les fichiers bruts reçus (MDN, ACK, courriels) sont conservés en WORM pendant 25 ans (REQ-M6-036).

---

## 11. Intégrations externes

### 11.1 Démarches externes de Biomed (préalables à toute « soumission directe »)

| # | Démarche | Qui | Interlocuteur | Preuve dans M6 | Débloque |
|---|---|---|---|---|---|
| 1 | Obtenir les lignes directrices sur demande (eCTD, non-eCTD, REP) | RA | no-reply.ereview.non-reponse@hc-sc.gc.ca | Courriels + PDF reçus | Lots M6-07, M6-08, M6-10 |
| 2 | Obtenir le numéro de compagnie REP (modèle CO, par courriel) | RA | Santé Canada (adresse d'envoi du CO : à confirmer) | Accusé + numéro | Tout envoi REP |
| 3 | Demander les numéros de dossier (≤ 8 semaines avant chaque dépôt) | RA | idem | Réponse | Chaque dossier |
| 4 | Compte ESG d'essai (USP ou AS2), lettre de non-répudiation, certificat X.509 v3 (1-3 ans) pour l'AS2, envoi d'essai, compte de production, centre « HC » | RA + TI | FDA ESG Help Desk | Courriels d'activation, LNR signée, empreinte du certificat | `cesg_*` en production |
| 5 | Confirmer auprès de Santé Canada que l'USP et l'API NextGen acheminent bien vers « HC » | RA | ereview@hc-sc.gc.ca | Réponse écrite | `cesg_usp`, `cesg_api` |
| 6 | Demander la politique de la DGPSA sur les signatures électroniques | RA/QA | hc.cesg-pcde.sc@canada.ca | Politique reçue | Lettres signées électroniquement |
| 7 | Inscription E2B au TPMO : exigences techniques, règles d'affaires, tests, production | PV + TI | tpmo_bgpc@hc-sc.gc.ca | Lettre d'inscription, rapports d'essai | `cvp_as2` |
| 8 | Comptes du portail CSPS du BSC (GCKey ou Partenaire de confiance), désignation du « représentant officiel » | RQ | BSC | Captures, liste des utilisateurs | Canal portail BSC |
| 9 | Confirmer par écrit les adresses du BSC (rapport mensuel, permis, déclarations) | RQ | BSC | Réponse | Canal courriel BSC |
| 10 | Compte du site des pénuries (mot de passe tous les 90 j ; liste blanche de l'expéditeur) | RA | healthproductshortages.ca | Capture | Canal portail des pénuries |
| 11 | Adhésion au dépôt électronique de l'INESSS (gestionnaire des accès) | RA | inscription@inesss.qc.ca | Courriel d'activation | Canal portail de l'INESSS |
| 12 | Fournisseur de télécopie hébergé au Canada ; boîte partagée M365 (envoi et réception) | TI | fournisseurs | Contrat, EFVP (M7) | Canaux télécopieur et courriel |

**Barrière logicielle :** `mode=direct` n'est permis que si (a) l'inscription correspondante est au statut `production`, (b) le certificat est `active` et expire dans plus de 7 jours, (c) `validationRecordId` désigne un OQ/PQ approuvé par M7, et (d) la double approbation RA + QA est faite. Sinon, le mode est `package`.

### 11.2 Connecteurs

| Destination | Canal | Format | Mise en œuvre | Erreurs | Mode dégradé |
|---|---|---|---|---|---|
| CESG (FDA ESG → HC) | AS2 (`cesg_as2`) | `.tar.gz` signé et chiffré ; en-têtes centre=HC et type | Moteur AS2 éprouvé en conteneur annexe (DC-M6-03 acceptée avec modification : composant annexe libre, auto-hébergé dans la région canadienne retenue, derrière `As2Transport` ; OpenAS2 candidat, choix final consigné par le lot M6-13 après essai contre le simulateur) derrière l'interface `As2Transport` de `packages/gateway` ; récepteur public HTTPS pour les MDN et ACK asynchrones ; sortie vers le port 4080 | Reprise du transport avant MDN seulement ; jamais après MDN | Mode paquet (USP) |
| CESG | USP (`cesg_usp`) | archive selon le guide USP (format exact : à confirmer) | Mode paquet : téléchargement, téléversement humain, import des accusés | Saisie de preuve obligatoire | Support physique si > 10 Go |
| CESG | API NextGen (`cesg_api`) | selon la spécification API v1.2 de la FDA | `EsgApiTransport` derrière un indicateur, désactivé tant que la démarche 5 n'est pas faite | idem | AS2 ou USP |
| Canada Vigilance (E2B) | `cvp_as2` | XML E2B produit par M1 | Profil AS2 propre à CVP. Une documentation de fournisseur (non officielle) mentionne des URL `cvp.hc-sc.gc.ca` (essai et production), les identifiants « HC »/« HCVAL » et « MHPD »/« MHPDVAL », le 3DES et le SHA-256, avec MDN synchrone : **à confirmer auprès du TPMO** | ACK E2B rejeté → M1 | Télécopie CIOMS I (613-957-0335) ou poste ; **jamais de courriel** |
| BSC, licence | courriel | PDF remplissable + liste de contrôle | Microsoft Graph (boîte partagée), objet normalisé | Absence d'accusé automatique après 1 h → alerte | Téléphone 613-954-4760 consigné + nouvel envoi |
| BSC, pertes et vols | portail CSPS | formulaire web | Tâche assistée + preuve (confirmation du portail + courriel automatique) | Preuve manquante → `M6_PORTAL_PROOF` | Formulaire PDF par courriel à ocs.reporting-rapporter.bsc@hc-sc.gc.ca (repli à confirmer auprès du BSC) |
| ROEB, rappels | courriel (Unité Est) | FRM-0356 + pièces | Graph | idem | Téléphone 1-800-561-3350 consigné |
| Pénuries | portail | formulaire web (API d'extraction seulement ; publication par API : à confirmer) | Tâche assistée + preuve | idem | Courriel drug.shortages-penurie.de.medicament@hc-sc.gc.ca (repli à confirmer) |
| INESSS | portail | selon la fiche 6 | Tâche assistée + preuve | idem | Courriel generique@inesss.qc.ca (à confirmer) |
| RAMQ | courriel | 4081 (Excel) + 4081-1 | Graph | idem | — |
| APP | courriel | formulaire de tarification par paliers | Graph | idem | — |
| Pages de veille (versions REP, règles) | HTTP GET hebdomadaire | HTML | Tâche planifiée `M6_REP_VERSION_WATCH` | Échec → tâche manuelle | Vérification manuelle |

**Simulateur** (lot M6-13a) : serveur AS2 simulé (FDA et CVP) qui émet MDN, ACK FDA, *ACK Receipt* HC et ACK E2B, avec des scénarios d'erreur (absence d'ACK, rejet, hors séquence). Il sert au développement parallèle et aux tests OQ.

---

## 12. Piste d'audit et validation

**Audité (`audit.record`)** : toute modification du profil, des contacts, des dossiers, des canaux, des certificats (empreinte seulement) et des inscriptions ; assemblage, validation, acceptation d'un avertissement (raison), signature, téléchargement d'un paquet (`export`), mise en file, chaque changement d'état de transmission, réception et rapprochement d'un accusé (automatique ou manuel, avec la méthode), dépôt d'une preuve, déclaration ou clôture d'une panne, annulation, repli, revue du rapprochement.

**Contrôles de validation propres à M6 (M7 les reprend en OQ/PQ)** :
- Intégrité : SHA-256 de chaque fichier et de l'archive, recalculé avant l'envoi et comparé au manifeste signé (REQ-M6-037).
- Immuabilité : le paquet signé est stocké en WORM ; toute modification exige une nouvelle version.
- Séquencement : une seule transaction en vol par dossier ; pas de renvoi automatique après MDN (REQ-M6-010, 011).
- Horodatage : l'heure officielle est celle de l'*ACK Receipt* (UTC stockée, affichage HE) ; le calcul du jour réputé est testé aux limites (16 h 59 min 59 s / 17 h 00 min 00 s, vendredi, jour férié).
- Règles de validation : chaque règle porte une référence (code de Santé Canada + version) ; un jeu de paquets de référence (valides et invalides) est rejoué à chaque changement des règles.
- Barrière du mode direct : test négatif obligatoire (inscription non en production, certificat expiré, OQ absent).
- Confidentialité : aucun contenu E2B ni PII dans les journaux, les messages d'erreur ou les courriels de notification.
- Interfaces : chaque connecteur est qualifié en environnement d'essai externe (compte d'essai de la FDA, essai du TPMO) avant la production.

---

## 13. Tests d'acceptation

Fichiers : `apps/api/tests/acceptance/m6/*.feature` (étiquettes `@REQ-M6-NNN`).

```gherkin
@REQ-M6-008 @REQ-M6-009
Scénario: L'ACK Receipt de Santé Canada fixe la date officielle de réception
  Étant donné une transmission CESG au statut "gateway_ack"
  Quand le simulateur envoie un ACK Receipt horodaté "2026-12-04T17:00:05-05:00"
  Alors la transmission passe à "hc_receipt_received"
  Et hcOfficialReceiptAt vaut "2026-12-04T22:00:05Z"
  Et deemedReceiptDate vaut "2026-12-07"

@REQ-M6-010
Scénario: Une seule transaction en vol par dossier
  Étant donné le dossier "e123456" avec une transmission au statut "mdn_received"
  Quand un utilisateur met en file la séquence "0004" du même dossier
  Alors la transmission reste "queued"
  Et elle ne part qu'après l'ACK Receipt de la séquence "0003"

@REQ-M6-011
Scénario: Pas de renvoi automatique sans accusé
  Étant donné une transmission au statut "mdn_received" depuis 5 heures ouvrables
  Quand la règle M6_CESG_HC_ACK_OVERDUE s'exécute
  Alors une tâche "Écrire à hc.cesg-pcde.sc@canada.ca" est créée pour regulatory_affairs
  Et aucune nouvelle transmission n'est créée

@REQ-M6-017
Scénario: Rejet avant envoi d'un PDF trop volumineux et d'un nom trop long
  Étant donné un paquet non-eCTD contenant "rapport.pdf" de 210 Mo
  Et un fichier dont le nom compte 70 caractères
  Quand la validation s'exécute
  Alors les constats "NONECTD-A03b" et "NONECTD-C05" sont de gravité "error"
  Et le paquet passe à "validation_failed"

@REQ-M6-017 @REQ-M6-015
Scénario: Cohérence du XML REP et du dossier
  Étant donné le dossier "p123456"
  Et un XML RT dont le numéro de dossier est "p654321"
  Quand le XML RT est importé
  Alors le constat "NONECTD-I06" est de gravité "error"

@REQ-M6-002 @REQ-M6-007
Scénario: Mode direct interdit sans inscription en production
  Étant donné l'inscription "fda_esg_account_prod" au statut "test_passed"
  Quand regulatory_affairs demande le mode "direct" pour "cesg_as2"
  Alors la demande est refusée avec la clé "m6.errors.enrollment_not_production"
  Et le canal reste en mode "package"

@REQ-M6-005
Scénario: Certificat près d'expirer
  Étant donné un certificat AS2 qui expire dans 7 jours
  Quand la règle M6_CERT_EXPIRY s'exécute
  Alors admin_system et regulatory_affairs reçoivent une alerte
  Et le mode "direct" du canal est suspendu

@REQ-M6-014
Scénario: Rapprochement d'un rapport d'échec de validation reçu par courriel
  Étant donné une transmission "hc_receipt_received" pour le dossier "p123456"
  Quand regulatory_affairs importe le courriel de rapport d'échec et le rapproche
  Alors la transmission passe à "hc_validation_failed"
  Et une nouvelle version du paquet est créée au statut "draft"

@REQ-M6-024 @REQ-M6-025
Scénario: Repli télécopieur pour un ICSR sans inscription E2B
  Étant donné l'inscription "tpmo_e2b_prod" au statut "not_started"
  Quand M1 appelle POST /api/v1/m6/submissions pour un message E2B (autorité "HC_CV")
  Alors une transmission "fax" vers Canada Vigilance est proposée
  Et le canal "email" est refusé pour l'autorité "HC_CV"

@REQ-M6-029
Scénario: Preuve obligatoire après une déclaration au portail CSPS
  Étant donné une tâche d'envoi manuel "pertes et vols" créée il y a 1 jour ouvrable
  Et aucune preuve n'est déposée
  Alors la règle M6_PORTAL_PROOF escalade à qp_rsd

@REQ-M6-012
Scénario: Paquet de plus de 10 Go
  Étant donné un paquet de 10,5 Go
  Quand l'utilisateur demande l'envoi par le CESG
  Alors l'envoi est refusé et le canal "physical_media" est proposé

@REQ-M6-036 @REQ-M6-037
Scénario: Intégrité et conservation de la preuve
  Étant donné un paquet signé
  Quand un octet du fichier stocké diffère du manifeste
  Alors la mise en file est bloquée avec l'erreur "m6.errors.hash_mismatch"
  Et l'événement est audité
```

---

## 14. Lots de travail pour agents Claude Code

Légende : **P** = parallélisable dès que ses dépendances sont livrées ; **P0** = démarrable immédiatement (seulement M0 requis).

| ID | Titre | Description courte | Dépend de | Fichiers possédés | Est. (j-agent) | Critères de fin | Parall. |
|---|---|---|---|---|---|---|---|
| M6-01 | Schéma Prisma M6 | Modèles §5, index partiel « une transmission en vol par dossier », données de départ (profil, canaux ; jours ouvrables fournis par M0) | M0 core | `packages/db/schema/m6.prisma`, `packages/db/migrations/*_m6_init` | 1,5 | Migration verte ; contraintes testées | P0 |
| M6-02 | Contrats M6 | Schémas Zod, OpenAPI, événements §8, règles §6 ; demandes DC-M6-01 et DC-M6-02 | M0 contracts | `packages/contracts/m6/**`, `packages/contracts/events/submission.*`, `packages/contracts/deadlines/m6.ts`, `docs/contract-requests/2026-11-28-m6-*` | 1 | Types publiés ; demandes déposées | P0 |
| M6-03 | Profil, contacts, dossiers | API et services CRUD + demandes de numéros de dossier + audit | 01, 02 | `apps/api/src/m6-submissions/profile/**`, `…/dossiers/**` | 2 | REQ-M6-015, 016 testés | P |
| M6-04 | Registre des démarches externes + barrière du mode direct | `M6ExternalEnrollment`, contrôle du §11.1 | 01, 02 | `…/enrollments/**`, `packages/gateway/src/gate.ts` | 1,5 | Scénario « mode direct interdit » vert | P |
| M6-05 | Certificats et coffre | Import PEM, empreinte, lien au coffre de clés, alertes d'expiration | 01, 02 | `…/certificates/**`, `packages/gateway/src/certs/**` | 1,5 | REQ-M6-005 testé | P |
| M6-06 | Import et contrôle du XML REP | Analyse RT et PI, XSD (feuilles de style REP), règles I06, I09, I10, I11 | 01 ; démarche 1 souhaitable | `packages/gateway/src/rep/**` | 2,5 | Jeu de XML de référence ; versions paramétrables | P |
| M6-07 | Assembleur de paquet | Arborescence, rendu des versions signées, nommage, `.zip` et `.tar.gz`, manifeste SHA-256 et MD5 | 01 ; M0 documents | `packages/gateway/src/assembler/**` | 3 | Paquets déterministes (même entrée = même condensé) | P |
| M6-08 | Moteur de règles non-eCTD v5.3 | Règles A, C, I sur une abstraction de l'arborescence ; catalogue versionné | 01 | `packages/gateway/src/validation/nonectd/**` | 3 | Couverture ≥ 80 % ; paquets invalides de référence | P0 (sur 01) |
| M6-09 | Contrôles PDF | Version, mot de passe, permissions, signets (> 10 p.), JavaScript, pièces jointes, texte interrogeable (B01 à B49) | — | `packages/gateway/src/validation/pdf/**` | 2 | Corpus de PDF d'essai | P0 |
| M6-10 | Import et contrôle d'une séquence eCTD | Séquence produite par un outil externe : dossier de premier niveau, `index.xml`, `index-md5.txt`, module 1 canadien, séquence attendue, chemins ≤ 200 | 01 ; démarche 1 | `packages/gateway/src/validation/ectd/**` | 3 | Règles marquées « à confirmer » sous indicateur | P |
| M6-11 | Signature et verrouillage du paquet | `esign` (`submitted`), WORM, nouvelle version après rejet | 07 | `…/packages/sign.ts`, `packages/gateway/src/lock/**` | 1 | REQ-M6-037 testé | P |
| M6-12 | File d'envoi | BullMQ, verrou par dossier, idempotence, reprises limitées au transport | 01, 02 | `apps/worker/src/m6/queue/**` | 2 | REQ-M6-010, 011 testés | P |
| M6-13a | Simulateur FDA ESG / HC / CVP | Serveur AS2 simulé + scénarios d'accusés et d'erreurs | 02 | `tools/m6-simulator/**` | 2 | Utilisable en CI (docker compose) | P0 |
| M6-13 | Transport AS2 + récepteur | Conteneur AS2 (DC-M6-03), interface `As2Transport`, point `/inbound/as2`, MDN | 05, 12, 13a | `packages/gateway/src/as2/**`, `infra/m6-as2/**` | 3 | Aller-retour complet contre le simulateur | P |
| M6-14 | Analyseur d'accusés | MDN, ACK FDA, *ACK Receipt* HC, rapports de rejet (PDF, `.eml`), ACK E2B ; heure officielle ; jour réputé | 01 | `packages/gateway/src/acks/**` | 2 | REQ-M6-008, 009 testés aux limites | P0 (sur 01) |
| M6-15 | Mode paquet à télécharger | Téléchargement audité, consignation d'un envoi USP, import des accusés | 07, 11, 14 | `…/transmissions/manual/**` | 1,5 | Parcours complet sans AS2 | P |
| M6-16 | Canal E2B vers CVP | Consommation de l'événement M1, profil AS2 CVP, ACK E2B → M1 ; repli télécopieur | 13, 14 ; M1 e2b ; démarche 7 | `packages/gateway/src/cvp/**` | 3 | Contre le simulateur ; paramètres CVP sous indicateur | P |
| M6-17 | Canal courriel | Microsoft Graph : envoi, `.eml`, surveillance de la boîte, rapprochement des réponses automatiques | 12 | `packages/gateway/src/email/**` | 2,5 | Preuve complète ; aucune PII dans le corps | P |
| M6-18 | Canal portail assisté | Tâches assistées (CSPS, pénuries, INESSS), dépôt de preuve, numéro de confirmation | 12 | `packages/gateway/src/portal/**` | 1,5 | REQ-M6-029 testé | P |
| M6-19 | Canal télécopieur | Adaptateur du fournisseur (à choisir), rapport de transmission, page de garde sans PII | 12 ; démarche 12 | `packages/gateway/src/fax/**` | 2 | Rapport de transmission rapproché | P |
| M6-20 | Pannes et repli | Déclaration, échéances menacées, bascule, lien entre transmissions | 12, 17, 19 | `…/outages/**`, `apps/worker/src/m6/fallback/**` | 1,5 | `M6_FALLBACK_SWITCH` testé | P |
| M6-21 | Rapprochement et journal | Tâche quotidienne, anomalies, revue signée, export PDF/A et CSV | 14 | `apps/worker/src/m6/reconcile/**`, `…/journal/**` | 2 | Revue QA tracée | P |
| M6-22 | Règles d'échéance M6 | Implantation des règles §6 (déclarées dans le manifeste M6) ; jour réputé de réception (`HolidayProvider` M0, CA_FED + ON) | 02 ; M0 deadlines | `packages/contracts/src/deadlines/m6.ts`, `apps/api/src/m6-submissions/deadlines/**` (correction : `packages/deadlines` appartient à M0) | 1 | Tests aux limites (17 h, jours fériés) | P |
| M6-23 | Écrans : profil, dossiers, démarches | §9 | 03, 04 | `apps/web/app/[locale]/submissions/(profile|dossiers|enrollments)/**` | 2 | i18n FR/EN, WCAG AA | P |
| M6-24 | Écrans : assembleur, validation, signature | §9 | 06-11 | `…/submissions/packages/**` | 3 | Parcours Playwright | P |
| M6-25 | Écrans : journal, détail, file, repli, rapprochement | §9 | 12, 14, 20, 21 | `…/submissions/(transmissions|queue|outages|reconciliation)/**` | 2,5 | Chronologie des accusés lisible | P |
| M6-26 | Tableau de bord M6 | Indicateurs §9 | 21 | `…/submissions/dashboard/**`, `apps/api/src/m6-submissions/dashboard/**` | 1,5 | Valeurs vérifiées sur des données synthétiques | P |
| M6-27 | Veille des versions REP et des règles | Tâche hebdomadaire, détection des changements, alerte | 02 | `apps/worker/src/m6/watch/**` | 1 | Alerte sur un changement simulé | P0 |
| M6-28 | Tests d'acceptation M6 | Scénarios §13 + nouveaux ; étiquettes REQ | 13a + lots ciblés | `apps/api/tests/acceptance/m6/**` | 2,5 | Tous les REQ `confirmé` couverts | P (au fil de l'eau) |
| M6-29 | Dossier de validation du module | Extraits URS et FS de M6, scripts OQ des connecteurs, données d'essai | M7-08 | `docs/validation/m6/**` | 1,5 | Approuvé QA dans M7 | P |

Chemin critique pour une première soumission en mode paquet : 01 → 07 → 08/09 → 11 → 15 (environ 10 jours-agent ; 08 et 09 en parallèle). Le mode direct AS2 dépend en plus de 05, 12, 13a, 13 et des démarches externes 4 et 5.

---

## 15. Questions ouvertes

1. **Santé Canada (ereview)** : l'USP et l'API d'ESG NextGen acheminent-ils vers le centre « HC » ? Quelles valeurs d'en-têtes AS2 (centre, type) ou quel identifiant de routage faut-il pour « HC » ? Existe-t-il un environnement d'essai propre à Santé Canada ?
2. **Santé Canada** : format exigé (eCTD ou non-eCTD) pour une **présentation administrative fondée sur une LoA** lorsque le dossier du concédant est en eCTD ; type d'activité et description de transaction REP à utiliser.
3. **Santé Canada** : contenu des règles de validation eCTD (avis du 2025-01-10) et des lignes directrices sur demande (eCTD, non-eCTD, REP). Démarche 1.
4. **Santé Canada** : format du numéro de compagnie ; adresse d'envoi du modèle CO ; format eCTD du numéro de dossier (`e` + 6 chiffres ?).
5. **TPMO** : version E2B à utiliser en 2027 (R2 ou R3), canal (AS2 direct vers CVP ou CESG), URL et identifiants, algorithmes, codes et délai des ACK, étapes d'essai. Les données d'un fournisseur (non officielles) sont à confirmer.
6. **BSC** : adresses à jour sous le RSD (licence, rapport mensuel, permis, déclarations) ; acceptation des signatures électroniques sur les formulaires ; canal de repli si le portail CSPS est indisponible ; formulaires adaptés au RSD.
7. **ROEB** : canal exact d'envoi du FRM-0356 (courriel régional ou adresse nationale) et contact hors des heures de bureau.
8. **Pénuries** : publication possible par API ; repli officiel si le site est indisponible.
9. **INESSS, RAMQ, APP** : repli si le portail de l'INESSS est indisponible ; mode de transmission des statistiques de ventes à la RAMQ (non vérifié).
10. **Biomed / TI** : choix du moteur AS2 (DC-M6-03 : composant libre auto-hébergé, OpenAS2 candidat) ; fournisseur de télécopie hébergé au Canada ; boîte partagée M365 (résidence des données, EFVP M7) ; URL publique pour le récepteur AS2.
11. **Biomed** : liste des jours fériés retenue pour le calcul du jour réputé ; seuils internes des alertes (heures).
12. ~~**Guide** : fichiers absents ; noms des événements amont à aligner (DC-M6-02).~~ **Résolu** (2026-11-28 : `03_plan_agents.md`, `04_registres_transverses.md`).

---

## 16. Sources

Toutes consultées le 2026-11-28.

| Titre | URL |
|---|---|
| Santé Canada — Common Electronic Submissions Gateway | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/common-electronic-submissions-gateway.html |
| Santé Canada — How to use the CESG | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/common-electronic-submissions-gateway/instructions-benefits-common-electronic-submissions-gateway.html |
| Santé Canada — FAQ CESG | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/common-electronic-submissions-gateway/frequently-asked-questions.html |
| Santé Canada — Avis : exigences obligatoires du CESG (2016) | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/notice-mandatory-requirements-using-common-electronic-submissions-gateway.html |
| Santé Canada — Avis préalable : CESG et eCTD (2016) | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/notice-mandatory-requirements-using-common-electronic-submissions-gateway-technical-document-format.html |
| Santé Canada — Regulatory enrolment process (REP) | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/regulatory-enrolment-process.html |
| Santé Canada — Avis : REP obligatoire au 1er oct. 2020 | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/regulatory-enrolment-process/notice.html |
| Santé Canada — Modèles REP (médicaments) | https://health-products.canada.ca/rep-pir/index.html |
| Santé Canada — Filing submissions electronically | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/filing-submissions-electronically.html |
| Santé Canada — Preparation of regulatory activities in non-eCTD format | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/common-technical-document/updated-guidance-document-preparation-regulatory-activities-non-ectd-electronic-only-format.html |
| Santé Canada — Règles de validation non-eCTD (v5.3) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/annonces/avis-regles-validation-electronique-format-autre-ectd.html |
| Santé Canada — Règles de validation eCTD (non lue en entier) | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/ectd/notice-validation-rules-regulatory-transactions-submitted-health-canada-electronic-common-technical-document-format-2016-12-1.html |
| FDA — ESG NextGen | https://www.fda.gov/esg |
| FDA — ESG NextGen user guides | https://www.fda.gov/industry/getting-started-esg-nextgen/user-guides |
| FDA — ESG FAQ (process) | https://www.fda.gov/industry/create-esg-account/frequently-asked-questions-process |
| FDA — ESG Chapter 5: AS2 | https://www.fda.gov/industry/about-esg/esg-chapter-5-as2-gateway-gateway-electronic-submissions |
| Santé Canada — Reporting adverse reactions to marketed health products (guidance) | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html |
| Santé Canada — Report an adverse reaction: industry | https://www.canada.ca/en/health-canada/services/drugs-health-products/medeffect-canada/adverse-reaction-reporting/drug/industry.html |
| Santé Canada — ICH guidelines (statut E2B(R3)) | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/international-council-harmonisation/guidelines.html |
| Santé Canada — Preparing annual summary reports (FDR) | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/preparing-annual-summary-reports-fdr.html |
| Santé Canada — Submitting annual summary reports | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/submitting-annual-summary-reports.html |
| Santé Canada — Management of applications for dealer's licences (BSC) | https://www.canada.ca/en/health-canada/services/health-concerns/controlled-substances-precursor-chemicals/controlled-substances/applications-controlled-drugs-substances-dealers-licences.html |
| Santé Canada — Reporting loss or theft | https://www.canada.ca/en/health-canada/services/health-concerns/controlled-substances-precursor-chemicals/controlled-substances/compliance-monitoring/loss-theft.html |
| Santé Canada — GUI-0039 recall guide | https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/recalls/guidance-drug-natural-health-products/guidance.html |
| Santé Canada — GUI-0039 references, contact us | https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/recalls/guidance-drug-natural-health-products/references.html |
| Santé Canada — New website for health product shortages | https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/establishment-licences/drug-establishment-licensing-bulletin/new-website-health-product-shortages.html |
| Santé Canada — GUI-0120 (version remplacée) | https://www.canada.ca/en/public-health/services/publications/drugs-health-products/reporting-drug-shortages-discontinuations.html |
| INESSS — Sign up for electronic submission (checklist 6) | https://www.inesss.qc.ca/en/themes/medicaments/manufacturer-information-centre/sign-up-for-electronic-submission-of-a-registration-application-checklist-6.html |
| INESSS — Guide de soumission d'une demande | https://www.inesss.qc.ca/thematiques/medicaments/rendez-vous-des-fabricants/guide-de-soumission-dune-demande-a-linesss.html |
| RAMQ — Formulaire 4081 | https://www.ramq.gouv.qc.ca/fr/professionnels/fabricants-medicaments/formulaires/Pages/4081.aspx |
| RAMQ — Infolettre 242 (APP avant INESSS) | https://www.ramq.gouv.qc.ca/SiteCollectionDocuments/professionnels/infolettres/2023/info242-23.pdf |
| Santé Canada — Annexe 11 (GUI-0050) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/annexe-11-lignes-directrices-systemes-informatises-gui-0050.html |
| PIC/S — PI 041-1 | https://picscheme.org/docview/4234 |
| Non officiel (pour questions seulement) — Veeva Safety, configuration Health Canada AS2 | https://safety.veevavault.help/en/lr/01453 |
| Non officiel — Certara, ESG NextGen et Santé Canada | https://www.certara.com/?p=76407 |
| Recherche antérieure de Biomed (BSC, RAMQ, pénuries) | /home/claude/revision.md |
