# M2 — Rapports périodiques, signaux, gestion des risques et mesures étrangères

> Propriétaire : agent C. Dépend de : M0 (socle), M1 (cas ICSR), M3 (veille bibliographique), M6 (transmission).
> Date de référence : 28 novembre 2026. Les sources consultées sont listées à la section 16 (`S1` à `S33`). Dans les tableaux, `[Sx]` est un lien vers la page officielle consultée.
> Tout ce qui n'a pas pu être vérifié dans une source officielle est marqué **à confirmer**. Dans ce cas, le comportement est piloté par un indicateur de configuration réglé sur la valeur la plus prudente (CLAUDE.md §7).

---

## 1. Objectif et périmètre

- Planifier par substance et par DIN les **rapports de synthèse annuels (RSA, C.01.018)**. Les compiler automatiquement depuis M1 (cas), M3 (littérature) et les données d'exposition (ventes). Les rédiger dans l'éditeur M0 avec un gabarit canadien de type PBRER, puis les faire réviser, signer, conserver et, **sur demande de Santé Canada seulement**, déposer via M6.
- Gérer les **demandes de Santé Canada** avec compte à rebours : RSA sur demande, fiches d'observation, **RSSP (C.01.019)** et ordres de la **loi de Vanessa** (art. 21.1, 21.2, 21.31 et 21.32 de la LAD).
- Couvrir tout le cycle des **signaux** (détection, validation, priorisation, évaluation, décision, communication), les **avis de changement important**, les **mesures prises à l'étranger** (veille des 22 autorités, triage, avis en **72 h**, C.01.050), les **plans de gestion des risques** (PGR, dont les PGR ciblés pour les opioïdes de la partie B, CSO-tRMP) et les **communications sur les risques** (CRPS approuvées par Santé Canada).
- **Hors périmètre** :
  - saisie, codage et transmission E2B des cas individuels (M1) ;
  - exécution des recherches bibliographiques (M3) ;
  - rappels, pénuries et plaintes qualité (M4 ; les mesures étrangères BPF ou qualité sont reçues ici, puis M4 est avisé) ;
  - mises à jour de monographie ou d'étiquette (M5 ; M2 crée l'action et suit son statut) ;
  - transport CESG/REP (M6).

---

## 2. Exigences réglementaires

| REQ | Exigence (en clair) | Base | Délai ou fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M2-001 | Préparer chaque année un RSA. Il porte sur les RID et RIDG reçues ou connues au cours des **12 derniers mois** et contient une analyse critique et concise. L'obligation naît à la **première vente au Canada** et dure tout le cycle de vie du produit. | RAD C.01.018(1)-(2) ; ligne directrice RS, « Preparing ASR under the FDR » | Annuel | [S1](https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.018.html), [S8](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/preparing-annual-summary-reports-fdr.html) | confirmé |
| REQ-M2-002 | La période de 12 mois est au choix du titulaire, **sans écart entre les périodes** depuis la première vente. Santé Canada préfère une DLP harmonisée sur la **date de naissance internationale (IBD)** ; si l'IBD est inconnue, utiliser la **liste EURD**. La période peut être décalée pour l'aligner sur d'autres juridictions, sans créer d'écart. | Ligne directrice RS (FDR) | Continu | [S8](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/preparing-annual-summary-reports-fdr.html), [S11](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/definitions-resources.html) | confirmé |
| REQ-M2-003 | Chaque RSA conclut sur l'existence ou non d'un **changement important** dans ce qui est connu des risques et des bienfaits. Un changement important est un enjeu d'innocuité émergent qui exige une action urgente. | RAD C.01.018(3) ; définitions RS | À chaque RSA | [S1](https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.018.html), [S11](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/definitions-resources.html) | confirmé |
| REQ-M2-004 | En cas de changement important, aviser le ministre par écrit **sans tarder**, même avant que le RSA soit finalisé. L'avis utilise le formulaire « Notifying Health Canada of a significant change » (obtenu par courriel) et est déposé via ESG/REP, en eCTD ou non-eCTD, sans lettre d'accompagnement. **Ne pas joindre le RSA**, car un RSA ne remplace pas l'avis. Pas de nouvel avis pour un changement déjà déclaré, et pas d'avis pour un enjeu purement qualité ou BPF. | RAD C.01.018(4) ; ligne directrice RS | « Sans tarder » : la cible interne est **à confirmer** (indicateur `m2.sigChange.targetHours`, 72 h par défaut) | [S1](https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.018.html), [S8](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/preparing-annual-summary-reports-fdr.html) | confirmé (exigence) ; délai interne à confirmer |
| REQ-M2-005 | Depuis le **1er octobre 2026**, le RSA n'est **soumis que sur demande écrite** de Santé Canada ou pour respecter une condition imposée par le ministre. Il doit alors être soumis dans le délai fixé par la lettre. Le ministre fixe ce délai après avoir donné au fabricant l'occasion de se faire entendre ; il peut aussi demander les fiches d'observation. | RAD C.01.018(5)-(6) ; avis du 4 sept. 2026 ; « Submitting ASR » | Délai fixé par la lettre | [S1](https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.018.html), [S12](https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/updated-guidance-preparing-submitting-summary-reports-marketed-drugs-natural-health-products-notice.html), [S9](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/submitting-annual-summary-reports.html) | confirmé |
| REQ-M2-006 | Tout RSA soumis est accompagné d'une **note au réviseur** : DIN, motif de la soumission, date de signature, DLP, période couverte et statut des examens étrangers (gabarit obtenu par courriel, objet « ASR note to reviewer template »). Le RSA est rédigé en **français ou en anglais** et déposé via ESG/REP (eCTD ou non-eCTD). Les examens étrangers disponibles (FDA, EMA ou équivalents) sont fournis en même temps. Les RSA sont conservés sur place ou rendus facilement accessibles. | « Submitting ASR » | À chaque soumission | [S9](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/submitting-annual-summary-reports.html) | confirmé |
| REQ-M2-007 | Contenu minimal de l'analyse critique, selon les cas : mesures réglementaires ; changements à l'information de référence sur l'innocuité ; exposition mondiale et canadienne (intervalle et cumulatif) ; études ; erreurs de médication ; **littérature de la période** ; manque d'efficacité inhabituel ; **signaux ouverts, en cours et clos** ; préoccupations du PGR canadien ; efficacité des mesures d'atténuation ; mésusage, usage hors indication, exposition et surdose ; conclusion sur le changement important ; effets de classe. Volet canadien : RID au Canada, exposition canadienne, date et statut de commercialisation, expérience canadienne et analyses demandées. Ce volet prend la forme d'un résumé autonome ou d'un addenda, et justifie toute action canadienne qui diffère des actions étrangères. Une section qui ne peut être remplie est déclarée et expliquée. | Ligne directrice RS (FDR) | À chaque RSA | [S8](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/preparing-annual-summary-reports-fdr.html) | confirmé |
| REQ-M2-008 | Format : **PBRER (ICH E2C(R2)) encouragé**. Le PSUR, ou un format non standardisé qui couvre le contenu attendu, est accepté. Deux rapports semestriels consécutifs préparés pour une autre autorité peuvent satisfaire l'exigence. Si la lettre de demande impose un format, il faut l'utiliser. Selon GUI-0102 : E2C(R2), E2C(R1) ou format non standard justifié. | Ligne directrice RS ; GUI-0102 | — | [S8](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/preparing-annual-summary-reports-fdr.html), [S25](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M2-009 | Pratique courante : finaliser le RSA dans les **70 jours civils suivant la DLP** (ICH E2C(R2), où la DLP est le jour 0). Le délai est de 90 jours pour une période de plus de 12 mois, sauf si la lettre de Santé Canada fixe un autre délai. | Ligne directrice RS ; ICH E2C(R2) §2.8.3 | 70 j civils (pratique, non réglementaire) | [S8](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/preparing-annual-summary-reports-fdr.html), [S28](https://database.ich.org/sites/default/files/E2C_R2_Guideline.pdf) | confirmé |
| REQ-M2-010 | Après la cessation, les RSA et les avis de changement important se poursuivent **jusqu'à l'expiration du dernier lot vendu**. Un produit **dormant** reste assujetti tant que le DIN n'est pas annulé ou le produit cessé. | Ligne directrice RS (FDR) | — | [S8](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/preparing-annual-summary-reports-fdr.html) | confirmé |
| REQ-M2-011 | **RSSP** (C.01.019) : rapport demandé par écrit par le ministre sur un sujet de préoccupation. Il contient une analyse critique et concise des RID et RIDG, plus les fiches d'observation pertinentes. Délai fixé par le ministre : **au moins 30 jours**, sauf pour établir un risque grave et imminent. Contenu attendu : mesures déjà prises, définition médicale, **stratégie de recherche**, analyse détaillée des cas, erreurs de médication, exposition canadienne et mondiale (patients-années), information de référence, conclusion et mesures prévues. Suivre la stratégie de recherche de la demande, justifier et documenter les exclusions et faire participer un PSQ. | RAD C.01.019 ; ligne directrice RS (IRSR) ; GUI-0102 | Au moins 30 j sauf risque grave et imminent | [S2](https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/page-48.html), [S10](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/issue-related-interim-summary-reports.html), [S25](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M2-012 | Tenir les dossiers des rapports et des fiches visés aux articles C.01.017 à C.01.019 et les conserver **25 ans** après leur création. Selon GUI-0102, cela s'applique aussi aux dossiers sur les signaux. Conserver également le RSSP et toutes les données utilisées pour le compiler. | RAD C.01.020 ; GUI-0102 | 25 ans | [S2](https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/page-48.html), [S25](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M2-013 | Les dossiers doivent être fiables et retraçables, avec piste d'audit, et conservés dans leur format original ou en copie authentique. Ils doivent être accessibles dans un délai raisonnable et fournis dans une langue officielle. Le système est validé, avec contrôle des accès, signatures électroniques uniques et horodatées, et sauvegardes régulières. | GUI-0102 | — | [S25](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M2-014 | La détection des signaux est **continue**. La périodicité choisie est justifiée et documentée, et les méthodes qualitatives et quantitatives sont décrites. | GUI-0102 | Périodicité justifiée | [S25](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M2-015 | L'évaluation suit une stratégie fondée sur le risque. Il faut **dater, signer et documenter** toute justification et toute décision concernant un signal. | GUI-0102 | — | [S25](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M2-016 | Suivre le statut de chaque signal (origine, évaluation, mesures, échéancier des signaux en cours). L'équipe de PV se réunit régulièrement, selon le risque, et communique les résultats aux intervenants concernés. | GUI-0102 | Réunions régulières | [S25](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M2-017 | Le RSA rapporte les signaux nouveaux, en cours et clos de la période (définitions E2C(R2) §3.15 : nouveau, en cours à la DLP, clos réfuté ou devenu risque). Un signal n'équivaut pas à une disproportionnalité statistique : une étape de validation est requise. | Ligne directrice RS ; ICH E2C(R2) | À chaque RSA | [S8](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/preparing-annual-summary-reports-fdr.html), [S28](https://database.ich.org/sites/default/files/E2C_R2_Guideline.pdf) | confirmé |
| REQ-M2-018 | Méthode de référence, non contraignante au Canada. Étapes : détection, validation, analyse et priorisation, évaluation, recommandation. Critères de priorisation : gravité, issue, réversibilité, évitabilité, exposition, populations vulnérables, alternatives, ampleur réglementaire, effet de classe, préoccupation publique. Tenir un système de suivi avec piste d'audit. CIOMS VIII (2010) sert de référence pour la détection quantitative. | EMA GVP IX Rév. 1 ; CIOMS VIII | — | [S31](https://www.ema.europa.eu/en/documents/scientific-guideline/guideline-good-pharmacovigilance-practices-gvp-module-ix-signal-management-rev-1_en.pdf), [S30](https://cioms.ch/working_groups/working-group-viii/) | confirmé (référence) |
| REQ-M2-019 | **Licence croisée** : chaque partie (concédant et titulaire) est responsable de la PV de ses propres DIN. L'entente garantit une communication adéquate, et chaque partie informe l'autre **de façon proactive** des signaux et des stratégies d'atténuation, et met à jour l'étiquette au besoin. | GUI-0102 (ententes) | Proactif | [S24](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/systeme-pharmacovigilance.html) | confirmé |
| REQ-M2-020 | Le **PSQ** (professionnel de la santé qualifié) rédige, examine et approuve les RSA et les RSSP. Il porte les jugements cliniques sur les signaux et l'atténuation, et détermine si une mesure étrangère présente un risque grave pertinent pour le Canada. Une délégation est possible si elle est justifiée et documentée. | GUI-0102 (personnel) | — | [S24](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/systeme-pharmacovigilance.html) | confirmé |
| REQ-M2-021 | **Mesure prise à l'étranger** : fournir au ministre les renseignements sur un **risque grave** de préjudice lié à l'innocuité **au plus tard 72 heures** après les avoir reçus ou en avoir pris connaissance, selon la première éventualité. Trois cas sont visés : communication de risques par une autorité de la partie A, changement d'étiquetage (partie B), rappel, réévaluation, suspension ou révocation (partie C). | RAD C.01.050(2)-(3) ; ligne directrice mesures étrangères | **72 h** | [S3](https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.050.html), [S13](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/demandes-presentations/lignes-directrices/profil-mesures-prises-pays-etrangers/document-reference.html) | confirmé |
| REQ-M2-022 | Surveiller les autorités des parties A, B et C : **22 autorités**, les mêmes dans les trois parties (liste du 1er oct. 2026). Documenter la fréquence des examens, les stratégies et les résultats. Prévoir un processus manuel avec délais pour les autorités sans alerte automatisée. Définir les rôles des partenaires et des tiers par procédure et entente. | GUI-0102 ; liste des autorités | Fréquence documentée | [S25](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html), [S14](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/demandes-presentations/lignes-directrices/aviser-mesures-prises-pays-etrangers/liste-pays.html) | confirmé |
| REQ-M2-023 | Portée pour un **générique** : seules les mesures qui portent sur un risque s'appliquant à nos produits de **même ingrédient actif** ; un effet de classe seulement si le mode d'action est similaire. La mesure doit avoir été **prise**, et non seulement envisagée. Sont exclus : une demande de données, une décision de surveillance de routine et le retrait d'un risque de l'étiquette. Si plusieurs juridictions prennent la même mesure pour le même enjeu, seule la première est déclarée. L'avis reste obligatoire **même si le risque figure déjà dans la monographie canadienne**. Les obligations commencent à l'autorisation de mise en marché, quel que soit le statut commercial. | Ligne directrice mesures étrangères | — | [S13](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/demandes-presentations/lignes-directrices/profil-mesures-prises-pays-etrangers/document-reference.html) | confirmé |
| REQ-M2-024 | **Contenu obligatoire** de l'avis : DAMM et importateur, marques et DIN canadiens, détenteur et pays étrangers, mesure et date, mesures canadiennes et suivi prévu avec calendrier, ou justification scientifique si aucune mesure n'est prévue. **Contenu recommandé** : marque étrangère, lots et péremptions (qualité), preuves, documents. **Voie de dépôt** : formulaire PDF (obtenu par courriel) déposé via ESG/PIR (REP) en eCTD ou non-eCTD, sans lettre d'accompagnement. Pour les BPF, la qualité ou un rappel : formulaire en ligne. En cas de panne technique : courriel dans les 72 h, suivi **sans délai** d'un dépôt ESG. Conserver les accusés. | Ligne directrice mesures étrangères | Dans les 72 h | [S13](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/demandes-presentations/lignes-directrices/profil-mesures-prises-pays-etrangers/document-reference.html) | confirmé |
| REQ-M2-025 | Si la décision sur les mesures de suivi n'est pas prise dans les 72 h, l'avis est transmis quand même, avec la mention « décision à venir ». Les mesures prévues sont transmises ensuite par formulaire, sauf si elles ont été communiquées autrement. Aucun suivi n'est exigé pour les BPF ou la qualité (les avis C.01A.013 et C.01.051 restent requis). | Ligne directrice mesures étrangères | Suivi : pas de délai fixé (**à confirmer**) | [S13](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/demandes-presentations/lignes-directrices/profil-mesures-prises-pays-etrangers/document-reference.html) | confirmé |
| REQ-M2-026 | Un seul avis peut satisfaire à la fois C.01.050 et l'exigence de changement important (dans les 72 h). Un avis consolidé avec un avis C.01A.013 est possible, en respectant le délai le plus strict. | Ligne directrice mesures étrangères ; ligne directrice RS | 72 h | [S13](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/demandes-presentations/lignes-directrices/profil-mesures-prises-pays-etrangers/document-reference.html), [S8](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/preparing-annual-summary-reports-fdr.html) | confirmé |
| REQ-M2-027 | **PGR (régime général)** : le besoin est déterminé produit par produit, et Santé Canada peut demander un PGR à tout moment. Un générique dont le produit de référence a des mesures additionnelles doit déposer un PGR. Pour une **présentation administrative**, les éléments du PGR antérieur continuent de s'appliquer. Formats acceptés : PGR UE ou équivalent, plus un **addenda canadien (ACS)** si un PGR de référence est utilisé. Le résumé est fourni en FR et EN, et la note au réviseur va en module 1.3.8.2. Mettre le PGR à jour dès que possible si les risques changent. Dépôt au BSPI via **CESG/REP**. Réponses aux demandes de clarification : 15 à 30 j civils. | Ligne directrice PGR (en vigueur le 1er juill. 2025) | Clarification : 15 à 30 j | [S16](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/guidance-submission-risk-management-plans-policy-overview.html), [S17](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/guidance-submission-risk-management-plans-policy-overview/when-provide.html), [S18](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/guidance-submission-risk-management-plans-policy-overview/preparing-submitting.html) | confirmé |
| REQ-M2-028 | Mettre en œuvre les mesures d'un PGR accepté selon son échéancier et suivre leur avancement. Les propositions de mise à jour du PGR figurent dans le RSA. Si le PGR est insuffisant, le ministre peut utiliser C.01.013 et les articles 21.2, 21.31 et 21.32 de la LAD. | Ligne directrice PGR ; GUI-0102 | Selon le PGR | [S18](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/guidance-submission-risk-management-plans-policy-overview/preparing-submitting.html), [S25](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M2-029 | Les dispositions « agiles » sur les PGR (norme C.01.701) entrent en vigueur le **1er avril 2027**. Les PGR acceptés avant cette date deviennent des « PGR existants » soumis aux règles de mise à jour. | Avis du 18 déc. 2024 (modifié le 19 nov. 2026) | 1er avr. 2027 | [S19](https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/new-agile-regulatory-provisions-updated-guidance-document-submitting-risk-management-plans-notice.html) | confirmé (date) ; texte de C.01.701 **à confirmer** |
| REQ-M2-030 | **Opioïdes de la partie B** (buprénorphine, méthadone, tapentadol, oxycodone, hydromorphone) : le ministre peut assortir le DIN de conditions exécutoires (C.01.014.21 ; LAD 21.7). Le **CSO-tRMP** est dû dans les **90 j civils** suivant la lettre de conditions, après une consultation de 90 j sur l'avis de conditions proposées. Il comprend 4 sections et exige des données canadiennes (un addenda canadien à un PGR UE n'est pas accepté). Il est **révisé chaque année**, en coordination avec le RSA. Études : PASS rétrospective terminée en 24 mois avec rapport final à 30 mois ; PASS prospective avec rapport final dans les 48 mois ; rapports annuels du système multisurveillance dès 12 mois. Un plan peut couvrir plusieurs produits de même ingrédient, et les génériques sont inclus dans l'étude rétrospective. Les produits administrés uniquement sous la supervision d'un professionnel de la santé n'exigent pas de CSO-tRMP. | RAD C.01.014.21 ; LAD 21.7 ; ligne directrice CSO-tRMP (2018, modifiée en 2020) ; Liste des opioïdes | 90 j ; annuel ; 24, 30 et 48 mois | [S5](https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.014.21.html), [S20](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/submission-targeted-rm-plans-commitments-prescription-opioid-containing-products-guidance-industry/document.html), [S22](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/rapports-publications/medeffet-canada/liste-opioides.html) | confirmé ; fusion annoncée pour l'automne 2026 dans la ligne directrice PGR consolidée **à confirmer** ([S19](https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/new-agile-regulatory-provisions-updated-guidance-document-submitting-risk-management-plans-notice.html), [S21](https://www.canada.ca/en/health-canada/programs/consultation-proposed-agile-regulations-guidance-licensing-drugs-medical-devices/submitting-risk-management-plans/opioid-products.html)) |
| REQ-M2-031 | **Loi de Vanessa** : le ministre peut ordonner de fournir des renseignements en cas de risque grave (21.1), de modifier l'étiquette ou l'emballage (21.2), de rappeler un produit (21.3, géré par M4), d'effectuer une **évaluation** (21.31 ; conditions à C.01.052 : changement sensible des bénéfices ou des risques) ou de mener des **essais, études ou une surveillance** (21.32 ; C.01.053). La Loi ne fixe aucun délai : c'est l'ordre qui le fixe. Après une évaluation, le ministre publie un résumé. | LAD 21.1 à 21.32 ; RAD C.01.052 et C.01.053 | Délai fixé par l'ordre | [S6](https://laws-lois.justice.gc.ca/fra/lois/F-27/page-3.html), [S4](https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.052.html) | confirmé ; texte de C.01.053 **à confirmer** |
| REQ-M2-032 | **Communication sur les risques (CRPS)** : le DAMM rédige, Santé Canada examine et approuve, et le gabarit normalisé est obligatoire. Ne pas utiliser le gabarit CRPS pour une communication non approuvée. Le DAMM traduit et diffuse la version bilingue, puis fournit les copies signées. Échéanciers : standard 20 à 25 jours ouvrables, accéléré 2 à 10 jours ouvrables, urgent moins de 48 h. **Rapport de diffusion dans les 14 jours** (groupes, date, méthodes, nombre de destinataires). L'évaluation de l'efficacité est encouragée. Correspondance : riskcommunications-communicationdesrisques@hc-sc.gc.ca. | Ligne directrice CRPS (2022) | 14 j (rapport de diffusion) | [S26](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/guidance-market-authorization-holders-on-issuing-health-product-risk-communications/timelines.html), [S27](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/guidance-market-authorization-holders-on-issuing-health-product-risk-communications/roles-responsibilities-process.html) | confirmé |
| REQ-M2-033 | Mettre à jour l'étiquette pour refléter l'information scientifique actuelle. Suivre les mises à jour en attente, soumises, approuvées et mises en œuvre, et soumettre rapidement, avec les affaires réglementaires, les mises à jour liées à l'innocuité. | GUI-0102 (C.08.003) | — | [S25](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html) | confirmé |
| REQ-M2-034 | Exposition : présenter l'intervalle et le cumulatif. La mesure préférée est le **nombre de patients** ; les unités vendues ne servent que si aucune autre mesure n'existe (la DDD est possible). Décrire la méthode et ses limites, la garder constante d'un rapport à l'autre et décrire tout changement. | ICH E2C(R2) §3.5 | À chaque rapport | [S28](https://database.ich.org/sites/default/files/E2C_R2_Guideline.pdf) | confirmé |
| REQ-M2-035 | La sous-traitance est permise (tenue des dossiers, PV, préparation ou soumission des RSA), mais le titulaire reste responsable du respect des délais. Les tiers sont couverts par le programme d'audit. | « Submitting ASR » ; GUI-0102 | — | [S9](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/submitting-annual-summary-reports.html), [S24](https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/systeme-pharmacovigilance.html) | confirmé |
| REQ-M2-036 | PGR, plan de PV et spécification de sécurité selon ICH E2E : risques identifiés importants, risques potentiels importants, renseignements manquants, plan d'action avec jalons. | ICH E2E (2004) | — | [S29](https://database.ich.org/sites/default/files/E2E_Guideline.pdf) | confirmé |

**Conséquences de conception pour Biomed :**

1. Les RSA sont **préparés et conservés chaque année**, mais **jamais soumis d'office**. Le bouton « Soumettre » n'est actif que si une demande (`M2HcRequest`) ou une condition de DIN est liée (REQ-M2-005).
2. Opioïdes de la partie B : Bio-Buprénorphine/naloxone, Bio-Méthadone, Bio-Tapentadol, Bio-Oxycodone et Bio-Hydromorphone inj. Pour Bio-Hydromorphone inj., l'exemption « administré sous supervision » est **à confirmer**.
3. Les DIN Bio- sont obtenus par présentation administrative : les éléments du PGR du concédant s'appliquent (REQ-M2-027). L'entente de PV avec le concédant doit prévoir l'échange proactif des signaux, des mesures étrangères et des PBRER (REQ-M2-019).

---

## 3. Processus métier

### 3.1 Rapport de synthèse annuel (RSA)

1. **Référentiel.** Le `pv_specialist` saisit l'IBD de la substance (source : concédant, EURD ou manuelle, avec preuve). Le système lit la date de première vente au Canada (`ProductPresentation.market_date`, la plus ancienne des DIN visés).
2. **Calendrier.** Le système propose un `M2ReportingSchedule` : périmètre substance et DIN, période de 12 mois, DLP à l'anniversaire de l'IBD. La première période va de la première vente à la première DLP qui suit, sans jamais dépasser 12 mois. Le contrôle « aucun écart » est bloquant. Le `pv_head` approuve par signature `approved`.
3. **Création automatique.** Le worker crée chaque `M2PeriodicReport` (statut `scheduled`) un an à l'avance et planifie `M2_HC_ASR_DLP` et `M2_HC_ASR_FINALIZE_70D`.
4. **Gel à la DLP.** À la DLP, le statut passe à `data_locked` et le système enregistre l'horodatage de gel. Les données de M1 dont la date de réception (`received_at`) est postérieure à la DLP sont exclues.
5. **Compilation** (statut `compiled`). Le système capture un instantané haché (`M2CompilationSnapshot`) qui contient :
   - les tabulations intervalle et cumulatives par SOC et PT, gravité, caractère attendu, pays (Canada ou étranger) et source, issues fatales et situations particulières, tirées de M1 ;
   - les jeux d'exposition validés ;
   - la synthèse de la littérature de la période, tirée de M3 ;
   - les signaux ouverts, en cours et clos ;
   - les mesures étrangères, les avis de changement important et l'état du PGR.
6. **Rédaction** (statut `drafting`). Le système génère le document à partir du gabarit `TPL-M2-ASR-CA` : sections PBRER 1 à 20 et annexe régionale canadienne, avec champs fusionnés. Les sections sans données sont pré-remplies avec la mention « Aucune donnée pour la période ; justification : … » (REQ-M2-007).
7. **Conclusion sur le changement important** (champ obligatoire avant la revue). Si la conclusion est `significant_change`, un `M2SignificantChangeNotice` est créé immédiatement (processus 3.4), **sans attendre la fin du RSA**.
8. **Revue et approbation** (statut `in_review`). Signatures dans l'ordre : `authored` (`pv_specialist`), `reviewed` (`medical_reviewer`, PSQ), `approved` (`pv_head`, PSQ). La version est verrouillée (WORM), le statut passe à `final` et la règle `M2_RETENTION_25Y` s'applique.
9. **Soumission sur demande.** Le rapport est lié à une `M2HcRequest` de type `asr_request`. Le système génère la note au réviseur, joint les examens étrangers, puis le `regulatory_affairs` crée la soumission M6 (CESG, autorité `HC_MHPD`, DC-M2-01 acceptée). Statuts : `submission_pending`, `submitted`, puis `acknowledged` à l'accusé M6.

### 3.2 Demandes de Santé Canada (compte à rebours)

1. Enregistrement : type, base légale, lettre PDF, date de la lettre, **date et heure de réception** (jour 0), périmètre, format exigé et date d'échéance indiquée dans la lettre.
2. Si la lettre ne donne pas de date, le système applique l'échéance provisoire prudente `m2.hcRequest.provisionalDays` (30 j, **à confirmer**) et crée une tâche « obtenir la date auprès de Santé Canada ».
3. Pour un RSSP dont l'échéance tombe à moins de 30 j sans mention de risque grave et imminent, le système avertit l'utilisateur et propose de répondre à la lettre (occasion de se faire entendre, C.01.019(3)).
4. Le rapport existant est lié (RSA) ou un nouveau rapport `irsr` est créé (gabarit `TPL-M2-IRSR-CA`). Le système produit ensuite le livrable, le fait signer, le soumet via M6 et clôt la demande.

### 3.3 Signaux

1. **Sources** : exécutions de détection planifiées sur les données de M1, candidats issus de M3 (littérature), mesures étrangères, communications du concédant ou d'un partenaire, communications de Santé Canada, plaintes qualité avec issue clinique (M4) et saisie manuelle.
2. **Détection** (`detected`). Le système crée le signal avec un numéro `BIO-SIG-AAAA-NNNN`, un terme MedDRA et sa version, et ses références de source.
3. **Validation** (`in_validation`, puis `validated` ou `not_validated`). Le PSQ vérifie si le signal est déjà connu (information de référence ou PGR), la force de la preuve et la pertinence clinique. La décision est datée et signée, avec une justification obligatoire (REQ-M2-015).
4. **Priorisation.** Le PSQ remplit une grille de critères (GVP IX) ; le système calcule un score et une priorité `high`, `medium` ou `low` modifiable avec justification. Les priorités `high`, les signaux visant les opioïdes ou les stimulants (`qp_rsd` informé) et les signaux marqués « enjeu émergent » sont évalués immédiatement.
5. **Évaluation** (`in_assessment`, puis `assessed`). Le rapport d'évaluation est rédigé avec `TPL-M2-SIG-ASSESS` (série de cas, exposition, littérature, plausibilité, effets de classe). Conclusion : `refuted`, `identified_risk`, `potential_risk`, `missing_information`, `lack_of_efficacy` ou `no_new_information`.
6. **Décision et actions** (`action_in_progress`). Actions possibles : surveillance renforcée, mise à jour de l'étiquette (lien M5), mise à jour du PGR, CRPS, avis de changement important, étude, information au concédant (obligatoire si le produit est sous licence croisée, REQ-M2-019).
7. **Communication.** Le système produit un compte rendu aux intervenants (`pv_head`, `regulatory_affairs`, `qa`, `qp_rsd` si substance désignée, concédant) et l'inscrit à l'ordre du jour de la réunion d'innocuité suivante.
8. **Clôture** (`closed`), signée par le `pv_head`. Une réouverture est possible si une information nouvelle importante survient (E2C(R2) : le signal redevient « nouveau »).

### 3.4 Avis de changement important

1. **Jour 0** : horodatage de la conclusion, qu'elle vienne d'un RSA, d'un signal ou d'une mesure étrangère.
2. Le système crée l'avis à partir de `TPL-M2-SIGCHANGE` : description de l'enjeu émergent, fondement de la conclusion, impact clinique, évaluations canadiennes, mesures et calendrier.
3. Le PSQ approuve et le `pv_head` signe. Le dépôt se fait via M6 (ESG/REP), **sans le RSA**.
4. Si l'avis vient d'une mesure étrangère, le système propose un **avis combiné** dans les 72 h (REQ-M2-026).

### 3.5 Mesures prises à l'étranger (72 h)

1. **Veille.** Pour chacune des 22 autorités, un connecteur (RSS, API ou courriel) ou une revue manuelle planifiée (`M2ForeignWatchRun` et `SearchRecord`, source `foreign_authority`) produit des éléments filtrés par les ingrédients actifs Biomed. Le système enregistre aussi les alertes reçues du concédant, des partenaires ou par courriel.
2. **Heure 0** (`awarenessAt`) : premier moment où Biomed, ou un tiers agissant pour elle selon l'entente (**à confirmer**), a reçu l'information ou en a pris connaissance. Une fois l'élément créé, ce champ ne peut être modifié qu'avec justification et audit.
3. **Triage** (`pv_specialist`, cible interne 4 h ouvrables, **à confirmer**) : autorité listée, partie, type de mesure, ingrédient identique, mesure prise ou seulement envisagée, première juridiction pour cet enjeu. Une mesure hors portée exige un motif choisi dans une liste fermée, une justification et la contre-signature du PSQ.
4. **Évaluation par le PSQ** : risque grave ? lié à l'innocuité ? pertinent pour le Canada ? La mesure est-elle aussi un changement important ?
5. **Avis.** Le système génère le contenu du formulaire (`TPL-M2-FOREIGN`), avec les DIN canadiens touchés et les mesures canadiennes, ou la mention « décision à venir ».
6. **Signature et dépôt** via M6. Le canal dépend du type d'enjeu : formulaire ESG pour l'innocuité, formulaire en ligne pour les BPF ou la qualité (M4 est avisé), ou courriel de secours suivi d'un dépôt ESG sans délai.
7. **Suivi.** Si la décision était à venir, une tâche de suivi est créée, puis un formulaire de suivi est déposé. Un signal est créé ou lié si nécessaire.

### 3.6 Plans de gestion des risques

1. **Création** : type et fondement (demande de Santé Canada, générique dont la référence a des mesures additionnelles, reprise lors d'une présentation administrative, conditions de DIN, démarche volontaire).
2. **Documents** : PGR de référence (concédant) en pièce jointe, ACS, résumé FR et EN, note au réviseur, et pour un CSO-tRMP les 4 sections obligatoires.
3. **Préoccupations** : risques identifiés importants, risques potentiels importants et renseignements manquants, liés aux signaux.
4. **Engagements** : activités de PV et d'atténuation, études et jalons, chacun avec une règle d'échéance.
5. **Cycle** : revue, approbation, soumission M6 (CESG, BSPI), clarifications (15 à 30 j), acceptation, mise à jour annuelle (CSO-tRMP) ou lorsque les risques changent.

### 3.7 Communications sur les risques (CRPS)

1. Le besoin est convenu avec Santé Canada (jour 0) et la priorité fixée (standard, accéléré ou urgent). L'échéancier est calculé automatiquement selon le tableau de S26.
2. Étapes : brouillon (gabarit CRPS de Santé Canada en filigrane « ÉBAUCHE », avec date et version), soumission, révisions, approbation, traduction, vérification par Santé Canada, copies signées, diffusion (liste ciblée), **rapport de diffusion à 14 j**, évaluation de l'efficacité (facultative) et clôture.

### 3.8 Machines à états

**RSA et RSSP (`M2PeriodicReport`)**

| État | Événement | État suivant | Rôle autorisé | Contrôle |
|---|---|---|---|---|
| scheduled | DLP atteinte (worker) | data_locked | système | date ≥ DLP ; aucune autre période ouverte qui chevauche |
| data_locked | compilation réussie | compiled | pv_specialist / système | instantané haché ; jeu d'exposition validé, ou mention « non disponible » justifiée |
| compiled | création du document | drafting | pv_specialist | gabarit en vigueur ; version MedDRA enregistrée |
| drafting | soumission en revue | in_review | pv_specialist | conclusion sur le changement important renseignée ; sections vides justifiées ; signature `authored` |
| in_review | révision demandée | drafting | medical_reviewer, pv_head | commentaire obligatoire |
| in_review | signatures `reviewed` et `approved` | final | medical_reviewer, puis pv_head | signataires PSQ ; version verrouillée |
| final | liaison à une demande | submission_pending | regulatory_affairs, pv_head | `M2HcRequest` ouverte, ou condition de DIN |
| submission_pending | envoi M6 | submitted | regulatory_affairs | note au réviseur signée ; examens étrangers joints ou absence justifiée |
| submitted | accusé M6 | acknowledged | système | accusé conservé |
| scheduled, data_locked, compiled | DIN annulé et dernier lot expiré | cancelled | pv_head | justification ; aucun rapport dû |

**Signal (`M2Signal`)**

```mermaid
stateDiagram-v2
  [*] --> detected
  detected --> in_validation : prise en charge (pv_specialist)
  in_validation --> not_validated : décision PSQ signée + justification
  in_validation --> validated : décision PSQ signée + priorité
  validated --> in_assessment : affectation évaluateur
  in_assessment --> assessed : rapport d'évaluation signé (PSQ)
  assessed --> action_in_progress : décision pv_head (actions créées)
  assessed --> closed : décision « aucune action » signée
  action_in_progress --> closed : toutes actions complétées/annulées (justif.)
  not_validated --> [*]
  closed --> in_assessment : réouverture (information nouvelle importante)
```

| État | Événement | État suivant | Rôle | Contrôle |
|---|---|---|---|---|
| detected | prise en charge | in_validation | pv_specialist, medical_reviewer | substance et terme MedDRA obligatoires |
| in_validation | décision de validation | validated / not_validated | medical_reviewer, pv_head (PSQ) | justification ; e-sign `reviewed` ; horodatage |
| validated | affectation | in_assessment | pv_head | priorité renseignée ; échéance d'évaluation créée |
| in_assessment | rapport signé | assessed | medical_reviewer, pv_head | document `TPL-M2-SIG-ASSESS` signé ; conclusion |
| assessed | décision | action_in_progress / closed | pv_head | e-sign `approved` ; action « informer le concédant » obligatoire si licence croisée |
| action_in_progress | actions terminées | closed | pv_head | aucune action `planned` ou `in_progress` |
| closed | réouverture | in_assessment | pv_head, medical_reviewer | motif ; lien vers l'information nouvelle |

**Mesure étrangère (`M2ForeignAction`)**

```mermaid
stateDiagram-v2
  [*] --> detected
  detected --> triaged : triage (pv_specialist)
  triaged --> not_applicable : hors portée (motif + contre-signature PSQ)
  triaged --> assessing : en portée / incertain
  assessing --> not_applicable : PSQ : pas de risque grave lié à l'innocuité
  assessing --> notice_drafting : PSQ : risque grave
  notice_drafting --> notice_approved : e-sign approved (pv_head)
  notice_approved --> submitted : dépôt M6 (ou courriel de secours)
  submitted --> follow_up_pending : décision de suivi « à venir »
  submitted --> closed : aucune suite
  follow_up_pending --> closed : formulaire de suivi soumis
```

| État | Événement | État suivant | Rôle | Contrôle |
|---|---|---|---|---|
| detected | triage | triaged | pv_specialist | autorité, partie, type, substance et `awarenessAt` obligatoires |
| triaged | hors portée | not_applicable | pv_specialist + medical_reviewer ou pv_head | motif d'exclusion de la liste fermée ; contre-signature PSQ |
| assessing | risque grave confirmé | notice_drafting | medical_reviewer, pv_head | DIN canadiens touchés renseignés |
| notice_drafting | approbation | notice_approved | pv_head | champs obligatoires de REQ-M2-024 présents |
| notice_approved | dépôt | submitted | regulatory_affairs, pv_head | `submitted_at` ≤ `awarenessAt` + 72 h, sinon justification de retard obligatoire |
| submitted | suivi à venir | follow_up_pending | pv_head | tâche de suivi créée |

**PGR (`M2RiskManagementPlan`)** : `draft`, `in_review`, `approved_internal`, `submitted`, `under_hc_review` (puis `clarification_requested` et retour à `under_hc_review`), `accepted`, `update_required`, retour à `draft` pour une nouvelle version, puis `superseded`. Chaque transition vers `approved_internal` exige l'e-sign `approved` du `pv_head`.

**CRPS (`M2RiskCommunication`)** : `proposed`, `drafting`, `submitted_to_hc`, `hc_revisions` (retour à `submitted_to_hc`), `hc_approved`, `translating`, `translation_verified`, `signed`, `disseminated`, `distribution_reported`, `closed`.

**Demande de Santé Canada (`M2HcRequest`)** : `received`, `scoping` (commentaires sur la période ou les données), `due_date_set`, `in_progress`, `ready_to_submit`, `submitted`, `closed`.

---

## 4. Rôles et permissions

Légende : **C** créer ou modifier ; **V** voir ; **S** signer ou approuver ; **T** transmettre ; — aucun accès. PSQ = utilisateurs ayant `medical_reviewer` ou `pv_head` (liste configurable `m2.qhpRoles`).

| Action | admin_system | pv_head | pv_specialist | medical_reviewer | regulatory_affairs | qa | qp_rsd | read_only_auditor |
|---|---|---|---|---|---|---|---|---|
| Dates de référence et calendriers | V | C, S | C | V | V | V | — | V |
| Jeux d'exposition (import, validation) | — | S | C | V | C | V | — | V |
| Compilation et rédaction RSA/RSSP | — | C | C | C | V | V | — | V |
| Revue RSA/RSSP (`reviewed`) | — | S | — | S | — | V | — | V |
| Approbation RSA/RSSP (`approved`) | — | S | — | — | — | V | — | V |
| Demandes de Santé Canada | — | C | C | V | C | V | V | V |
| Soumission via M6 | — | T | — | — | T | V | — | V |
| Créer un signal | — | C | C | C | V | V | C (substances désignées) | V |
| Valider ou évaluer un signal (PSQ) | — | S | — | S | V | V | V | V |
| Décider ou clore un signal | — | S | — | — | V | V | V | V |
| Réunion d'innocuité | — | C | C | C | V | V | V | V |
| Autorités étrangères (paramétrage) | C (technique) | C | V | V | V | V | — | V |
| Triage d'une mesure étrangère | — | C | C | C | V | V | V | V |
| Évaluation PSQ d'une mesure étrangère | — | S | — | S | V | V | V | V |
| Signer et soumettre un avis (72 h, changement important) | — | S, T | — | — | T | V | V | V |
| PGR (rédiger) | — | C | C | C | C | V | V | V |
| PGR (approuver, soumettre) | — | S | — | — | T | V | — | V |
| Engagements PGR (mise à jour) | — | C | C | C | C | V | V | V |
| CRPS (rédiger, diffuser) | — | C, S | C | C | C, T | V | V | V |
| Tableaux de bord et indicateurs | V | V | V | V | V | V | V | V |
| Journal d'audit M2 | V | V | — | — | — | V | — | V |
| Paquet d'inspection (export) | — | C | — | — | — | C | — | V |

Règles :

- La séparation des tâches est **bloquante** : un même utilisateur ne peut pas signer `authored` et `approved` sur la même version.
- `admin_system` n'a aucun accès en écriture aux données réglementées.
- `read_only_auditor` voit tout, sauf les champs PII (M2 n'en stocke aucun, voir §5).

---

## 5. Modèle de données du module

Fichier : `packages/db/schema/m2.prisma` (propriété de M2). Conventions :

- `id` est un UUID v7 généré par l'application (`@id @db.Uuid`).
- Les champs camelCase sont mappés en snake_case par `@map`, et les tables en `m2_*` par `@@map` (les `@map` de champ sont omis ci-dessous pour la lisibilité).
- Les horodatages sont en `timestamptz` (UTC).
- Les **références aux entités communes** (`Substance`, `Product`, `ProductPresentation`, `Document`, `DocumentVersion`, `Deadline`, `Submission`, `Attachment`, `Partner`, `User`, `SearchRecord`, `Signature`) sont des colonnes scalaires `…Id`. Leurs clés étrangères SQL sont ajoutées dans la migration, sans champ de relation Prisma vers `core.prisma` pour ne pas modifier le fichier de M0 (**à valider avec M0**).
- La suppression est logique (`deletedAt`, `deletedReason`) pour tous les modèles.

**PII : aucune.** M2 ne stocke ni nom, ni initiales, ni date de naissance, ni coordonnées de patient ou de déclarant. Les listings de cas ne contiennent que l'identifiant M1, l'âge, le sexe, le pays et les termes MedDRA. Un test CI vérifie qu'aucun champ PII de M1 n'est lu par M2.

```prisma
// ===== Énumérations =====
enum M2IbdSource { licensor eurd manual }
enum M2ScheduleAnchor { ibd eurd canadian_authorization first_sale custom }
enum M2ReportType { asr irsr }
enum M2ReportFormat { pbrer psur non_standard semiannual_pair licensor_pbrer_with_ca_addendum }
enum M2ReportStatus { scheduled data_locked compiled drafting in_review final submission_pending submitted acknowledged cancelled }
enum M2SigChangeConclusion { pending none significant_change }
enum M2HcRequestType { asr_request case_report_forms_request irsr_request vanessa_21_1_information vanessa_21_2_label vanessa_21_31_assessment vanessa_21_32_study rmp_request rmp_clarification hprc_request other }
enum M2HcRequestStatus { received scoping due_date_set in_progress ready_to_submit submitted closed }
enum M2ExposureSource { erp_sales third_party_logistics licensor market_data manual }
enum M2ExposureMethod { patients patient_years_from_ddd prescriptions units_only }
enum M2SignalSource { aggregate_detection icsr_case_series literature foreign_action licensor_partner hc_communication canada_vigilance quality_complaint clinical_study other }
enum M2SignalStatus { detected in_validation not_validated validated in_assessment assessed action_in_progress closed }
enum M2SignalConclusion { refuted identified_risk potential_risk missing_information lack_of_efficacy no_new_information }
enum M2Priority { high medium low }
enum M2ActionType { enhanced_monitoring label_update rmp_update hprc significant_change_notice study licensor_communication foreign_regulator_info other }
enum M2ActionStatus { planned in_progress completed cancelled }
enum M2DetectionMethod { case_count_threshold interval_rate_change designated_medical_event special_situation_review disproportionality_prr disproportionality_ror manual_case_review }
enum M2ForeignPart { A B C }
enum M2WatchMethod { rss api email_alert manual_web_review }
enum M2ForeignActionType { risk_communication label_change recall reassessment suspension revocation }
enum M2AwarenessSource { watch_run licensor partner email hc other }
enum M2Applicability { pending in_scope out_of_scope }
enum M2OutOfScopeReason { different_active_ingredient class_effect_different_moa not_serious_risk not_safety_related action_under_consideration data_request_only routine_surveillance risk_removed_from_label same_issue_already_notified authority_not_listed other }
enum M2ForeignChannel { esg_form online_form_gmp_quality email_fallback_then_esg }
enum M2ForeignStatus { detected triaged not_applicable assessing notice_drafting notice_approved submitted follow_up_pending closed }
enum M2NoticeOrigin { asr signal foreign_action other }
enum M2NoticeStatus { draft in_review signed submitted acknowledged }
enum M2RmpType { standard licensor_reference_with_csa cso_trmp joint_cso_trmp }
enum M2RmpBasis { hc_request generic_reference_additional_measures administrative_submission_carryover din_terms_conditions voluntary }
enum M2RmpStatus { draft in_review approved_internal submitted under_hc_review clarification_requested accepted update_required superseded withdrawn }
enum M2ConcernCategory { important_identified_risk important_potential_risk missing_information }
enum M2CommitmentKind { routine_pv additional_pv routine_rmm additional_rmm retrospective_pass prospective_pass multi_surveillance_report effectiveness_evaluation annual_update other }
enum M2CommitmentStatus { planned in_progress completed overdue waived }
enum M2RiskCommType { hprc_hcp hprc_public company_communication }
enum M2RiskCommPriority { standard expedited urgent }
enum M2RiskCommStatus { proposed drafting submitted_to_hc hc_revisions hc_approved translating translation_verified signed disseminated distribution_reported closed }

// ===== Référentiels et calendrier =====
model M2ReferenceDate {
  id                 String      @id @db.Uuid
  substanceId        String      @unique @db.Uuid            // → Substance
  ibd                DateTime?   @db.Date                    // date de naissance internationale
  ibdSource          M2IbdSource?
  eurdDlpFrequencyMonths Int?                                // si EURD
  evidenceAttachmentId String?   @db.Uuid                    // → Attachment (preuve IBD/EURD)
  canadianAuthorizationDate DateTime? @db.Date               // repli (à confirmer)
  notes              String?
  createdAt          DateTime    @default(now()) @db.Timestamptz
  updatedAt          DateTime    @updatedAt @db.Timestamptz
  deletedAt          DateTime?   @db.Timestamptz
  deletedReason      String?
  @@map("m2_reference_date")
}

model M2ReportingSchedule {
  id                 String      @id @db.Uuid
  substanceId        String      @db.Uuid                    // → Substance
  productIds         String[]    @db.Uuid                    // → Product
  presentationIds    String[]    @db.Uuid                    // → ProductPresentation (DIN couverts)
  anchor             M2ScheduleAnchor
  anchorDate         DateTime    @db.Date                    // ex. IBD
  periodMonths       Int         @default(12)                // 12 ; 6 si « semiannual_pair »
  firstPeriodStart   DateTime    @db.Date                    // = 1re vente au Canada
  defaultFormat      M2ReportFormat @default(pbrer)
  contractedPartnerId String?    @db.Uuid                    // → Partner (préparation déléguée)
  justification      String?                                 // obligatoire si anchor ≠ ibd
  approvedDocumentVersionId String? @db.Uuid                 // → DocumentVersion signée
  active             Boolean     @default(true)
  createdAt          DateTime    @default(now()) @db.Timestamptz
  updatedAt          DateTime    @updatedAt @db.Timestamptz
  deletedAt          DateTime?   @db.Timestamptz
  deletedReason      String?
  reports            M2PeriodicReport[]
  @@index([substanceId])
  @@map("m2_reporting_schedule")
}

model M2ExposureDataset {
  id                 String      @id @db.Uuid
  substanceId        String      @db.Uuid
  presentationIds    String[]    @db.Uuid
  periodStart        DateTime    @db.Date
  periodEnd          DateTime    @db.Date
  region             String      @db.VarChar(8)              // "CA" | "WW" | ISO 3166
  source             M2ExposureSource
  method             M2ExposureMethod
  unitsSold          Decimal?    @db.Decimal(18, 3)          // unités posologiques
  dddValue           Decimal?    @db.Decimal(12, 4)          // DDD OMS
  dddUnit            String?     @db.VarChar(16)             // mg, µg...
  strengthPerUnit    Decimal?    @db.Decimal(12, 4)
  patientYears       Decimal?    @db.Decimal(18, 3)
  patients           Int?
  prescriptions      Int?
  assumptions        String                                  // méthode et limites (REQ-M2-034)
  sourceAttachmentId String      @db.Uuid                    // → Attachment (CSV importé, haché)
  validatedById      String?     @db.Uuid
  validatedAt        DateTime?   @db.Timestamptz
  createdAt          DateTime    @default(now()) @db.Timestamptz
  deletedAt          DateTime?   @db.Timestamptz
  deletedReason      String?
  @@index([substanceId, periodStart, periodEnd])
  @@map("m2_exposure_dataset")
}

// ===== Rapports =====
model M2PeriodicReport {
  id                 String      @id @db.Uuid
  number             String      @unique                     // BIO-ASR-2027-0001 | BIO-IRSR-2027-0001
  type               M2ReportType
  scheduleId         String?     @db.Uuid
  schedule           M2ReportingSchedule? @relation(fields: [scheduleId], references: [id])
  substanceId        String      @db.Uuid
  presentationIds    String[]    @db.Uuid
  format             M2ReportFormat
  periodStart        DateTime    @db.Date
  periodEnd          DateTime    @db.Date                    // = DLP
  dataLockedAt       DateTime?   @db.Timestamptz
  status             M2ReportStatus @default(scheduled)
  documentId         String?     @db.Uuid                    // → Document (TipTap)
  finalVersionId     String?     @db.Uuid                    // → DocumentVersion signée
  noteToReviewerVersionId String? @db.Uuid                   // → DocumentVersion
  rsiDocumentVersionId String?   @db.Uuid                    // info de référence (monographie) en vigueur au début
  licensorPbrerAttachmentId String? @db.Uuid                 // → Attachment
  foreignReviewAttachmentIds String[] @db.Uuid               // examens FDA/EMA (REQ-M2-006)
  sigChangeConclusion M2SigChangeConclusion @default(pending)
  sigChangeRationale String?
  language           String      @db.VarChar(2)              // "fr" | "en"
  hcRequestId        String?     @db.Uuid
  hcRequest          M2HcRequest? @relation(fields: [hcRequestId], references: [id])
  submissionId       String?     @db.Uuid                    // → Submission (M6)
  retentionUntil     DateTime?   @db.Date                    // création + 25 ans
  createdAt          DateTime    @default(now()) @db.Timestamptz
  updatedAt          DateTime    @updatedAt @db.Timestamptz
  deletedAt          DateTime?   @db.Timestamptz
  deletedReason      String?
  snapshots          M2CompilationSnapshot[]
  @@unique([scheduleId, periodStart])
  @@index([substanceId, periodEnd])
  @@map("m2_periodic_report")
}

model M2CompilationSnapshot {
  id                 String      @id @db.Uuid
  reportId           String      @db.Uuid
  report             M2PeriodicReport @relation(fields: [reportId], references: [id])
  createdAt          DateTime    @default(now()) @db.Timestamptz
  createdById        String      @db.Uuid
  m1Query            Json                                    // filtres exacts envoyés à M1
  m1CaseIds          String[]    @db.Uuid                    // cas inclus (aucune PII)
  intervalCaseCount  Int
  cumulativeCaseCount Int
  tabulations        Json                                    // SOC/PT × gravité × attendu × pays × source
  specialSituations  Json                                    // erreurs, surdoses, mésusage, grossesse, manque d'efficacité
  exposureDatasetIds String[]    @db.Uuid
  literatureSummary  Json                                    // fourni par M3
  signalsSummary     Json                                    // nouveaux / en cours / clos
  foreignActionsSummary Json
  rmpSummary         Json?
  meddraVersion      String      @db.VarChar(8)
  sha256             String      @db.Char(64)                // hachage du JSON canonique
  @@map("m2_compilation_snapshot")
}

model M2HcRequest {
  id                 String      @id @db.Uuid
  number             String      @unique                     // BIO-HCR-2027-0001
  type               M2HcRequestType
  legalBasis         String                                  // ex. "C.01.019", "LAD 21.32"
  letterAttachmentId String      @db.Uuid
  letterDate         DateTime    @db.Date
  receivedAt         DateTime    @db.Timestamptz             // jour 0
  substanceId        String?     @db.Uuid
  presentationIds    String[]    @db.Uuid
  scope              String
  requestedFormat    String?
  periodStart        DateTime?   @db.Date
  periodEnd          DateTime?   @db.Date
  dueAt              DateTime?   @db.Timestamptz             // échéance de la lettre
  dueIsProvisional   Boolean     @default(false)
  seriousImminentRisk Boolean    @default(false)
  hearingCommentsSentAt DateTime? @db.Timestamptz
  status             M2HcRequestStatus @default(received)
  deadlineId         String?     @db.Uuid                    // → Deadline
  submissionId       String?     @db.Uuid                    // → Submission
  closedAt           DateTime?   @db.Timestamptz
  createdAt          DateTime    @default(now()) @db.Timestamptz
  updatedAt          DateTime    @updatedAt @db.Timestamptz
  deletedAt          DateTime?   @db.Timestamptz
  deletedReason      String?
  reports            M2PeriodicReport[]
  @@map("m2_hc_request")
}

// ===== Signaux =====
model M2Signal {
  id                 String      @id @db.Uuid
  number             String      @unique                     // BIO-SIG-2027-0001
  substanceId        String      @db.Uuid
  presentationIds    String[]    @db.Uuid
  title              String
  meddraPtCode       Int?
  meddraPtName       String?
  meddraVersion      String?     @db.VarChar(8)
  sourceType         M2SignalSource
  sourceRefs         Json                                    // [{module, entityType, entityId}]
  detectedAt         DateTime    @db.Timestamptz
  detectedById       String?     @db.Uuid
  status             M2SignalStatus @default(detected)
  validationRationale String?
  validatedAt        DateTime?   @db.Timestamptz
  validationSignatureId String?  @db.Uuid                    // → Signature
  priority           M2Priority?
  priorityScore      Int?
  priorityCriteria   Json?                                   // grille GVP IX
  emergingIssue      Boolean     @default(false)
  assessmentDocumentId String?   @db.Uuid
  conclusion         M2SignalConclusion?
  decisionRationale  String?
  decidedAt          DateTime?   @db.Timestamptz
  decisionSignatureId String?    @db.Uuid
  closedAt           DateTime?   @db.Timestamptz
  reopenCount        Int         @default(0)
  licensorInformedAt DateTime?   @db.Timestamptz             // REQ-M2-019
  nextReviewAt       DateTime?   @db.Timestamptz
  createdAt          DateTime    @default(now()) @db.Timestamptz
  updatedAt          DateTime    @updatedAt @db.Timestamptz
  deletedAt          DateTime?   @db.Timestamptz
  deletedReason      String?
  actions            M2SignalAction[]
  @@index([substanceId, status])
  @@map("m2_signal")
}

model M2SignalAction {
  id                 String      @id @db.Uuid
  signalId           String      @db.Uuid
  signal             M2Signal    @relation(fields: [signalId], references: [id])
  type               M2ActionType
  description        String
  ownerId            String      @db.Uuid
  dueAt              DateTime?   @db.Timestamptz
  status             M2ActionStatus @default(planned)
  completedAt        DateTime?   @db.Timestamptz
  linkedEntityRef    Json?                                   // {module:"M5", entityType, entityId}
  createdAt          DateTime    @default(now()) @db.Timestamptz
  updatedAt          DateTime    @updatedAt @db.Timestamptz
  @@map("m2_signal_action")
}

model M2DetectionRule {
  id                 String      @id @db.Uuid
  substanceId        String?     @db.Uuid                    // null = toutes
  method             M2DetectionMethod
  params             Json                                    // ex. {threshold:3, windowMonths:3}
  cadenceDays        Int                                     // périodicité (justifiée)
  justification      String                                  // REQ-M2-014
  active             Boolean     @default(true)
  approvedVersionId  String?     @db.Uuid
  createdAt          DateTime    @default(now()) @db.Timestamptz
  updatedAt          DateTime    @updatedAt @db.Timestamptz
  @@map("m2_detection_rule")
}

model M2DetectionRun {
  id                 String      @id @db.Uuid
  ruleId             String      @db.Uuid
  substanceId        String      @db.Uuid
  periodStart        DateTime    @db.Date
  periodEnd          DateTime    @db.Date
  runAt              DateTime    @db.Timestamptz
  inputHash          String      @db.Char(64)
  results            Json                                    // PT, n, attendu, score, dépassement
  candidatesCreated  Int         @default(0)
  reviewerId         String?     @db.Uuid
  reviewedAt         DateTime?   @db.Timestamptz
  reviewConclusion   String?
  @@index([substanceId, runAt])
  @@map("m2_detection_run")
}

model M2SafetyMeeting {
  id                 String      @id @db.Uuid
  heldAt             DateTime    @db.Timestamptz
  attendeeIds        String[]    @db.Uuid
  signalIds          String[]    @db.Uuid
  minutesDocumentId  String?     @db.Uuid
  createdAt          DateTime    @default(now()) @db.Timestamptz
  @@map("m2_safety_meeting")
}

// ===== Mesures étrangères =====
model M2ForeignAuthority {
  id                 String      @id @db.Uuid
  code               String      @unique                     // FDA, EMA, TGA, MHRA, PMDA...
  name               String
  country            String
  partA              Boolean     @default(true)
  partB              Boolean     @default(true)
  partC              Boolean     @default(true)
  humanDrugs         Boolean     @default(true)              // false pour autorités vétérinaires
  method             M2WatchMethod
  sourceUrls         String[]                                // à confirmer par autorité
  checkEveryHours    Int         @default(24)
  hcListVersion      DateTime    @db.Date                    // 2026-10-01
  active             Boolean     @default(true)
  inactiveJustification String?
  updatedAt          DateTime    @updatedAt @db.Timestamptz
  @@map("m2_foreign_authority")
}

model M2ForeignWatchRun {
  id                 String      @id @db.Uuid
  authorityId        String      @db.Uuid
  runAt              DateTime    @db.Timestamptz
  windowFrom         DateTime    @db.Timestamptz
  windowTo           DateTime    @db.Timestamptz
  method             M2WatchMethod
  itemsScanned       Int
  itemsMatched       Int
  status             String      @db.VarChar(16)             // ok | failed | manual_done
  error              String?
  reviewerId         String?     @db.Uuid
  searchRecordId     String      @db.Uuid                    // → SearchRecord (source "web")
  evidenceAttachmentId String?   @db.Uuid
  @@index([authorityId, runAt])
  @@map("m2_foreign_watch_run")
}

model M2ForeignAction {
  id                 String      @id @db.Uuid
  number             String      @unique                     // BIO-FA-2027-0001
  authorityId        String      @db.Uuid
  part               M2ForeignPart
  actionType         M2ForeignActionType
  actionDate         DateTime?   @db.Date
  title              String
  sourceUrl          String?
  foreignProductName String?
  foreignHolder      String?
  country            String
  substanceId        String      @db.Uuid
  affectedPresentationIds String[] @db.Uuid                  // DIN canadiens Biomed
  awarenessAt        DateTime    @db.Timestamptz             // heure 0 (72 h)
  awarenessSource    M2AwarenessSource
  watchRunId         String?     @db.Uuid
  applicability      M2Applicability @default(pending)
  outOfScopeReason   M2OutOfScopeReason?
  outOfScopeRationale String?
  qhpUserId          String?     @db.Uuid
  qhpAssessment      String?
  seriousRisk        Boolean?
  safetyRelated      Boolean?
  gmpOrQuality       Boolean     @default(false)             // → formulaire en ligne + M4
  canadianActions    String?
  followUpDecisionPending Boolean @default(false)
  combinedWithSigChange Boolean  @default(false)
  combinedWithC01A013 Boolean    @default(false)
  noticeDocumentId   String?     @db.Uuid
  channel            M2ForeignChannel?
  submissionId       String?     @db.Uuid
  submittedAt        DateTime?   @db.Timestamptz
  lateJustification  String?
  deadlineId         String?     @db.Uuid
  relatedSignalId    String?     @db.Uuid
  status             M2ForeignStatus @default(detected)
  createdAt          DateTime    @default(now()) @db.Timestamptz
  updatedAt          DateTime    @updatedAt @db.Timestamptz
  deletedAt          DateTime?   @db.Timestamptz
  deletedReason      String?
  @@index([status, awarenessAt])
  @@map("m2_foreign_action")
}

model M2SignificantChangeNotice {
  id                 String      @id @db.Uuid
  number             String      @unique                     // BIO-SCN-2027-0001
  substanceId        String      @db.Uuid
  presentationIds    String[]    @db.Uuid
  origin             M2NoticeOrigin
  reportId           String?     @db.Uuid
  signalId           String?     @db.Uuid
  foreignActionId    String?     @db.Uuid
  conclusionAt       DateTime    @db.Timestamptz             // jour 0
  description        String
  basis              String
  clinicalImpact     String?
  plannedActions     Json?                                   // [{action, dueDate}]
  documentId         String?     @db.Uuid
  submissionId       String?     @db.Uuid
  status             M2NoticeStatus @default(draft)
  deadlineId         String?     @db.Uuid
  createdAt          DateTime    @default(now()) @db.Timestamptz
  updatedAt          DateTime    @updatedAt @db.Timestamptz
  @@map("m2_significant_change_notice")
}

// ===== PGR =====
model M2RiskManagementPlan {
  id                 String      @id @db.Uuid
  number             String      @unique                     // BIO-RMP-2027-0001
  substanceId        String      @db.Uuid
  presentationIds    String[]    @db.Uuid
  type               M2RmpType
  basis              M2RmpBasis
  versionLabel       String                                  // ex. "1.0", "CSA 2.1"
  previousVersionId  String?     @db.Uuid
  status             M2RmpStatus @default(draft)
  referenceRmpAttachmentId String? @db.Uuid                  // PGR du concédant
  bodyDocumentId     String?     @db.Uuid                    // PGR ou CSO-tRMP
  csaDocumentId      String?     @db.Uuid                    // addenda canadien
  summaryFrDocumentId String?    @db.Uuid
  summaryEnDocumentId String?    @db.Uuid
  noteToReviewerDocumentId String? @db.Uuid
  collaborators      Json?                                   // [{partnerId, responsibilities}]
  proposedTcNoticeAt DateTime?   @db.Date                    // avis de conditions proposées
  tcLetterDate       DateTime?   @db.Date                    // lettre de conditions (jour 0, 90 j)
  submissionId       String?     @db.Uuid
  acceptedAt         DateTime?   @db.Date
  nextAnnualUpdateDue DateTime?  @db.Date
  createdAt          DateTime    @default(now()) @db.Timestamptz
  updatedAt          DateTime    @updatedAt @db.Timestamptz
  deletedAt          DateTime?   @db.Timestamptz
  deletedReason      String?
  concerns           M2SafetyConcern[]
  commitments        M2RmpCommitment[]
  @@map("m2_risk_management_plan")
}

model M2SafetyConcern {
  id                 String      @id @db.Uuid
  rmpId              String      @db.Uuid
  rmp                M2RiskManagementPlan @relation(fields: [rmpId], references: [id])
  category           M2ConcernCategory
  term               String
  meddraPtCode       Int?
  description        String?
  signalId           String?     @db.Uuid
  @@map("m2_safety_concern")
}

model M2RmpCommitment {
  id                 String      @id @db.Uuid
  rmpId              String      @db.Uuid
  rmp                M2RiskManagementPlan @relation(fields: [rmpId], references: [id])
  kind               M2CommitmentKind
  description        String
  ruleCode           String?                                 // ex. M2_HC_CSO_RETRO_PASS_REPORT_30M
  dueAt              DateTime?   @db.Date
  status             M2CommitmentStatus @default(planned)
  ownerId            String      @db.Uuid
  delegatedPartnerId String?     @db.Uuid
  evidenceDocumentId String?     @db.Uuid
  completedAt        DateTime?   @db.Timestamptz
  @@map("m2_rmp_commitment")
}

// ===== Communications sur les risques =====
model M2RiskCommunication {
  id                 String      @id @db.Uuid
  number             String      @unique                     // BIO-HPRC-2027-0001
  type               M2RiskCommType
  priority           M2RiskCommPriority
  substanceId        String      @db.Uuid
  presentationIds    String[]    @db.Uuid
  signalId           String?     @db.Uuid
  foreignActionId    String?     @db.Uuid
  rmpId              String?     @db.Uuid
  agreedWithHcAt     DateTime    @db.Timestamptz             // jour 0
  status             M2RiskCommStatus @default(proposed)
  draftDocumentId    String?     @db.Uuid
  finalFrVersionId   String?     @db.Uuid
  finalEnVersionId   String?     @db.Uuid
  hcApprovedAt       DateTime?   @db.Timestamptz
  translationVerifiedAt DateTime? @db.Timestamptz
  disseminatedAt     DateTime?   @db.Timestamptz
  distributionPlan   Json?                                   // groupes ciblés, méthodes
  recipientsReached  Int?
  distributionReportSentAt DateTime? @db.Timestamptz
  effectivenessPlan  String?
  effectivenessDocumentId String? @db.Uuid
  createdAt          DateTime    @default(now()) @db.Timestamptz
  updatedAt          DateTime    @updatedAt @db.Timestamptz
  @@map("m2_risk_communication")
}
```

Contraintes SQL ajoutées dans la migration (non exprimables en Prisma) :

- `CHECK (period_end >= period_start)` sur `m2_periodic_report` et `m2_exposure_dataset` ;
- exclusion des chevauchements de périodes par calendrier (`EXCLUDE USING gist (schedule_id WITH =, daterange(period_start, period_end, '[]') WITH &&)`) ;
- `CHECK (applicability <> 'out_of_scope' OR (out_of_scope_reason IS NOT NULL AND out_of_scope_rationale IS NOT NULL))` ;
- déclencheur qui refuse un `DELETE` physique sur toutes les tables `m2_*`.

---

## 6. Règles d'échéance

Les règles sont définies dans `packages/contracts/deadlines/m2.ts` et exécutées par `@biovigil/deadlines` (M0).

- **Jour 0** : une date civile en heure de l'Est (America/Toronto). Pour les règles en heures, l'heure 0 est un horodatage UTC et le calcul se fait en heures réelles (passage à l'heure d'été inclus).
- **Rappels** : J-5, J-2 et J0 par défaut (M0), plus les rappels propres à chaque règle.
- **Preuve de respect** : `Deadline.met_at` est renseigné par l'événement indiqué ; une échéance manquée exige une justification.

**DC-M2-02 (acceptée avec modification, 04 §1)** : le moteur M0 accepte les formes `hours`, `calendar_days`, `business_days` (comptés en jours civils tant que le flag de la règle n'est pas activé), `months`, `offset_before` et `explicit` (échéance fixe saisie, l'ancien `fixedDueAt`). Preuve de respect d'une transmission : `submission.receipt.confirmed`, `metAt` = réception officielle par Santé Canada (INT-03) ; M2 appelle `deadlines.markMet`.

| RULE_CODE | Jour 0 | Délai | Rappels / escalade | Preuve de respect | Base |
|---|---|---|---|---|---|
| `M2_HC_ASR_DLP` | `periodStart` du rapport | Échéance = `periodEnd` (DLP) : gel des données | J-30, J-7 (pv_specialist) | `safety.report.data_locked` | REQ-M2-001, 002 |
| `M2_HC_ASR_FINALIZE_70D` | DLP (jour 0 selon E2C(R2)) | 70 j civils (90 si la période dépasse 12 mois) ; paramètre `m2.asr.finalizeDays` | J-20, J-10, J-5, J-2, J0 ; escalade au pv_head à J-5 | statut `final` (`safety.report.finalized`) | REQ-M2-009 |
| `M2_HC_ASR_REQUEST_DUE` | `M2HcRequest.receivedAt` | Échéance fixe de la lettre ; à défaut, provisoire `m2.hcRequest.provisionalDays` = 30 j (**à confirmer**) | J-10, J-5, J-2, J0 ; escalade au pv_head à J-5 | `submission.receipt.confirmed` | REQ-M2-005 |
| `M2_HC_IRSR_DUE` | `receivedAt` | Échéance fixe de la lettre ; avertissement si moins de 30 j sans `seriousImminentRisk` | J-10, J-5, J-2, J0 ; escalade immédiate si moins de 10 j | `submission.receipt.confirmed` | REQ-M2-011 |
| `M2_HC_CASE_FORMS_DUE` | `receivedAt` | Échéance fixe de la lettre (C.01.018(5)-(6)) | idem | `submission.receipt.confirmed` | REQ-M2-005 |
| `M2_HC_VANESSA_ORDER_DUE` | `receivedAt` | Échéance fixe de l'ordre (21.1, 21.2, 21.31 ou 21.32) | J-10, J-5, J-2, J0 ; escalade au pv_head et à regulatory_affairs dès la réception | `submission.receipt.confirmed` | REQ-M2-031 |
| `M2_HC_SIG_CHANGE_NOTIFY` | `M2SignificantChangeNotice.conclusionAt` | « Sans tarder » : cible `m2.sigChange.targetHours` = 72 h (**à confirmer**) | H+24, H+48, H+60 ; escalade au pv_head à H+24 | `submission.receipt.confirmed` | REQ-M2-004 |
| `M2_HC_FOREIGN_ACTION_72H` | `M2ForeignAction.awarenessAt` | **72 h** | H+4 (triage dû), H+24, H+48, H+60, H+68 ; escalade au pv_head à H+24 et à H+48 | `submission.receipt.confirmed` (ou courriel de secours horodaté) | REQ-M2-021 |
| `M2_HC_FOREIGN_FOLLOWUP` | `submittedAt` si `followUpDecisionPending` | Aucun délai réglementaire ; cible interne `m2.foreign.followUpDays` = 30 j (**à confirmer**) | J-5, J0 | formulaire de suivi soumis | REQ-M2-025 |
| `M2_HC_FOREIGN_EMAIL_FALLBACK_ESG` | heure d'envoi du courriel de secours | « Sans délai » : 1 j ouvrable (interne, **à confirmer**) | H+4, H+8 | dépôt ESG enregistré | REQ-M2-024 |
| `M2_FOREIGN_WATCH_CYCLE` | dernière exécution réussie par autorité | `checkEveryHours` (24 h par défaut ; maximum 72 h, imposé par validation) | alerte si dépassement ; escalade si 2 cycles manqués | `M2ForeignWatchRun` ok | REQ-M2-022 |
| `M2_SIGNAL_DETECTION_CYCLE` | dernière exécution par règle | `cadenceDays` (30 j par défaut ; justification obligatoire) | J-2, J0 | `M2DetectionRun` revu | REQ-M2-014 |
| `M2_SIGNAL_VALIDATION` | `detectedAt` | 30 j civils (interne, inspiré de GVP IX, **à confirmer** par SOP Biomed) ; 7 j si `emergingIssue` | J-7, J-2, J0 ; escalade au pv_head | statut `validated` ou `not_validated` | REQ-M2-015, 018 |
| `M2_SIGNAL_ASSESSMENT` | `validatedAt` | `high` 30 j, `medium` 60 j, `low` 90 j (interne, **à confirmer**) | J-10, J-2, J0 | statut `assessed` | REQ-M2-016 |
| `M2_SAFETY_MEETING_CYCLE` | dernière réunion | 30 j (interne, selon le risque) | J-5 | `M2SafetyMeeting` créé | REQ-M2-016 |
| `M2_HC_RMP_CLARIFICATION` | réception de la demande de clarification | Échéance de la lettre ; à défaut **15 j** (borne prudente de la fourchette 15 à 30 j) | J-5, J-2, J0 | `submission.receipt.confirmed` | REQ-M2-027 |
| `M2_HC_RMP_UPDATE_ON_CHANGE` | décision « mise à jour du PGR » (action d'un signal) | « Dès que possible » : cible 30 j (**à confirmer**) | J-10, J-2 | statut `submitted` | REQ-M2-027 |
| `M2_HC_CSO_PROPOSED_TC_90D` | `proposedTcNoticeAt` | 90 j civils (occasion de se faire entendre) | J-30, J-10, J-2 | commentaires soumis | REQ-M2-030 |
| `M2_HC_CSO_TRMP_90D` | `tcLetterDate` | **90 j civils** | J-30, J-10, J-5, J-2, J0 ; escalade au pv_head | statut `submitted` | REQ-M2-030 |
| `M2_HC_CSO_TRMP_ANNUAL` | `acceptedAt`, puis la dernière mise à jour | 12 mois ; alignement proposé avec la DLP du RSA | J-60, J-30, J-10 | nouvelle version soumise | REQ-M2-030 |
| `M2_HC_CSO_RETRO_PASS_24M` | `tcLetterDate` | 24 mois (fin de l'étude) | J-90, J-30 | engagement `completed` | REQ-M2-030 |
| `M2_HC_CSO_RETRO_PASS_REPORT_30M` | `tcLetterDate` | 30 mois (rapport final) | J-90, J-30, J-10 | rapport soumis | REQ-M2-030 |
| `M2_HC_CSO_PROSP_PASS_FINAL_48M` | `tcLetterDate` | 48 mois (rapport final ; rapport intermédiaire à mi-étude) | J-180, J-90, J-30 | rapport soumis | REQ-M2-030 |
| `M2_HC_CSO_MULTISURV_ANNUAL` | `tcLetterDate` | 12 mois, puis tous les 12 mois | J-30, J-10 | rapport soumis | REQ-M2-030 |
| `M2_HC_HPRC_STANDARD` | `agreedWithHcAt` | 25 jours ouvrables ; si `m2.hprc.useBusinessDays=false` (valeur par défaut prudente), 25 j civils | jalons du tableau S26 | statut `disseminated` | REQ-M2-032 |
| `M2_HC_HPRC_EXPEDITED` | `agreedWithHcAt` | 10 j ouvrables (10 j civils par défaut) | jalons S26 | `disseminated` | REQ-M2-032 |
| `M2_HC_HPRC_URGENT_48H` | `agreedWithHcAt` | 48 h | H+12, H+24, H+40 | `disseminated` | REQ-M2-032 |
| `M2_HC_HPRC_DISTRIBUTION_14D` | `disseminatedAt` | **14 j civils** | J-5, J-2, J0 | `distributionReportSentAt` | REQ-M2-032 |
| `M2_RETENTION_25Y` *(classe de conservation `RetentionClassDef` de M0, pas une échéance : INT-10)* | création de l'enregistrement | 25 ans (aucune purge avant ; purge ensuite seulement sur décision QA) | — | `retentionUntil` | REQ-M2-012 |

**Calculs codés** (`packages/contracts/deadlines/m2.ts`, tests ≥ 80 %) :

```ts
// Période initiale et suivantes, sans écart (REQ-M2-001/002)
export function computePeriods(firstSale: LocalDate, anchor: LocalDate /* IBD */, months = 12, count = 10): Period[] {
  // 1re DLP = 1er anniversaire de l'ancre (jour-1) strictement postérieur ou égal à firstSale ; durée ≤ 12 mois
  // période n+1 : start = end(n) + 1 jour ; end = start + months - 1 jour
}
export const addHoursUtc = (t0: Instant, h: number) => t0.plus({ hours: h });          // 72 h réelles
export const dueCalendarDays = (day0: LocalDate, n: number) => day0.plusDays(n);       // jour 0 = J0
export function validateNoGap(periods: Period[]): void                                  // lève GapError
```

Convention DLP (**à confirmer** avec Santé Canada) : pour une IBD au 15 juin, la DLP est le 14 juin et la période va du 15 juin au 14 juin.

---

## 7. API

Préfixe `/api/v1/m2`. Schémas Zod dans `packages/contracts/src/m2/*.ts`. Toutes les écritures appellent `audit.record`. Les codes d'erreur suivent les conventions M0 (`409 STATE_CONFLICT`, `422 VALIDATION`).

| Méthode | Chemin | Rôle | Entrée | Sortie | Événements émis |
|---|---|---|---|---|---|
| GET | `/reference-dates/:substanceId` | lecture M2 | — | `ReferenceDate` | — |
| PUT | `/reference-dates/:substanceId` | pv_specialist, pv_head | `{ibd, ibdSource, evidenceAttachmentId, canadianAuthorizationDate?}` | `ReferenceDate` | — |
| GET | `/schedules` | lecture | `?substanceId` | `Schedule[]` | — |
| POST | `/schedules` | pv_specialist, pv_head | `{substanceId, presentationIds, anchor, anchorDate, periodMonths, defaultFormat, justification?}` | `Schedule` | — |
| GET | `/schedules/:id/periods` | lecture | `?count=10` | `{periods[], gaps[]}` | — |
| POST | `/schedules/:id/approve` | pv_head (e-sign) | `{esign: EsignProof}` | `Schedule` | `safety.report.scheduled` (par période créée) |
| POST | `/exposure-datasets` | pv_specialist, regulatory_affairs | multipart CSV + `{substanceId, periodStart, periodEnd, region, source, method, assumptions}` | `ExposureDataset` | — |
| POST | `/exposure-datasets/:id/validate` | pv_head | — | `ExposureDataset` | — |
| GET | `/reports` | lecture | `?status&substanceId&type&dueBefore` | `Report[]` | — |
| POST | `/reports` | pv_specialist, pv_head | `{type:"irsr", hcRequestId, substanceId, presentationIds, periodStart, periodEnd, format}` | `Report` | — |
| GET | `/reports/:id` | lecture | — | `Report` + échéances | — |
| POST | `/reports/:id/lock` | système, pv_head | — | `Report` | `safety.report.data_locked` |
| POST | `/reports/:id/compile` | pv_specialist | `{exposureDatasetIds[]}` | `CompilationSnapshot` | `safety.report.compiled` |
| GET | `/reports/:id/compilation/:snapshotId` | lecture | `?format=json\|docx\|pdfa` | instantané ou fichier | — |
| POST | `/reports/:id/document` | pv_specialist | `{templateCode, language}` | `{documentId}` | — |
| POST | `/reports/:id/significant-change` | pv_specialist, medical_reviewer | `{conclusion, rationale}` | `Report` (+ `noticeId`) | `safety.significant_change.concluded` si significatif |
| POST | `/reports/:id/transition` | selon §3.8 | `{to, reason?, esign?}` | `Report` | `safety.report.finalized` (vers `final`) |
| POST | `/reports/:id/submit` | regulatory_affairs | `{hcRequestId, channel}` | `{submissionId}` (M6) | `safety.report.submission_requested` |
| GET/POST | `/hc-requests` | lecture / pv_specialist, pv_head, regulatory_affairs | `{type, legalBasis, letterAttachmentId, letterDate, receivedAt, dueAt?, …}` | `HcRequest` | `safety.hc_request.received` |
| PATCH | `/hc-requests/:id` | idem | `{dueAt, seriousImminentRisk, status, hearingCommentsSentAt}` | `HcRequest` | — |
| POST | `/hc-requests/:id/link-report` | idem | `{reportId}` | `HcRequest` | — |
| GET/POST | `/signals` | lecture / pv_specialist, medical_reviewer, pv_head, qp_rsd | `{substanceId, title, meddraPtCode, sourceType, sourceRefs}` | `Signal` | `safety.signal.detected` |
| POST | `/signals/:id/validate` | PSQ (e-sign `reviewed`) | `{validated:boolean, rationale, priority?, priorityCriteria?}` | `Signal` | `safety.signal.validated` / `safety.signal.not_validated` |
| POST | `/signals/:id/assess` | PSQ | `{assessmentDocumentVersionId, conclusion}` | `Signal` | `safety.signal.assessed` |
| POST | `/signals/:id/decide` | pv_head (e-sign `approved`) | `{decisionRationale, actions[]}` | `Signal` | `safety.signal.decided` |
| POST | `/signals/:id/close` | pv_head | `{rationale}` | `Signal` | `safety.signal.closed` |
| POST | `/signals/:id/reopen` | pv_head, medical_reviewer | `{reason, newInformationRef}` | `Signal` | `safety.signal.reopened` |
| POST/PATCH | `/signals/:id/actions[/:actionId]` | pv_head, pv_specialist | `{type, description, ownerId, dueAt}` | `SignalAction` | — |
| GET/POST | `/detection-rules` | pv_head | `{method, params, cadenceDays, justification}` | `DetectionRule` | — |
| POST | `/detection-runs` | pv_specialist, système | `{ruleId, periodStart, periodEnd}` | `DetectionRun` | `safety.detection.completed` |
| POST | `/detection-runs/:id/review` | PSQ | `{conclusion, createSignals[]}` | `DetectionRun` | `safety.signal.detected` × n |
| GET/POST | `/safety-meetings` | pv_head, pv_specialist | `{heldAt, attendeeIds, signalIds, minutesDocumentId}` | `SafetyMeeting` | — |
| GET/PUT | `/foreign-authorities[/:code]` | pv_head ; admin_system (technique) | `{method, sourceUrls, checkEveryHours, active, inactiveJustification}` | `ForeignAuthority` | — |
| GET/POST | `/foreign-watch-runs` | système ; pv_specialist (revue manuelle) | `{authorityId, windowFrom, windowTo, itemsScanned, itemsMatched, evidenceAttachmentId}` | `ForeignWatchRun` | `safety.foreign_watch.completed` |
| GET | `/foreign-watch/inbox` | pv_specialist | `?authority&since` | éléments à trier | — |
| POST | `/foreign-actions` | pv_specialist | `{authorityId, part, actionType, title, sourceUrl, substanceId, awarenessAt, awarenessSource}` | `ForeignAction` (+ échéance 72 h) | `safety.foreign_action.detected` |
| POST | `/foreign-actions/:id/triage` | pv_specialist (+ contre-signature PSQ si hors portée) | `{applicability, outOfScopeReason?, rationale?, affectedPresentationIds}` | `ForeignAction` | `safety.foreign_action.triaged` |
| POST | `/foreign-actions/:id/qhp-assessment` | PSQ | `{seriousRisk, safetyRelated, gmpOrQuality, isSignificantChange, assessment}` | `ForeignAction` | — |
| POST | `/foreign-actions/:id/notice` | pv_specialist | `{canadianActions?, followUpDecisionPending, combineWithSigChange}` | `{documentId}` | — |
| POST | `/foreign-actions/:id/submit` | pv_head, regulatory_affairs | `{channel, emailEvidenceAttachmentId?}` | `{submissionId}` | `safety.foreign_action.notified` |
| POST | `/foreign-actions/:id/follow-up` | pv_head | `{documentVersionId}` | `{submissionId}` | `safety.foreign_action.follow_up_sent` |
| GET/POST | `/significant-change-notices` | pv_specialist, PSQ | `{origin, refs, conclusionAt, description, basis, plannedActions}` | `Notice` | `safety.significant_change.concluded` |
| POST | `/significant-change-notices/:id/submit` | pv_head, regulatory_affairs | `{}` | `{submissionId}` | `safety.significant_change.notified` |
| GET/POST | `/rmps` | lecture / pv_specialist, regulatory_affairs | `{substanceId, presentationIds, type, basis, versionLabel, …}` | `Rmp` | — |
| POST | `/rmps/:id/transition` | §3.8 | `{to, esign?, reason?}` | `Rmp` | `safety.rmp.submitted` / `safety.rmp.accepted` |
| GET/POST | `/rmps/:id/concerns` | pv_specialist, PSQ | `{category, term, meddraPtCode, signalId?}` | `SafetyConcern` | — |
| GET/POST | `/rmps/:id/commitments` | pv_specialist, regulatory_affairs | `{kind, description, ruleCode?, dueAt?, ownerId}` | `RmpCommitment` | — |
| PATCH | `/commitments/:id` | propriétaire, pv_head | `{status, evidenceDocumentId}` | `RmpCommitment` | `safety.rmp_commitment.completed` |
| GET/POST | `/risk-communications` | pv_head, regulatory_affairs | `{type, priority, substanceId, agreedWithHcAt, signalId?}` | `RiskCommunication` | — |
| POST | `/risk-communications/:id/transition` | §3.8 | `{to, …}` | `RiskCommunication` | `safety.risk_communication.disseminated` |
| POST | `/risk-communications/:id/distribution-report` | regulatory_affairs | `{groups, methods, recipientsReached, sentAt}` | `RiskCommunication` | `safety.risk_communication.distribution_reported` |
| GET | `/dashboard` | lecture | — | compteurs et échéances | — |
| GET | `/kpis` | lecture | `?from&to&substanceId` | indicateurs §9 | — |
| POST | `/inspection-packages` | pv_head, qa | `{substanceId?, from, to}` | `{jobId}` puis ZIP PDF/A + index | `safety.inspection_package.generated` |

**API consommées** (demandes de contrat) :

- **DC-M2-03, M1** : `GET /api/v1/m1/aggregate/cases?substanceId&receivedFrom&receivedTo&asOf`. La réponse contient, par cas, sans PII : `caseId`, `receivedAt`, `day0`, `country`, `sourceType`, `serious`, `seriousnessCriteria[]`, `expectedness`, `outcome`, `ageGroup`, `sex`, `pts[]` (code, SOC, version MedDRA), `specialSituations[]`, `suspectPresentationIds[]` et `submittedToHcAt`.
- **M3** : `GET /api/v1/m3/period-summary?substanceId&from&to`.
- **M6** : `POST /api/v1/m6/submissions`.
- **M0** : `GET /api/v1/m0/referentials/presentation/:id` (statut du DIN, date de commercialisation : entité commune). **M5** : `GET /api/v1/m5/products/:id/registration` (autorisations et étiquetage en vigueur). Correction d'intégration : l'endpoint `/m5/presentations/:id` n'existe pas.

---

## 8. Événements

Schémas dans `packages/contracts/events/m2.ts`. Préfixe de module : `safety`.

**Publiés**

| Nom | Charge utile | Consommateurs |
|---|---|---|
| `safety.report.scheduled` | `{reportId, substanceId, periodStart, periodEnd, dlp}` | M0 (tâches) |
| `safety.report.data_locked` | `{reportId, substanceId, periodStart, periodEnd, lockedAt}` | M3 (préparer la synthèse de la littérature) |
| `safety.report.compiled` | `{reportId, snapshotId, intervalCaseCount, sha256}` | M7 (traçabilité) |
| `safety.report.finalized` | `{reportId, documentVersionId, sigChangeConclusion}` | M0 search, M7 |
| `safety.report.submission_requested` | `{reportId, hcRequestId, documentVersionIds[], submissionId}` | M7 (traçabilité) ; la `Submission` est créée par `POST /api/v1/m6/submissions` (INT-02) |
| `safety.hc_request.received` | `{hcRequestId, type, legalBasis, dueAt, dueIsProvisional}` | M0 notifications, M5 |
| `safety.signal.detected` | `{signalId, substanceId, sourceType, sourceRefs}` | M0 notifications |
| `safety.signal.validated` / `.not_validated` | `{signalId, priority?, rationale}` | M3 (ajouter des termes de recherche), M5 |
| `safety.signal.decided` | `{signalId, conclusion, actions[{type, dueAt}]}` | M5 (mise à jour de l'étiquette), M4 |
| `safety.signal.closed` / `.reopened` | `{signalId, conclusion?, reason?}` | M7 |
| `safety.foreign_action.detected` | `{foreignActionId, authorityCode, substanceId, awarenessAt, dueAt}` | M0 (alerte immédiate au pv_head) |
| `safety.foreign_action.triaged` | `{foreignActionId, applicability, gmpOrQuality}` | M4 (si BPF ou qualité) |
| `safety.foreign_action.notified` | `{foreignActionId, submissionId, submittedAt, withinDeadline}` | M7 |
| `safety.significant_change.concluded` | `{noticeId, substanceId, origin, conclusionAt, dueAt}` | M0, M5 |
| `safety.significant_change.notified` | `{noticeId, submissionId, submittedAt}` | M7 |
| `safety.rmp.submitted` / `.accepted` | `{rmpId, versionLabel, submissionId?}` | M5 |
| `safety.rmp_commitment.completed` / `.overdue` | `{commitmentId, rmpId, kind, dueAt}` | M0 |
| `safety.risk_communication.disseminated` | `{riskCommId, disseminatedAt, distributionDueAt}` | M5, M4 |
| `safety.detection.completed` | `{runId, ruleId, substanceId, candidates}` | — |
| `safety.foreign_watch.completed` | `{runId, authorityCode, status, itemsMatched}` | M7 (preuve) |

**Consommés** (noms alignés sur le registre `04_registres_transverses.md` §3)

| Nom | Émetteur | Réaction M2 |
|---|---|---|
| `icsr.case.created` / `icsr.case.version_locked` | M1 | Recalcul des compteurs de détection ; si le cas est fatal ou un « événement médical désigné », candidat signal immédiat |
| `icsr.case.nullified` | M1 | Exclusion de la prochaine compilation ; les instantanés existants restent intacts |
| `literature.signal_candidate.raised` | M3 | Création d'un `M2Signal` (`sourceType=literature`) |
| `literature.asr_finding.recorded` | M3 | Ajout à la synthèse de littérature du rapport ouvert |
| `submission.transmission.sent` / `submission.receipt.confirmed` / `submission.hc.validation_rejected` | M6 | statut `submitted`, puis `acknowledged` et `markMet` (`metAt` = réception officielle) ; en cas de rejet, échéance maintenue ouverte et alerte |
| `core.deadline.missed` | M0 | Bandeau rouge sur le tableau de bord ; tâche « justification de retard » |
| `core.signature.applied` | M0 | Transitions dépendantes d'une signature |
| `core.presentation.din_status_changed` | M0 (le statut du DIN est une entité commune ; M5 et M4 le font changer par l'API des référentiels) | Mise à jour des calendriers (dormant : maintien ; annulé : fin après le dernier lot, REQ-M2-010) |
| `supply.complaint.adverse_event_detected` | M4 | Candidat signal (`quality_complaint`) |
| `regwatch.cv_extract.loaded` | M5 | Données Canada Vigilance pour la disproportionnalité (si `m2.cvdb.enabled`) |

---

## 9. Écrans

Routes sous `apps/web/app/[locale]/(app)/m2/…`. Tous les libellés passent par i18n (`m2.*`). Heures affichées en America/Toronto, avec le fuseau indiqué.

1. **Tableau de bord M2** (`/m2`) :
   - tuiles : minuteries actives des **mesures étrangères** (compte à rebours 72 h, couleur selon le temps restant), demandes de Santé Canada avec jours restants, RSA à finaliser (J-70), signaux par statut et retard, engagements PGR en retard, CRPS en cours ;
   - indicateurs (période choisie) : % de RSA finalisés dans les 70 j ; % de demandes soumises à temps ; délai médian en heures avant l'avis de mesure étrangère et % dans les 72 h ; nombre de mesures triées hors portée ; âge moyen des signaux ouverts ; % de signaux validés dans les 30 j ; nombre de cycles de veille étrangère manqués ; écarts de calendrier (doit valoir 0) ; % de rapports de diffusion à 14 j.
2. **Calendrier des rapports** (`/m2/calendar`) : vue annuelle par substance et DIN (DLP, J+70, demandes), contrôle d'écart, export PDF/A.
3. **Référentiel** (`/m2/reference`) : IBD et source avec preuve, calendriers, jeux d'exposition (import CSV, aperçu, calcul en patients-années, validation).
4. **Espace de travail d'un rapport** (`/m2/reports/[id]`), en onglets :
   - Compilation : tabulations, listings et instantané avec hachage ;
   - Rédaction : éditeur TipTap avec gabarit et champs fusionnés, commentaires et suivi des modifications ;
   - Conclusion sur le changement important ;
   - Revue et signatures ;
   - Soumission : demande liée, note au réviseur, examens étrangers, statut M6 ;
   - Historique et audit.
5. **Demandes de Santé Canada** (`/m2/requests`) : boîte de réception avec compte à rebours, fiche de la demande (lettre, échéance, commentaires, livrables).
6. **Registre des signaux** (`/m2/signals`) : vue en liste et en kanban par statut, filtres (substance, priorité, source, âge), exports.
7. **Fiche signal** (`/m2/signals/[id]`) : sources liées (cas M1, articles M3, mesures étrangères), validation, grille de priorisation, évaluation, décision et actions, communications, historique.
8. **Détection** (`/m2/detection`) : règles (méthode, paramètres, cadence et justification), exécutions avec résultats et dépassements, revue par le PSQ.
9. **Réunions d'innocuité** (`/m2/meetings`) : ordre du jour généré (signaux à revoir), procès-verbal `TPL-M2-MINUTES`.
10. **Veille étrangère** (`/m2/foreign-watch`) :
    - grille des 22 autorités (méthode, dernière exécution, prochaine échéance, état) ;
    - boîte de tri des éléments correspondants ;
    - saisie d'une revue manuelle avec preuve, par capture ou PDF.
11. **Fiche mesure étrangère** (`/m2/foreign-actions/[id]`) : **minuterie 72 h** en en-tête, triage, évaluation par le PSQ, génération de l'avis, signature, dépôt, suivi.
12. **Avis de changement important** (`/m2/significant-changes`).
13. **PGR** (`/m2/rmps`, `/m2/rmps/[id]`) : versions, documents (PGR, ACS, résumés FR et EN, note au réviseur), préoccupations, engagements sous forme de diagramme de Gantt et d'échéances, collaborateurs (plan conjoint).
14. **Communications sur les risques** (`/m2/risk-communications`) : chemin critique calculé (S26), versions FR et EN, liste de diffusion, rapport de diffusion à 14 j.
15. **Paquet d'inspection** (`/m2/inspection`) : choix de la substance et de la période, puis génération.

---

## 10. Documents, gabarits et exports

Gabarits TipTap gérés par `@biovigil/documents`. Les champs fusionnés s'écrivent `{{…}}`. Sorties en DOCX (travail) et PDF/A-2b (version signée et soumise). Langue : FR ou EN, selon le choix fait à la création.

| Code | Document | Contenu et champs fusionnés principaux | Signatures | Sortie |
|---|---|---|---|---|
| `TPL-M2-ASR-CA` | RSA au format PBRER canadien | Sections E2C(R2) 1 à 20 ; annexes 1 à 5 ; **annexe régionale canadienne** (RID au Canada, exposition canadienne, date de 1re commercialisation et statut, PGR canadien et mesures d'atténuation, analyses demandées, mesures canadiennes divergentes justifiées, conclusion sur le changement important). Champs : `{{substance.inn}}`, `{{presentations[].din}}`, `{{report.periodStart}}`, `{{report.dlp}}`, `{{refdate.ibd}}`, `{{snapshot.tabulations}}`, `{{exposure.*}}`, `{{literature.summary}}`, `{{signals.new/ongoing/closed}}`, `{{foreignActions}}`, `{{rmp.concerns}}`, `{{meddra.version}}` | authored, reviewed (PSQ), approved (PSQ) | DOCX, PDF/A |
| `TPL-M2-ASR-CA-ADDENDUM` | Addenda canadien à un PBRER du concédant (format `licensor_pbrer_with_ca_addendum`, acceptabilité **à confirmer**) | Seulement le volet canadien de REQ-M2-007 | idem | DOCX, PDF/A |
| `TPL-M2-ASR-NTR` | Note au réviseur du RSA | DIN, motif de la soumission (n° de la lettre), date de signature, DLP, période, statut des examens étrangers. **Le gabarit officiel s'obtient par courriel ; la structure est à confirmer à sa réception.** | approved | PDF/A |
| `TPL-M2-IRSR-CA` | RSSP (C.01.019) | Mesures prises, définition médicale, stratégie de recherche (copie de la demande et révisions convenues), tabulation, analyse des cas (temporalité, facteurs de risque, facteurs de confusion), erreurs de médication, exposition (patients-années), information de référence, conclusion et mesures | authored, reviewed (PSQ), approved | DOCX, PDF/A |
| `TPL-M2-LINELIST` | Listings et tabulations (annexes) | Tableaux générés depuis l'instantané, sans PII | — (annexe du rapport signé) | DOCX, PDF/A ; CSV en usage interne seulement |
| `TPL-M2-SIGCHANGE` | Contenu de l'avis de changement important | Enjeu émergent, fondement, impact clinique, évaluations canadiennes, mesures et calendrier. **Le formulaire officiel s'obtient par courriel et le texte y est reporté ; un remplissage PDF automatique est à confirmer.** | approved (PSQ), submitted | PDF/A |
| `TPL-M2-FOREIGN` | Contenu de l'avis de mesure étrangère | Champs obligatoires et recommandés de REQ-M2-024, mention « décision à venir » le cas échéant. Formulaire officiel obtenu par courriel ; formulaire en ligne pour les BPF ou la qualité. | approved (PSQ), submitted | PDF/A |
| `TPL-M2-FOREIGN-FU` | Suivi d'une mesure étrangère | Mesures décidées et calendrier | approved, submitted | PDF/A |
| `TPL-M2-SIG-VALID` | Fiche de validation d'un signal | Source, connaissance antérieure, force de la preuve, pertinence clinique, décision | reviewed (PSQ) | PDF/A |
| `TPL-M2-SIG-ASSESS` | Rapport d'évaluation d'un signal | Contexte, méthodes, série de cas, exposition et taux, littérature, plausibilité, classe, conclusion, recommandations | authored, reviewed (PSQ), approved | DOCX, PDF/A |
| `TPL-M2-MINUTES` | Procès-verbal de réunion d'innocuité | Participants, signaux revus, décisions | approved | PDF/A |
| `TPL-M2-RMP-CSA` | Addenda canadien au PGR | D'après le gabarit publié par Santé Canada ([page du gabarit ACS](https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/guidance-submission-risk-management-plans-policy-overview/canadian-specific-addendum-template.html) ; **contenu non ouvert, à confirmer**) | authored, approved | DOCX, PDF/A |
| `TPL-M2-RMP-SUMMARY` | Résumé du PGR (FR et EN) | Préoccupations, PV, atténuation | approved | PDF/A |
| `TPL-M2-RMP-NTR` | Note au réviseur du PGR (module 1.3.8.2) | Gabarit Santé Canada (**à confirmer**) | approved | PDF/A |
| `TPL-M2-CSO-TRMP` | PGR ciblé propre aux opioïdes | 4 sections obligatoires : spécification de sécurité (données canadiennes), plan de PV (surveillance passive insuffisante), plan d'atténuation (matériel, préautorisation publicitaire), évaluation de l'atténuation ; tableau des collaborateurs | authored, reviewed, approved | DOCX, PDF/A |
| `TPL-M2-HPRC` | Communication sur les risques | **Gabarit normalisé de Santé Canada, obligatoire, à importer.** Filigrane « ÉBAUCHE », date et version sur les brouillons ; Verdana 11 ; 3 pages au plus ; versions FR et EN | approved (pv_head), signée par Biomed | DOCX (brouillon), PDF (version finale signée) |
| `TPL-M2-HPRC-DIST` | Rapport de diffusion à 14 j | Groupes ciblés, date, méthodes, nombre de destinataires | approved | PDF/A |
| `TPL-M2-INSPECTION-INDEX` | Index du paquet d'inspection | Liste horodatée des rapports, signaux, exécutions de veille, avis et accusés | — | PDF/A |

Règles d'export :

- Toute version exportée pour soumission est la version signée et verrouillée ; son hachage SHA-256 figure en pied de page et dans `DocumentVersion.hash_sha256`.
- Les exports eCTD et non-eCTD (arborescence) relèvent de M6. M2 fournit les PDF/A et les métadonnées (type d'activité réglementaire, **à confirmer avec M6**).

---

## 11. Intégrations externes

| Intégration | Direction | URL / mode | Fréquence | Format | Erreurs et mode dégradé |
|---|---|---|---|---|---|
| Autorités étrangères (22, liste S14) | Entrée | Connecteurs configurables par autorité (`M2ForeignAuthority.sourceUrls`) : flux RSS ou Atom, API publiques ou alertes par courriel. Exemples à vérifier par le lot M2-15 : communications de sécurité de la FDA et openFDA (étiquettes, rappels), faits saillants du PRAC et DHPC de l'EMA, Drug Safety Update de la MHRA, alertes de la TGA, HPC de Swissmedic, ANSM, BfArM, PMDA. **Toutes les URL et API sont à confirmer.** | `checkEveryHours` (24 h par défaut ; maximum 72 h) | XML, JSON, HTML | Échec : 3 tentatives avec délai croissant, puis tâche de **revue manuelle** créée pour le `pv_specialist`, avec capture ou PDF de la page comme preuve. Le cycle n'est considéré comme fait qu'après la preuve. Autorités vétérinaires (APVMA, ACVM, ANMV, BVL, VMD) : désactivation possible avec justification, puisque Biomed n'a pas de produit vétérinaire (**à confirmer**). |
| Concédants et partenaires (Rusan Pharma, etc.) | Entrée et sortie | Courriel structuré ou portail du partenaire. Saisie manuelle dans M2 de l'heure de réception. | Selon l'entente | PDF, courriel | Le rapprochement mensuel des signaux et mesures échangés est une tâche planifiée (REQ-M2-019) |
| ERP ou 3PL de Biomed (ventes) | Entrée | Import CSV selon le gabarit `exposure_import_v1.csv` (DIN, mois, unités) | Mensuel ou à la DLP | CSV | Validation du schéma ; refus des lignes inconnues ; le fichier source est haché et conservé |
| Santé Canada (formulaires et gabarits) | Entrée | Formulaires obtenus par courriel (changement important, mesure étrangère, notes au réviseur, gabarit CRPS) et stockés comme gabarits Biomed versionnés | À chaque mise à jour par Santé Canada | PDF, DOCX | Le gabarit périmé est signalé si une nouvelle version est déposée |
| Santé Canada (dépôt) | Sortie | Via M6 : CESG/ESG avec REP (RSA, RSSP, avis, PGR) ; formulaire en ligne (BPF ou qualité) ; courriel (CRPS, secours technique) | À la demande | eCTD ou non-eCTD (M6) | Si M6 est indisponible : procédure manuelle M7. Le dépôt externe est enregistré dans M2 avec l'accusé numérisé |
| Base en ligne de Canada Vigilance | Entrée (facultative) | Consultation non exigée depuis le 19 févr. 2026 ([S33](https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/clarification-section-4-3-reporting-adverse-reactions-marketed-health-products-guidance-notice.html)). Utilisable pour la disproportionnalité ; la disponibilité d'un extrait téléchargeable est **à confirmer**. | Indicateur `m2.cvdb.enabled=false` | — | — |

---

## 12. Piste d'audit et validation

**Éléments audités** (`audit.record`, chaîné par hachage) :

- création, modification et changement d'état de chaque modèle M2 ;
- modification de `awarenessAt`, `receivedAt`, `conclusionAt`, `dueAt` ou de la conclusion sur le changement important (**motif obligatoire**) ;
- génération d'instantané (avec le hachage) ;
- exports et téléchargements de documents ;
- signatures ; soumissions et accusés ;
- désactivation d'une autorité étrangère ; modification d'une règle de détection ou de sa cadence ;
- consultation du journal d'audit par un inspecteur.

**Contrôles de validation propres à M2** (entrées pour M7 : QI/QO/QP) :

1. Les calculs d'échéance sont couverts par des tests unitaires (≥ 80 %), y compris les changements d'heure (mars et novembre), les années bissextiles et les fins de mois.
2. La génération des périodes passe le contrôle « aucun écart ni chevauchement » sur 10 ans simulés.
3. **Reproductibilité** : recompiler avec la même requête `m1Query` et `asOf` donne le même hachage SHA-256.
4. Les signatures sont liées à la version : toute modification après signature crée une nouvelle version et invalide la soumission.
5. Le bouton de soumission d'un RSA est bloqué tant qu'aucune demande ou condition n'est liée.
6. La minuterie de 72 h est calculée côté serveur (pas depuis l'horloge du navigateur) et synchronisée par NTP.
7. Aucune PII n'apparaît dans les instantanés, listings, journaux et courriels (test automatisé par motifs).
8. La séparation des tâches est appliquée aux signatures.
9. La suppression physique est refusée par un déclencheur SQL.
10. Chaque cycle de veille étrangère produit un `SearchRecord`, même avec 0 résultat.
11. **Conservation 25 ans** : `retentionUntil` est calculé et aucune purge n'a lieu avant cette date.

---

## 13. Tests d'acceptation

Fichiers : `apps/api/tests/acceptance/m2/*.feature`. Les données sont synthétiques.

```gherkin
# language: fr
Fonctionnalité: Calendrier des RSA

  Scénario: Première période depuis la première vente, puis périodes sans écart (REQ-M2-001, REQ-M2-002)
    Étant donné la substance "méthylphénidate" avec une IBD au "1998-06-15"
    Et une première vente au Canada du DIN "99999901" le "2027-02-01"
    Quand je génère le calendrier sur 3 périodes
    Alors les périodes sont "2027-02-01 → 2027-06-14", "2027-06-15 → 2028-06-14", "2028-06-15 → 2029-06-14"
    Et aucune période ne dépasse 12 mois
    Et le contrôle d'écart ne signale aucun écart

  Scénario: Calendrier refusé en cas d'écart (REQ-M2-002)
    Étant donné un calendrier existant dont la dernière période se termine le "2028-06-14"
    Quand je crée un nouveau calendrier commençant le "2028-07-01" pour la même substance
    Alors la création est refusée avec le code "GAP_DETECTED"

  Scénario: Échéance de finalisation à 70 jours de la DLP (REQ-M2-009)
    Étant donné un RSA dont la DLP est le "2027-06-14"
    Quand les données sont gelées
    Alors une échéance "M2_HC_ASR_FINALIZE_70D" est créée pour le "2027-08-23"

  Scénario: Un RSA final n'est pas soumis sans demande (REQ-M2-005)
    Étant donné un RSA au statut "final" sans demande liée
    Quand un utilisateur "regulatory_affairs" tente de le soumettre
    Alors la réponse est "409 STATE_CONFLICT" avec le message i18n "m2.errors.asrRequiresRequest"

  Scénario: Avertissement pour un RSSP à moins de 30 jours (REQ-M2-011)
    Étant donné une demande "irsr_request" reçue le "2027-04-01" avec une échéance au "2027-04-20"
    Et l'indicateur "seriousImminentRisk" à faux
    Quand j'enregistre la demande
    Alors un avertissement indique que le délai est inférieur à 30 jours
    Et une tâche "répondre à la lettre (occasion d'être entendu)" est créée

  Scénario: Compilation reproductible (REQ-M2-007, REQ-M2-013)
    Étant donné un RSA gelé et 12 cas synthétiques dans M1 pour la période
    Quand je compile deux fois avec le même "asOf"
    Alors les deux instantanés ont le même hachage SHA-256
    Et l'instantané ne contient aucun champ PII

Fonctionnalité: Changement important
  Scénario: Avis sans tarder, sans RSA joint (REQ-M2-003, REQ-M2-004)
    Étant donné un RSA en rédaction
    Quand le PSQ conclut "significant_change" le "2027-07-02T14:00:00-04:00"
    Alors un avis "BIO-SCN" est créé avec une échéance "M2_HC_SIG_CHANGE_NOTIFY" au "2027-07-05T14:00:00-04:00"
    Et la soumission de l'avis refuse toute pièce jointe de type RSA

Fonctionnalité: Mesures prises à l'étranger
  Scénario: Délai de 72 heures pendant le passage à l'heure d'été (REQ-M2-021)
    Étant donné une mesure FDA de partie A sur l'oxycodone connue le "2027-03-12T10:00:00-05:00"
    Quand la mesure est créée
    Alors l'échéance "M2_HC_FOREIGN_ACTION_72H" est le "2027-03-15T11:00:00-04:00"
    Et des rappels sont planifiés à H+24, H+48, H+60 et H+68

  Scénario: Hors portée seulement avec motif et contre-signature (REQ-M2-020, REQ-M2-023)
    Étant donné une mesure EMA qui vise un ingrédient actif différent
    Quand un "pv_specialist" la classe "out_of_scope" sans motif
    Alors la réponse est "422 VALIDATION"
    Quand il fournit le motif "different_active_ingredient" et une justification
    Alors le statut reste "triaged" jusqu'à la contre-signature d'un PSQ

  Scénario: Avis transmis même sans décision de suivi (REQ-M2-025)
    Étant donné une mesure en portée à 66 heures de son heure 0 sans décision de suivi
    Quand le pv_head approuve l'avis avec "followUpDecisionPending" à vrai
    Alors l'avis contient la mention "décision à venir"
    Et après la soumission une échéance "M2_HC_FOREIGN_FOLLOWUP" est créée

  Scénario: Avis combiné avec le changement important (REQ-M2-026)
    Étant donné une mesure en portée que le PSQ qualifie aussi de changement important
    Quand je génère l'avis avec "combineWithSigChange"
    Alors un seul document est produit
    Et les deux échéances sont satisfaites par la même soumission

  Scénario: Chaque cycle de veille laisse une preuve, même vide (REQ-M2-022)
    Étant donné l'autorité "TGA" avec une veille toutes les 24 h
    Quand le connecteur s'exécute sans résultat
    Alors un "M2ForeignWatchRun" et un "SearchRecord" sont créés avec 0 résultat

Fonctionnalité: Signaux
  Scénario: Validation datée et signée avec justification (REQ-M2-015, REQ-M2-016)
    Étant donné un signal "détecté" sur la substance "tapentadol"
    Quand un "medical_reviewer" le déclare "validé" sans justification
    Alors la réponse est "422 VALIDATION"
    Quand il le valide avec une justification et sa signature électronique
    Alors "validatedAt" et "validationSignatureId" sont renseignés
    Et un événement d'audit est enregistré

  Scénario: Information obligatoire du concédant (REQ-M2-019)
    Étant donné un signal évalué sur un produit sous licence croisée
    Quand le pv_head enregistre la décision sans action "licensor_communication"
    Alors la décision est refusée

  Scénario: Signaux de la période dans le RSA (REQ-M2-017)
    Étant donné 1 signal ouvert, 1 signal clos et 1 signal en cours à la DLP
    Quand je compile le RSA
    Alors la section 15 liste les 3 signaux avec leur statut à la DLP

Fonctionnalité: PGR et communications
  Scénario: Échéance de 90 jours du CSO-tRMP (REQ-M2-030)
    Étant donné un PGR "cso_trmp" pour la méthadone avec une lettre de conditions datée du "2027-09-01"
    Alors l'échéance "M2_HC_CSO_TRMP_90D" est le "2027-11-30"
    Et les échéances à 24, 30 et 48 mois sont créées pour les engagements d'études

  Scénario: Rapport de diffusion de la CRPS à 14 jours (REQ-M2-032)
    Étant donné une CRPS diffusée le "2027-05-10"
    Alors l'échéance "M2_HC_HPRC_DISTRIBUTION_14D" est le "2027-05-24"

  Scénario: Conservation de 25 ans (REQ-M2-012)
    Étant donné un RSA créé le "2027-08-01"
    Alors "retentionUntil" vaut "2052-08-01"
    Et toute tentative de suppression physique échoue

  Scénario: Produit dormant (REQ-M2-010)
    Étant donné un DIN passé au statut "dormant"
    Quand le calendrier est recalculé
    Alors les RSA suivants restent planifiés
```

---

## 14. Lots de travail pour agents Claude Code

Chemins : API `apps/api/src/m2-safety/<sous-dossier>/`, interface `apps/web/app/[locale]/(app)/m2/<écran>/`, worker `apps/worker/src/m2/`.

**Vagues** :

- **Vague 1** : M2-01, puis M2-02.
- **Vague 2** : tous les autres lots, en parallèle selon leurs dépendances.
- **Vague 3** : M2-21 et M2-22.

Les lots marqués **P** sont parallélisables entre eux une fois leurs dépendances terminées.

| ID | Titre | Description courte | Dépend de | Fichiers possédés | Estimation (j-agent) | Critères de fin | P |
|---|---|---|---|---|---|---|---|
| M2-01 | Schéma Prisma M2 | Tous les modèles et énumérations du §5, contraintes SQL (CHECK, EXCLUDE, déclencheur anti-DELETE), FK vers core, données d'amorçage (22 autorités, liste du 2026-10-01) | M0 (core.prisma publié) | `packages/db/schema/m2.prisma`, `packages/db/migrations/*_m2_init/`, `packages/db/seed/m2/` | 2 | Migration appliquée en CI ; tests de contraintes ; amorçage idempotent | — |
| M2-02 | Contrats et règles d'échéance | Schémas Zod, événements `safety.*`, règles du §6 avec `computePeriods`, `validateNoGap`, `addHoursUtc` ; demandes DC-M2-01 à DC-M2-04 rédigées | M2-01 | `packages/contracts/src/m2/`, `packages/contracts/events/m2.ts`, `packages/contracts/deadlines/m2.ts`, `docs/contract-requests/2026-11-28-m2-*.md` | 1,5 | Couverture ≥ 90 % sur les calculs ; OpenAPI généré | — |
| M2-03 | Référentiel et calendriers | API et écran « Référentiel » : IBD et preuve, calendriers, aperçu des périodes, approbation par e-sign | M2-02 | `m2-safety/reference/`, `web/m2/reference/` | 2 | Scénarios « Calendrier » verts | P |
| M2-04 | Planificateur RSA (worker) | Création anticipée des rapports, gel à la DLP, échéances 70 j, réaction aux statuts de DIN (M5) | M2-02 | `worker/src/m2/asr-scheduler.ts`, `m2-safety/reports/scheduler/` | 1 | Gel automatique testé ; DIN dormant ou annulé géré | P |
| M2-05 | Jeux d'exposition | Import CSV, calcul en patients-années (DDD), validation, gabarit CSV | M2-02 | `m2-safety/exposure/`, `web/m2/reference/exposure/` | 1,5 | Calculs vérifiés sur 3 cas de test ; méthode et limites obligatoires | P |
| M2-06 | Adaptateur M1 et compilation | Client de l'API agrégée M1 (DC-M2-03), tabulations SOC/PT, situations particulières, listings sans PII, instantané haché | M2-02, contrat M1 | `m2-safety/compilation/`, `m2-safety/adapters/m1/` | 3 | Hachage reproductible ; test anti-PII ; simulation M1 fournie | P |
| M2-07 | Gabarits RSA, RSSP et note au réviseur | `TPL-M2-ASR-CA`, `-ADDENDUM`, `-NTR`, `TPL-M2-IRSR-CA`, `TPL-M2-LINELIST`, champs fusionnés, FR et EN | M2-02, M0 documents | `packages/documents/templates/m2/asr/`, `m2-safety/reports/merge-fields.ts` | 2 | Rendu DOCX et PDF/A de 2 rapports fictifs (FR, EN) | P |
| M2-08 | Flux RSA : revue, signature, conclusion | Machine à états §3.8, e-sign, séparation des tâches, conclusion sur le changement important créant l'avis | M2-04, M2-06, M2-07 | `m2-safety/reports/workflow/`, `web/m2/reports/[id]/` | 2 | Transitions et refus testés ; versions verrouillées | — |
| M2-09 | Demandes de Santé Canada | Registre, compte à rebours, échéance fixe ou provisoire, avertissement « moins de 30 j », lien vers le rapport, soumission M6 | M2-02 | `m2-safety/hc-requests/`, `web/m2/requests/` | 2 | Scénarios RSSP et « soumission sans demande » verts | P |
| M2-10 | Client M6 (soumissions M2) | Création de `Submission` (RSA, RSSP, avis, PGR), consommation des accusés et rejets, `Deadline.met_at` | M2-02, contrat M6 | `m2-safety/adapters/m6/` | 1 | Simulation M6 ; rejet qui rouvre l'échéance | P |
| M2-11 | Registre et cycle des signaux | CRUD, machine à états, grille de priorisation (score), actions, réouverture, information du concédant obligatoire | M2-02 | `m2-safety/signals/`, `web/m2/signals/` | 2,5 | Scénarios « Signaux » verts | P |
| M2-12 | Moteur de détection | Règles (seuil, variation de taux par exposition, liste d'événements désignés, situations particulières ; PRR et ROR désactivés par défaut), exécutions planifiées, revue PSQ | M2-06, M2-11 | `m2-safety/detection/`, `worker/src/m2/detection.ts`, `web/m2/detection/` | 3 | Calculs PRR et ROR testés sur un jeu de référence ; journal d'exécution | — |
| M2-13 | Consommateurs d'événements | `icsr.*`, `literature.*`, `supply.complaint.adverse_event_detected`, `core.presentation.din_status_changed`, `regwatch.cv_extract.loaded` vers des candidats signaux et des calendriers | M2-11 | `m2-safety/consumers/` | 1 | Idempotence (rejouer un événement ne crée pas de doublon) | P |
| M2-14 | Réunions d'innocuité | Ordre du jour généré, procès-verbal `TPL-M2-MINUTES`, cycle de 30 j | M2-11 | `m2-safety/meetings/`, `web/m2/meetings/`, `packages/documents/templates/m2/minutes/` | 0,5 | Procès-verbal signé lié aux signaux | P |
| M2-15 | Veille des autorités étrangères | Paramétrage des 22 autorités, connecteurs RSS, API et courriel (vérification des URL et documentation dans `docs/specs/m2-foreign-sources.md`), filtre par ingrédient, revue manuelle avec preuve, `SearchRecord` | M2-02 | `m2-safety/foreign-watch/`, `worker/src/m2/foreign-watch/`, `web/m2/foreign-watch/` | 2,5 | Au moins 1 connecteur réel testé et les autres en mode manuel ; cycle manqué détecté | P |
| M2-16 | Mesures étrangères (72 h) | Fiche, minuterie serveur, triage avec liste fermée, évaluation PSQ, `TPL-M2-FOREIGN` et `-FU`, canaux (ESG, formulaire en ligne, secours), suivi, avis à M4 | M2-10, M2-15 | `m2-safety/foreign-actions/`, `web/m2/foreign-actions/`, `packages/documents/templates/m2/foreign/` | 2,5 | Scénarios « Mesures étrangères » verts, y compris l'heure d'été | — |
| M2-17 | Avis de changement important | Modèle, `TPL-M2-SIGCHANGE`, échéance, refus du RSA en pièce jointe, avis combiné | M2-10 | `m2-safety/significant-change/`, `web/m2/significant-changes/`, `packages/documents/templates/m2/sigchange/` | 1 | Scénario « Changement important » vert | P |
| M2-18 | PGR : registre et documents | Versions, ACS, résumés FR et EN, note au réviseur, préoccupations liées aux signaux, transitions et soumission | M2-10 | `m2-safety/rmp/`, `web/m2/rmps/`, `packages/documents/templates/m2/rmp/` | 2 | Cycle complet d'un PGR fictif ; nouvelle version avec suivi des modifications | P |
| M2-19 | Engagements PGR et CSO-tRMP | Engagements, règles de 90 j, annuelles et de 24, 30 et 48 mois, plan conjoint (collaborateurs), gabarit `TPL-M2-CSO-TRMP` | M2-18 | `m2-safety/rmp/commitments/`, `packages/documents/templates/m2/cso-trmp/` | 1,5 | Scénario CSO-tRMP vert ; alertes de retard | — |
| M2-20 | Communications sur les risques | Flux CRPS, chemin critique (S26), versions bilingues, liste de diffusion, rapport à 14 j | M2-10 | `m2-safety/risk-comms/`, `web/m2/risk-communications/`, `packages/documents/templates/m2/hprc/` | 2 | Scénario 14 j vert ; refus d'utiliser le gabarit CRPS sans approbation | P |
| M2-21 | Tableau de bord, indicateurs et paquet d'inspection | `/m2`, `/m2/calendar`, `/kpis`, paquet ZIP PDF/A avec index | M2-08, M2-11, M2-16 | `m2-safety/dashboard/`, `m2-safety/inspection/`, `web/m2/(dashboard)/`, `web/m2/calendar/`, `web/m2/inspection/` | 2 | Indicateurs vérifiés sur un jeu fixe ; recherche en moins de 2 s | P (avec M2-22) |
| M2-22 | Acceptation et E2E | Fichiers `.feature` du §13, Playwright (parcours RSA, mesure étrangère, signal), matrice REQ vers les tests | tous | `apps/api/tests/acceptance/m2/`, `apps/web/tests/e2e/m2/`, `docs/validation/m2-trace.csv` | 2 | 100 % des REQ-M2 couverts ; CI verte | P (avec M2-21) |

**Demandes de contrat à ouvrir par M2-02** :

- **DC-M2-01** : ajout de `HC_MHPD` à `Submission.authority` : **acceptée** ; `HC_OSIP` : **refusée** (le bureau destinataire d'une transaction CESG est porté par le XML REP, pas par l'autorité ; PGR = `HC_MHPD`, à confirmer, voir `annexes/QUESTIONS_OUVERTES.md`).
- **DC-M2-02** : unités `hours`, `business_days` et `months`, et `fixedDueAt` : **acceptée avec modification** (formes de calcul de M0 §6.1, dont `explicit` et `offset_before`).
- **DC-M2-03** : API agrégée des cas (M1) : **acceptée** (`GET /api/v1/m1/aggregate/cases`, lot M1-32).
- **DC-M2-04** : qualification PSQ : **acceptée** sous forme de désignation `RegulatoryRole = qhp` sur `Person` ; la liste `m2.qhpRoles` reste le repli tant qu'aucune désignation n'existe.

Décisions consignées dans `04_registres_transverses.md` §1.

---

## 15. Questions ouvertes

1. **Santé Canada.** Peut-on couvrir dans un seul RSA plusieurs DIN de même substance (teneurs ou formes différentes) ? La ligne directrice n'en dit rien.
2. **Santé Canada.** Pour un générique sous licence croisée, le PBRER mondial du concédant accompagné d'un addenda canadien de Biomed est-il acceptable comme RSA de Biomed ?
3. **Santé Canada.** Convention de la DLP : le RSA se termine-t-il la veille de l'anniversaire de l'IBD ? Une première période plus courte (de la première vente à la première DLP) est-elle acceptable ?
4. **Santé Canada.** « Sans tarder » (changement important) : existe-t-il une attente chiffrée ? La valeur provisoire est de 72 h.
5. **Santé Canada.** C.01.050 : l'heure 0 court-elle dès la connaissance par le concédant ou un tiers mandaté (par exemple Rusan), ou seulement dès la réception par Biomed ? Par prudence, le système retient la connaissance par le tiers lorsque l'entente lui confie la veille.
6. **Santé Canada.** Les autorités vétérinaires de la liste sont-elles à surveiller par un titulaire qui n'a que des produits à usage humain ?
7. **Santé Canada.** Bio-Hydromorphone inj. (usage hospitalier) est-il exempté du CSO-tRMP (administration sous supervision) ? La buprénorphine/naloxone et le tapentadol sont-ils des opioïdes « à priorité élevée » ? Biomed peut-elle se joindre au CSO-tRMP du concédant ou d'un plan conjoint ?
8. **Santé Canada.** Quel est le contenu de la ligne directrice PGR consolidée annoncée pour l'automne 2026 (intégration du CSO-tRMP) et quel est le texte de C.01.701 et de C.01.053 ?
9. **Santé Canada.** Faut-il obtenir les formulaires officiels (changement important, mesures étrangères, notes au réviseur, gabarit CRPS) ? Ont-ils des champs remplissables ? Peuvent-ils être générés par la plateforme ?
10. **Santé Canada et M6.** Quels types d'activité réglementaire et quel destinataire (DPSC, BSPI) indiquer pour chaque dépôt via CESG ?
11. **Fournisseurs.** Quelles sources officielles lisibles par machine existent pour chacune des 22 autorités (RSS, API) ? Ce point doit être vérifié par le lot M2-15.
12. **Biomed.** Quelles sources de ventes utiliser (ERP, 3PL) ? Les DDD retenues par substance, et l'exposition mondiale du concédant est-elle disponible ?
13. **Biomed.** Valider les cibles internes (validation des signaux en 30 j, évaluations en 30, 60 ou 90 j, triage des mesures étrangères en 4 h, suivi en 30 j, réunions mensuelles) et les rédiger dans une SOP.
14. **Biomed.** Désigner le ou les PSQ (pharmacien(ne) PharmD) et leurs suppléants pour couvrir les 72 h, fins de semaine comprises (astreinte).

---

## 16. Sources

Toutes ces pages ont été consultées le **2026-11-28**.

| Réf. | Titre | URL |
|---|---|---|
| S1 | RAD, art. C.01.018 : rapport de synthèse annuel | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.018.html |
| S2 | RAD, art. C.01.016 à C.01.020.1 (page 48) : C.01.019 RSSP, C.01.020 tenue de dossiers | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/page-48.html |
| S3 | RAD, art. C.01.050 : renseignements, risque grave (mesures étrangères) | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.050.html |
| S4 | RAD, art. C.01.052 et C.01.053 : évaluations et activités ordonnées (LAD 21.31 et 21.32) | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.052.html |
| S5 | RAD, art. C.01.014.21 : conditions (opioïdes de catégorie B) | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/section-C.01.014.21.html |
| S6 | Loi sur les aliments et drogues, art. 21 à 21.91 (loi de Vanessa) | https://laws-lois.justice.gc.ca/fra/lois/F-27/page-3.html |
| S7 | Guidance on preparing and submitting summary reports for marketed drugs and NHPs : Overview (modifiée le 2026-10-01) | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products.html |
| S8 | Idem : Preparing annual summary reports under the FDR (modifiée le 2026-09-04) | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/preparing-annual-summary-reports-fdr.html |
| S9 | Idem : Submitting annual summary reports | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/submitting-annual-summary-reports.html |
| S10 | Idem : Issue-related and interim summary reports | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/issue-related-interim-summary-reports.html |
| S11 | Idem : Definitions and resources | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/preparing-submitting-summary-reports-marketed-drugs-natural-health-products/definitions-resources.html |
| S12 | Avis : Updated guidance on preparing and submitting summary reports (2026-09-04 ; en vigueur le 2026-10-01) | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/updated-guidance-preparing-submitting-summary-reports-marketed-drugs-natural-health-products-notice.html |
| S13 | Aviser Santé Canada des mesures prises dans les pays étrangers : document d'orientation (modifié le 2026-10-01) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/demandes-presentations/lignes-directrices/profil-mesures-prises-pays-etrangers/document-reference.html |
| S14 | Liste des autorités réglementaires étrangères, parties A, B et C (2026-10-01) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/demandes-presentations/lignes-directrices/aviser-mesures-prises-pays-etrangers/liste-pays.html |
| S15 | Formulaire en ligne : mesures étrangères BPF, qualité ou rappel (cité par S13, non ouvert) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/demandes-presentations/formulaires/measures-securite-etrangers-risque-sante.html |
| S16 | Submitting risk management plans guidance document : Overview (en vigueur le 2025-07-01) | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/guidance-submission-risk-management-plans-policy-overview.html |
| S17 | Idem : When to provide an RMP | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/guidance-submission-risk-management-plans-policy-overview/when-provide.html |
| S18 | Idem : Preparing and submitting an RMP | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/guidance-submission-risk-management-plans-policy-overview/preparing-submitting.html |
| S19 | New agile regulatory provisions and updated guidance for RMPs : Notice (modifié le 2026-11-19) | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/new-agile-regulatory-provisions-updated-guidance-document-submitting-risk-management-plans-notice.html |
| S20 | Submission of targeted RMPs and commitments for prescription opioid-containing products (CSO-tRMP), 2018, modifiée le 2020-12-14 | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/submission-targeted-rm-plans-commitments-prescription-opioid-containing-products-guidance-industry/document.html |
| S21 | Draft guidance : Submitting RMPs, Opioid products | https://www.canada.ca/en/health-canada/programs/consultation-proposed-agile-regulations-guidance-licensing-drugs-medical-devices/submitting-risk-management-plans/opioid-products.html |
| S22 | Liste des opioïdes, parties A et B (modifiée le 2022-01-14) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/rapports-publications/medeffet-canada/liste-opioides.html |
| S23 | Lignes directrices sur les bonnes pratiques de pharmacovigilance (GUI-0102) : aperçu (2026-05-22) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102.html |
| S24 | GUI-0102 : Système de pharmacovigilance | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/systeme-pharmacovigilance.html |
| S25 | GUI-0102 : Règlement | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html |
| S26 | Guidance to MAHs on issuing health product risk communications : Timelines (2022-05-25) | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/guidance-market-authorization-holders-on-issuing-health-product-risk-communications/timelines.html |
| S27 | Idem : Roles, responsibilities and process | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/guidance-market-authorization-holders-on-issuing-health-product-risk-communications/roles-responsibilities-process.html |
| S28 | ICH E2C(R2) : Periodic Benefit-Risk Evaluation Report | https://database.ich.org/sites/default/files/E2C_R2_Guideline.pdf |
| S29 | ICH E2E : Pharmacovigilance Planning (2004) | https://database.ich.org/sites/default/files/E2E_Guideline.pdf |
| S30 | CIOMS Working Group VIII : Practical Aspects of Signal Detection in Pharmacovigilance (2010) | https://cioms.ch/working_groups/working-group-viii/ |
| S31 | EMA, GVP Module IX : Signal management (Rév. 1) | https://www.ema.europa.eu/en/documents/scientific-guideline/guideline-good-pharmacovigilance-practices-gvp-module-ix-signal-management-rev-1_en.pdf |
| S32 | Reporting adverse reactions to marketed health products : Guidance document for industry (2018, page modifiée le 2026-02-19) | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html |
| S33 | Avis : Clarification de la section 4.3 (critères d'exclusion pour l'identification du produit ; balayage de la base de Canada Vigilance non exigé), 2026-02-19 | https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements/clarification-section-4-3-reporting-adverse-reactions-marketed-health-products-guidance-notice.html |
