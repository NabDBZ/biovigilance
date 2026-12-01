# M7 — Qualité, validation du système et conformité (BPV, Loi 25)

> Propriétaire : agent F. Dépend de tous les modules (M0 à M6), qu'il observe sans les modifier.
> Date de référence : 28 novembre 2026. Paquet de code : `apps/api/src/m7-quality`, `apps/worker/src/m7`, `apps/web/app/[locale]/quality`, `tools/traceability`, `docs/validation/**`.

---

## 1. Objectif et périmètre

M7 démontre et maintient l'état validé de BioVigil et le système qualité de pharmacovigilance de Biomed. Il couvre la validation fondée sur le risque (URS → spécifications → IQ/OQ/PQ), la matrice de traçabilité générée depuis les `REQ` et les tests, la gestion des changements, la revue périodique, les déviations et les CAPA. Il couvre aussi la bibliothèque de PNF et la formation, la préparation aux inspections BPV (GUI-0063, mode « inspecteur »), la Loi 25 (EFVP, incidents, registre, communications hors Québec) et le plan de continuité.
**Hors périmètre :** le contenu des PNF (rédigé par Biomed dans M0 `documents`) ; la qualité des produits sous les BPF (lots, libération) ; la sécurité des locaux du RSD ; l'exploitation TI (sauvegardes, supervision), dont M7 ne conserve que les preuves.
**Principe :** BioVigil est un logiciel sur mesure (GAMP catégorie 5) qui appuie des processus de pharmacovigilance critiques. Un système de PV critique non validé est une observation de risque 2 (GUI-0063) : aucune mise en production d'une fonction de PV sans rapport de validation approuvé par l'AQ.

---

## 2. Exigences réglementaires

Remarque : l'Annexe 11 (GUI-0050) vise les BPF. Elle est appliquée ici comme référentiel, parce que GUI-0102 exige la validation des systèmes de PV selon leur criticité sans détailler la méthode. GAMP 5 est un guide de bonne pratique de l'industrie, et non un texte réglementaire.

| REQ | Exigence (en clair) | Base | Délai / fréquence | Source (URL consultée) | Statut |
|---|---|---|---|---|---|
| REQ-M7-001 | L'application est validée et l'infrastructure TI qualifiée. Remplacer une opération manuelle ne doit ni réduire la qualité ni accroître le risque global. | Annexe 11, Principes | Avant la production | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/annexe-11-lignes-directrices-systemes-informatises-gui-0050.html | confirmé |
| REQ-M7-002 | La gestion des risques s'applique à tout le cycle de vie (sécurité des patients, intégrité des données). L'étendue de la validation repose sur une évaluation documentée. | Annexe 11 §1 | Cycle de vie | idem | confirmé |
| REQ-M7-003 | Les rôles du détenteur du processus, du détenteur du système et des TI sont définis. Les qualifications et les accès sont adaptés. | Annexe 11 §2 | Continu | idem | confirmé |
| REQ-M7-004 | Une entente officielle lie chaque tiers (hébergeur, Microsoft Entra ID, M365, fournisseur de télécopie, intégrateur). Le fournisseur est évalué et audité selon le risque. Les informations sur son système qualité sont à la disposition des inspecteurs. | Annexe 11 §3 | Avant l'usage, puis périodiquement | idem | confirmé |
| REQ-M7-005 | La documentation de validation couvre le cycle de vie. Les changements et les écarts constatés pendant la validation sont enregistrés. | Annexe 11 §4.1-4.2 | Chaque version | idem | confirmé |
| REQ-M7-006 | On tient un inventaire à jour des systèmes et une description des systèmes critiques (flux de données, interfaces, sécurité). | Annexe 11 §4.3 | Continu | idem | confirmé |
| REQ-M7-007 | Les exigences utilisateur (URS) sont fondées sur le risque et traçables tout au long du cycle de vie. | Annexe 11 §4.4 | Chaque version | idem | confirmé |
| REQ-M7-008 | Système sur mesure : évaluation officielle et rapports sur la qualité et la performance à chaque étape. | Annexe 11 §4.6 | Chaque étape | idem | confirmé |
| REQ-M7-009 | Les tests couvrent les limites des paramètres et des données et le traitement des erreurs. Les outils de test automatisés et les environnements sont justifiés. | Annexe 11 §4.7 | Chaque version | idem | confirmé |
| REQ-M7-010 | Une migration de données (import de la documentation antérieure, changement de base) préserve la valeur et la signification des données. | Annexe 11 §4.8 ; GUI-0102 (fusions, migrations) | Chaque migration | idem ; https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/good-manufacturing-practices/guidance-documents/pharmacovigilance-guidelines-0102/pharmacovigilance-system.html | confirmé |
| REQ-M7-011 | Les échanges électroniques comportent des contrôles intégrés. Une donnée critique saisie à la main fait l'objet d'une seconde vérification (deuxième personne ou moyen électronique validé). | Annexe 11 §5-6 ; PIC/S PI 041-1 §9.7 | Chaque saisie critique | idem ; https://picscheme.org/docview/4234 | confirmé |
| REQ-M7-012 | Sauvegardes régulières ; restauration validée et vérifiée périodiquement. Les sauvegardes couvrent les métadonnées et les pistes d'audit et sont conservées dans un lieu physiquement distinct. | Annexe 11 §7 ; PI 041-1 §9.9 | Quotidien ; restauration trimestrielle (01_architecture) | idem | confirmé |
| REQ-M7-013 | On peut produire des copies imprimées lisibles, avec les métadonnées et l'historique des changements. | Annexe 11 §8 ; PI 041-1 §9.9 | Sur demande | idem | confirmé |
| REQ-M7-014 | La piste d'audit consigne les modifications et suppressions, avec les motifs. Elle reste activée et verrouillée et est revue selon un programme fondé sur le risque (ciblé et aléatoire), intégré à l'auto-inspection. | Annexe 11 §9 ; PI 041-1 §9.6, 9.8 | Fréquence fixée dans le rapport de validation | idem | confirmé |
| REQ-M7-015 | Tout changement, y compris de configuration, est contrôlé : documenté, évalué pour son impact, approuvé, daté. Un changement important peut exiger une revalidation. | Annexe 11 §10 ; GUI-0102 (contrôle des changements, validation) | Chaque changement | idem | confirmé |
| REQ-M7-016 | Une évaluation périodique confirme l'état validé : fonctionnalités, déviations, incidents, mises à jour, rapports. | Annexe 11 §11 | Périodique (fréquence selon le risque) | idem | confirmé |
| REQ-M7-017 | L'accès est restreint aux personnes autorisées. Les créations, modifications et retraits d'accès sont enregistrés. Le compte administrateur n'est pas utilisé pour les opérations courantes. | Annexe 11 §12 ; PI 041-1 §9.3 | Continu ; revue des accès | idem | confirmé |
| REQ-M7-018 | Tout incident est signalé et évalué. La cause fondamentale d'un incident critique est recherchée et alimente les CAPA. | Annexe 11 §13 | Chaque incident | idem | confirmé |
| REQ-M7-019 | La signature électronique équivaut à la signature manuscrite. Elle est liée de façon permanente au document, avec la date et l'heure. Un enregistrement signé puis modifié apparaît non signé. | Annexe 11 §14 ; PI 041-1 §9.5 | Chaque signature | idem | confirmé |
| REQ-M7-020 | La continuité des processus critiques est assurée en cas de panne (système manuel de secours). Le délai de reprise est fondé sur le risque, et les dispositions sont documentées et testées. | Annexe 11 §16 ; GUI-0102 (plan de continuité) | Test périodique | idem | confirmé |
| REQ-M7-021 | Les archives restent accessibles, lisibles et intègres. Après un changement majeur, la récupération est garantie et testée. | Annexe 11 §17 ; PI 041-1 §9.9 | Chaque changement majeur | idem | confirmé |
| REQ-M7-022 | Les données respectent ALCOA+ : attribuables, lisibles, contemporaines, originales, exactes, complètes, cohérentes, durables et disponibles. | PI 041-1 §2.3, 7.4-7.5 | Continu | https://picscheme.org/docview/4234 | confirmé |
| REQ-M7-023 | Une copie conforme électronique est faite par voie électronique avec ses métadonnées. Pas de PDF quand des métadonnées seraient perdues. | PI 041-1 §7.7 | Chaque copie | idem | confirmé |
| REQ-M7-024 | Les systèmes hybrides (papier + électronique) sont déconseillés. S'ils sont utilisés (mode dégradé), l'interface manuelle est contrôlée, avec une vérification secondaire et la conservation des originaux. | PI 041-1 §9.10, §5.3.3 | En mode dégradé | idem | confirmé |
| REQ-M7-025 | Les systèmes électroniques de PV sont validés selon leur criticité. Les règles d'automatisation critiques (évaluation ou soumission des EI, état du flux, qualité des données) font l'objet d'une évaluation des risques. Les changements matériels et logiciels passent par le contrôle des changements, qui fixe l'étendue de la revalidation. | GUI-0102 (en vigueur le 22 mai 2026), « Validation of computerized systems » | Chaque version | URL GUI-0102 ci-dessus | confirmé |
| REQ-M7-026 | Chaque procédure écrite (PNF) porte un identifiant unique, est revue périodiquement et garde son historique (version, motifs, date d'effet). Elle est approuvée et signée. Le personnel est formé **avant** la date d'effet d'une révision, et on garde la preuve que la procédure est suivie. | GUI-0102, « Written procedures » | Révision périodique | idem | confirmé |
| REQ-M7-027 | Une déviation planifiée est approuvée avant d'être appliquée. Une déviation non planifiée est documentée rapidement et analysée (recherche d'un défaut systémique, cause fondamentale), avec CAPA et évaluation de son efficacité. Des contrôles de qualité des données et une analyse des tendances détectent les écarts. | GUI-0102, « Deviations », « Quality control » | Chaque déviation | idem | confirmé |
| REQ-M7-028 | Le dossier du personnel comprend l'organigramme, les qualifications, les descriptions de tâches de PV et les dossiers de formation. Il désigne la personne responsable de la PV et son suppléant et nomme les professionnels de la santé qualifiés (QHCP). La formation est continue et vise aussi les ventes, le service à la clientèle et l'information médicale. | GUI-0102, « Personnel and training » | Continu | idem | confirmé |
| REQ-M7-029 | Les ententes de PV sont écrites, signées et datées, avec les éléments requis (rôles, produits, délais d'échange, sous-traitance, droit d'audit, dossiers), et revues périodiquement. Chaque partie à une licence croisée répond de ses propres DIN. | GUI-0102, « Contractual agreements » | Revue périodique | idem | confirmé |
| REQ-M7-030 | Les audits internes sont faits par du personnel indépendant de la PV, selon une fréquence fondée sur le risque. La direction revoit les constats, et chaque CAPA a un échéancier et un suivi. | GUI-0102, « Audits » | Selon le programme | idem | confirmé |
| REQ-M7-031 | Le plan de continuité fondé sur le risque couvre les absences, les brèches TI, les pannes, les sinistres, les urgences sanitaires et les migrations (avec piste d'audit et évaluation d'impact). | GUI-0102, « Business continuity plan » | Revue et test périodiques | idem | confirmé |
| REQ-M7-032 | Classification des observations BPV : critique (risque 1, y compris fraude et falsification), majeure (risque 2), autre (risque 3), avec cote C ou NC. Exemples : système de PV critique non validé = risque 2 ; absence de sauvegardes = 3 ; plan de continuité inadéquat = 3 ; dossiers non conservés 25 ans = 2 (↑) ; falsification = 1 ; PNF incomplètes = 3 ; personnel non formé avant d'agir = 3. Chaque observation exige des CAPA. | GUI-0063 (en vigueur le 22 mai 2026) | Inspection | https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/good-manufacturing-practices/guidance-documents/risk-classification-pharmacovigilance-observations-0063/risk-rating.html ; …/sample-observations.html | confirmé |
| REQ-M7-033 | Les dossiers de PV se conservent 25 ans et doivent être accessibles dans les 72 h. | Ligne directrice sur la déclaration des EI ; RAD C.01.020 | 25 ans / 72 h | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html | confirmé |
| REQ-M7-034 | Loi 25 : la personne qui a la plus haute autorité est responsable de la protection des renseignements personnels (délégation écrite possible). Son titre et ses coordonnées sont publiés sur le site Web. | Loi sur le privé, art. 3.1 | Permanent | https://www.legisquebec.gouv.qc.ca/fr/document/lc/P-39.1 | confirmé |
| REQ-M7-035 | Des politiques de gouvernance encadrent la conservation, la destruction, les rôles et les plaintes. Elles sont approuvées par le responsable et publiées sous une forme simple. | art. 3.2 | Permanent | idem | confirmé |
| REQ-M7-036 | Une EFVP est faite pour tout projet d'acquisition, de développement ou de refonte d'un système d'information qui touche des renseignements personnels. Le responsable est consulté dès le début. | art. 3.3 | Avant la mise en production ; à chaque refonte | idem | confirmé |
| REQ-M7-037 | En cas d'incident de confidentialité, on prend des mesures pour réduire le risque. S'il y a un risque de préjudice sérieux, on avise **avec diligence** la Commission d'accès à l'information et les personnes concernées. | art. 3.5, 3.6 ; Règlement A-2.1, r. 3.1, art. 3 à 6 | « Avec diligence » | idem ; https://www.legisquebec.gouv.qc.ca/fr/document/rc/A-2.1,%20r.%203.1 | confirmé |
| REQ-M7-038 | L'évaluation du risque de préjudice tient compte de la sensibilité, des conséquences appréhendées et de la probabilité d'usage préjudiciable, après consultation du responsable. | art. 3.7 | Chaque incident | idem | confirmé |
| REQ-M7-039 | Le registre des incidents contient les 8 éléments du règlement. Il est tenu à jour, conservé au moins 5 ans et transmis à la Commission sur demande. | art. 3.8 ; Règlement, art. 7-8 | ≥ 5 ans | idem | confirmé |
| REQ-M7-040 | Avant de communiquer des renseignements personnels hors du Québec, ou d'y confier leur conservation ou leur traitement, on fait une EFVP (sensibilité, finalité, protection, régime juridique) et une entente écrite. | art. 17 | Avant chaque communication | URL art. 3.1 | confirmé |
| REQ-M7-041 | Une fois les fins accomplies, les renseignements sont détruits ou anonymisés, sous réserve d'un délai de conservation légal (ici 25 ans pour la PV). | art. 23 | Fin de conservation | idem | confirmé |
| REQ-M7-042 | Approche GAMP 5 (2e éd.) : pensée critique, approche fondée sur le risque et centrée sur le patient. Les catégories 3 à 5 forment un continuum. Méthodes agiles, tests non scriptés et automatisés et dossiers d'outils peuvent remplacer une partie de la documentation formelle. Fournisseurs infonuagiques (SaaS, IaaS, PaaS) évalués. | ISPE GAMP 5, 2e éd. (guide de l'industrie) | Cycle de vie | https://ispe.org/pharmaceutical-engineering/january-february-2023/what-you-need-know-about-gampr-5-guide-2nd-edition | confirmé (résumé ISPE ; guide complet non consulté) |

---

## 3. Processus métier

### 3.1 Cycle de validation d'une version (fondé sur le risque)
1. **Planifier** : le plan de validation (PV-BIOVIGIL) fixe le périmètre, les rôles, les environnements (dev → CI → validation → production), les critères d'acceptation et la stratégie de test.
2. **Évaluer les risques** : pour chaque fonction, l'impact GxP (patient, conformité, intégrité des données), la probabilité et la détectabilité donnent une classe de risque (élevé, moyen, faible) et, de là, l'effort de test.
3. **URS** : chaque `REQ-M<n>-NNN` (section 2 des specs) devient ou alimente une exigence utilisateur (URS). Biomed ajoute les URS métier (`URS-NNN`).
4. **Spécifications** : les sections 3 à 11 des specs de module tiennent lieu de spécifications fonctionnelles et de conception. Le hachage git de chaque spec est figé par version.
5. **IQ** (automatisée) : l'infrastructure-as-code est déployée dans l'environnement de validation. On vérifie les versions, les images (empreintes), les migrations, la configuration, la région canadienne, le chiffrement, les sauvegardes actives et l'horloge NTP.
6. **OQ** : tests d'acceptation Gherkin et e2e automatisés (preuves : rapports JUnit, captures, journaux), plus des scripts manuels pour ce qui ne s'automatise pas (connecteurs externes en environnement d'essai, signatures, impressions).
7. **PQ** : scénarios métier de bout en bout exécutés par les utilisateurs désignés (PV, RQ, AR) sur des données synthétiques, en environnement de validation, puis pilote encadré.
8. **Matrice de traçabilité** : générée automatiquement (REQ ↔ URS ↔ spec ↔ test ↔ résultat ↔ version), puis revue et signée par l'AQ.
9. **Rapport de validation (VSR)** : écarts, déviations de validation, risques résiduels, fréquence de revue de la piste d'audit (PI 041-1 §9.3), décision de mise en production. Signatures `reviewed` (détenteur du système) et `approved` (AQ).
10. **Mise en production** : seulement si le VSR est `approved` ; l'événement `validation.release.approved` est publié. Le pipeline de déploiement refuse sans lui.
11. **Exploitation** : changements, incidents, revues de piste d'audit et d'accès, revue périodique, puis retrait (archivage et lisibilité des données).

### 3.2 Changement (`M7ChangeRequest.status`)

| État | Événement | État suivant | Rôle | Contrôle |
|---|---|---|---|---|
| — | création (avec lien PR/ticket) | `draft` | tout utilisateur interne | Description, motif |
| `draft` | soumission | `impact_assessment` | demandeur | Champs requis |
| `impact_assessment` | analyse terminée | `pending_approval` | admin_system + détenteur du processus | Impact GxP, REQ touchés (calcul auto depuis la matrice), étendue de revalidation, EFVP requise ? |
| `pending_approval` | approbation | `approved` | qa (+ pv_head si la PV est touchée) | Signature `approved` |
| `pending_approval` | refus | `rejected` | qa | Raison |
| `approved` | déploiement en validation et tests verts | `verified` | système + qa | Tests de régression ciblés réussis ; écarts traités |
| `verified` | mise en production | `implemented` | admin_system | `validation.release.approved` |
| `implemented` | revue post-implantation | `closed` | qa | Efficacité vérifiée ; documentation à jour |
| `draft`..`approved` | urgence | `emergency_implemented` | admin_system + pv_head | Approbation rétrospective en 2 jours ouvrables (règle interne) |

### 3.3 Déviation → CAPA
`opened` → `under_investigation` (cause fondamentale, défaut systémique ?) → `capa_required` | `closed_no_capa` (justifié) ; CAPA : `planned` → `in_progress` → `implemented` → `effectiveness_check` → `closed` | `reopened`. Une déviation planifiée exige l'approbation avant application (REQ-M7-027).

### 3.4 Incident de confidentialité (Loi 25)
1. **Signalement** (tout utilisateur, ou automatique depuis M0 : accès refusé répété, export massif, envoi courriel au mauvais destinataire).
2. **Confinement** et mesures immédiates (art. 3.5).
3. **Évaluation du risque** (art. 3.7 : sensibilité, conséquences, probabilité), avec avis du responsable.
4. **Inscription au registre** dès la prise de connaissance (8 éléments, art. 7 du règlement).
5. **S'il y a un risque de préjudice sérieux** : avis à la CAI (11 éléments, art. 3) et aux personnes (6 éléments, art. 5), « avec diligence ». Avis public au besoin (art. 6). Compléments à la CAI (art. 4).
6. **Clôture** : CAPA, mise à jour du registre, conservation d'au moins 5 ans.

| État | Événement | Suivant | Rôle | Contrôle |
|---|---|---|---|---|
| — | signalement | `reported` | tous | Pas de PII dans le texte libre (masquage) |
| `reported` | triage | `contained` | privacy_officer (rôle délégué), qa | Mesures consignées |
| `contained` | évaluation signée | `assessed_low` / `assessed_serious` | privacy_officer | Grille art. 3.7 ; avis du responsable |
| `assessed_serious` | avis envoyés | `notified` | privacy_officer | Avis CAI + personnes (ou motif de report : enquête criminelle) |
| `assessed_low` / `notified` | CAPA terminées | `closed` | privacy_officer + qa | Registre complet |

Le rôle `privacy_officer` est ajouté au RBAC (DC-M7-01 acceptée, `01_architecture.md` §6).

### 3.5 Inspection BPV
1. Avis d'inspection reçu → `InspectionEvent` (`announced`) ; tableau de préparation GUI-0063 ; salle documentaire constituée.
2. Ouverture → sessions `read_only_auditor` limitées dans le temps et au périmètre (mode inspecteur).
3. Chaque demande de l'inspecteur est consignée, assignée et fournie (cible ≤ 72 h pour les dossiers de PV, REQ-M7-033 ; même jour en pratique).
4. Avis de fin d'inspection → saisie des observations (risque 1, 2 ou 3, catégorie GUI-0063), de la cote C ou NC et des CAPA (toutes les observations ; risque 1 en priorité).
5. Réponse dans le délai de la lettre (non fixé par GUI-0063, à saisir), puis suivi des CAPA.

### 3.6 Continuité (plateforme indisponible)

| Niveau | Déclencheur | Mesures |
|---|---|---|
| N1 | Indisponibilité < 4 h ouvrables | Attente ; consignation |
| N2 | 4 à 24 h, ou échéance réglementaire < 48 h | Activation de la **trousse hors ligne** : liste de travail de secours (export chiffré quotidien), formulaires papier ou PDF (CIOMS I, FRM-0356, pertes et vols), fiches de contacts et de canaux (M6), registre manuel des réceptions |
| N3 | > 24 h, ou risque sur un délai de 15 jours (`01_architecture.md` §7) | Processus manuel complet selon PNF-CSV-006 : déclarations par les canaux de repli de M6, numérotation manuelle réservée, signatures manuscrites |
| Retour | Plateforme rétablie et vérifiée (IQ abrégée) | Saisie rétrospective marquée `retro_entry`, vérifiée par une seconde personne (Annex 11 §6) ; originaux papier numérisés en copie conforme ; rapprochement signé ; déviation ouverte |

---

## 4. Rôles et permissions

`privacy_officer` : rôle du RBAC (DC-M7-01 acceptée). Tant qu'aucune personne n'est désignée, il est assumé par `qa` avec une délégation écrite du responsable de la protection.

| Action | admin_system | pv_head | pv_specialist | qp_rsd | qa | regulatory_affairs | medical_reviewer | read_only_auditor | privacy_officer* |
|---|---|---|---|---|---|---|---|---|---|
| Voir la validation et la matrice | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Rédiger un plan, une URS ou un script de test | ✓ | ✓ | — | — | ✓ | ✓ | — | — | — |
| Exécuter un script OQ/PQ | ✓ (OQ) | ✓ (PQ) | ✓ (PQ) | ✓ (PQ) | — | ✓ (PQ) | ✓ (PQ) | — | — |
| Approuver un VSR ou une matrice | — | revue | — | — | ✓ | — | — | — | — |
| Créer une demande de changement | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | ✓ |
| Approuver un changement | — | ✓ (si PV) | — | ✓ (si RSD) | ✓ | — | — | — | ✓ (si RP) |
| Ouvrir une déviation | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | ✓ |
| Clore une déviation ou une CAPA | — | — | — | — | ✓ | — | — | — | — |
| Gérer la bibliothèque de PNF | — | ✓ (PV) | — | ✓ (RSD) | ✓ | ✓ (RA) | — | — | ✓ (RP) |
| Attester une formation | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | ✓ |
| Gérer la matrice de formation | — | ✓ | — | ✓ | ✓ | — | — | — | — |
| Ouvrir une session inspecteur | — | ✓ | — | ✓ (BSC) | ✓ | — | — | — | — |
| Démasquer une PII pour un inspecteur | — | ✓ (avec raison) | — | — | — | — | — | — | ✓ |
| Consulter en mode inspecteur | — | — | — | — | — | — | — | ✓ (périmètre et durée limités) | — |
| Faire une EFVP | ✓ (TI) | contribue | — | — | ✓ | — | — | — | ✓ |
| Gérer les incidents et le registre Loi 25 | — | lecture | — | — | ✓ | — | — | — | ✓ |
| Activer ou désactiver le plan de continuité | ✓ | ✓ | — | ✓ | ✓ | — | — | — | — |
| Consigner un test de restauration | ✓ | — | — | — | revue | — | — | — | — |

Séparation des tâches : l'auteur d'un script ne peut pas en être le seul réviseur ; l'exécutant d'un test ne l'approuve pas ; un audit interne de la PV est fait par une personne hors de la PV (REQ-M7-030).

---

## 5. Modèle de données du module

Trois fichiers pour réduire les conflits entre lots parallèles : `packages/db/schema/m7_validation.prisma`, `m7_quality.prisma` et `m7_privacy.prisma`. DC-M7-03 acceptée : plusieurs fichiers par module sont permis s'ils portent le préfixe du module (`m7_*.prisma`, `01_architecture.md` §3). Les tables référencent sans les redéfinir : `User`, `Person`, `Organization`, `Partner`, `Document`, `DocumentVersion`, `Signature`, `AuditEvent`, `Deadline`, `Task`, `Attachment`. Les champs marqués `PII` sont chiffrés au repos et masqués par défaut.

### 5.1 `m7_validation.prisma`
```prisma
enum M7RiskClass   { high medium low }
enum M7GampCategory { cat1 cat3 cat4 cat5 }
enum M7TestType    { iq oq pq unit e2e acceptance manual }
enum M7TestResult  { pass fail blocked not_run }
enum M7ReqStatus   { confirmed to_confirm withdrawn }

model M7SystemInventoryItem {          // Annexe 11 §4.3
  id               String  @id @db.Uuid
  name             String                    // BioVigil, Entra ID, M365, AS2, télécopieur, S3, Postgres…
  supplierId       String? @db.Uuid
  gampCategory     M7GampCategory
  gxpImpact        Boolean
  personalInfo     Boolean                   // déclenche une EFVP (Loi 25 art. 3.3)
  hostingRegion    String?                   // ex. "Canada East (Québec)" / "Canada Central (Toronto)"
  descriptionDocId String? @db.Uuid          // description du système (flux, interfaces, sécurité)
  ownerProcessId   String  @db.Uuid          // User détenteur du processus
  ownerSystemId    String  @db.Uuid          // User détenteur du système
  validationStatus String  @default("not_validated") // not_validated | validated | revalidation_required | retired
  lastPeriodicReviewAt DateTime? @db.Timestamptz
  nextPeriodicReviewAt DateTime? @db.Timestamptz
}

model M7RiskAssessment {
  id            String  @id @db.Uuid
  systemId      String  @db.Uuid
  functionRef   String                    // ex. "M1.expedited_submission"
  hazard        String
  severity      Int                       // 1-5
  probability   Int                       // 1-5
  detectability Int                       // 1-5
  riskClass     M7RiskClass
  controls      String
  reqCodes      String[]
  documentVersionId String? @db.Uuid      // évaluation signée
  createdAt     DateTime @default(now()) @db.Timestamptz
}

model M7Requirement {                   // registre des REQ, généré depuis les specs
  code            String   @id           // REQ-M1-001
  module          String                 // M1…M7
  text            String
  basis           String
  timing          String?
  sourceUrl       String
  status          M7ReqStatus
  specPath        String                 // docs/specs/modules/M1_*.md
  specGitBlob     String                 // hachage de la spec à l'import
  riskClass       M7RiskClass?
  firstSeenAt     DateTime @db.Timestamptz
  lastChangedAt   DateTime @db.Timestamptz
  withdrawnAt     DateTime? @db.Timestamptz
}

model M7UserRequirement {               // URS métier ajoutées par Biomed
  id          String  @id @db.Uuid
  code        String  @unique            // URS-001
  text        String
  reqCodes    String[]                   // REQ couverts
  riskClass   M7RiskClass
  approvedVersionId String? @db.Uuid
}

model M7TestCase {
  id          String  @id @db.Uuid
  key         String  @unique            // chemin + nom du scénario
  type        M7TestType
  filePath    String
  title       String
  reqCodes    String[]                   // extraits des étiquettes @REQ-…
  manualScriptVersionId String? @db.Uuid // script OQ/PQ manuel (DocumentVersion)
  active      Boolean @default(true)
}

model M7TestExecution {
  id           String  @id @db.Uuid
  testCaseId   String  @db.Uuid
  releaseId    String  @db.Uuid
  environment  String                    // ci | validation | production(smoke)
  result       M7TestResult
  executedAt   DateTime @db.Timestamptz
  executedById String?  @db.Uuid         // null si automatisé (compte CI)
  ciRunUrl     String?
  commitSha    String
  evidenceRefs String[]                  // JUnit, captures, journaux (S3 WORM)
  reviewedById String?  @db.Uuid
  deviationId  String?  @db.Uuid
  @@index([releaseId, result])
}

model M7Release {
  id            String  @id @db.Uuid
  version       String  @unique            // semver
  commitSha     String
  imageDigests  Json
  validationPlanVersionId String? @db.Uuid
  vsrVersionId  String? @db.Uuid           // rapport de validation signé
  matrixSnapshotId String? @db.Uuid
  status        String  @default("candidate") // candidate | validated | released | rejected | rolled_back
  deployedValidationAt DateTime? @db.Timestamptz
  releasedAt    DateTime? @db.Timestamptz
}

model M7TraceabilitySnapshot {
  id            String  @id @db.Uuid
  releaseId     String  @db.Uuid
  generatedAt   DateTime @db.Timestamptz
  jsonRef       String                     // docs/validation/traceability/matrix-<version>.json (+ S3)
  csvRef        String
  documentVersionId String? @db.Uuid       // DOCX/PDF-A signé
  sha256        String
  stats         Json                       // {reqTotal, covered, failing, uncovered, toConfirm}
}

model M7ChangeRequest {
  id              String  @id @db.Uuid
  number          String  @unique            // BIO-CR-2027-0001
  title           String
  description     String
  reason          String
  category        String                     // minor | major | emergency | configuration | infrastructure
  status          String  @default("draft")
  gxpImpact       Boolean
  impactedReqCodes String[]
  revalidationScope String?
  privacyImpact   Boolean @default(false)    // EFVP requise ?
  linkedPrUrls    String[]
  targetReleaseId String? @db.Uuid
  requestedById   String  @db.Uuid
  approvedSignatureIds String[] @db.Uuid
  implementedAt   DateTime? @db.Timestamptz
  closedAt        DateTime? @db.Timestamptz
}

model M7PeriodicReview {
  id           String  @id @db.Uuid
  systemId     String  @db.Uuid
  periodFrom   DateTime @db.Date
  periodTo     DateTime @db.Date
  inputs       Json                         // incidents, changements, déviations, revues de piste d'audit, accès, restaurations
  conclusion   String                       // remains_validated | actions_required | revalidation_required
  documentVersionId String? @db.Uuid
  dueAt        DateTime @db.Timestamptz
  completedAt  DateTime? @db.Timestamptz
}

model M7AuditTrailReview {
  id            String  @id @db.Uuid
  scope         String                       // module/entité
  method        String                       // targeted | random
  sampleQuery   Json
  sampleSize    Int
  hashChainOk   Boolean                      // vérification de la chaîne de hachage M0
  findings      String?
  reviewerId    String  @db.Uuid
  reviewedAt    DateTime @db.Timestamptz
  deviationId   String? @db.Uuid
}

model M7AccessReview {
  id           String  @id @db.Uuid
  periodTo     DateTime @db.Date
  usersChecked Int
  removals     Int
  findings     String?
  reviewerId   String  @db.Uuid
  reviewedAt   DateTime @db.Timestamptz
}

model M7BackupRestoreTest {
  id            String  @id @db.Uuid
  performedAt   DateTime @db.Timestamptz
  backupDate    DateTime @db.Timestamptz
  scope         String                     // db | objets | pistes d'audit
  rtoMinutes    Int
  rpoMinutes    Int
  integrityOk   Boolean                    // nombres d'enregistrements, hachages, chaîne d'audit
  evidenceRefs  String[]
  performedById String @db.Uuid
  reviewedById  String? @db.Uuid
}
```

### 5.2 `m7_quality.prisma`
```prisma
model M7Deviation {
  id            String  @id @db.Uuid
  number        String  @unique            // BIO-DEV-2027-0001
  planned       Boolean
  source        String                     // process | validation | audit | inspection | continuity | system_incident
  description   String                     // aucune PII patient
  entityRef     String?                    // lien vers l'enregistrement touché
  detectedAt    DateTime @db.Timestamptz
  rootCause     String?
  systemic      Boolean?
  impactAssessment String?
  status        String  @default("opened")
  approvedBeforeAt DateTime? @db.Timestamptz // déviation planifiée
  ownerId       String  @db.Uuid
  closedAt      DateTime? @db.Timestamptz
}

model M7Capa {
  id             String  @id @db.Uuid
  number         String  @unique           // BIO-CAPA-2027-0001
  sourceType     String                    // deviation | audit | inspection | periodic_review | privacy_incident | complaint
  sourceId       String  @db.Uuid
  gvpRiskLevel   Int?                      // 1, 2, 3 (inspection)
  actionType     String                    // corrective | preventive
  description    String
  ownerId        String  @db.Uuid
  dueAt          DateTime @db.Timestamptz
  implementedAt  DateTime? @db.Timestamptz
  effectivenessCriteria String
  effectivenessCheckedAt DateTime? @db.Timestamptz
  effective      Boolean?
  status         String  @default("planned")
}

model M7Sop {                               // bibliothèque de PNF
  id               String  @id @db.Uuid
  code             String  @unique         // PNF-PV-001
  family           String                  // PV | QA | CSV | RSD | RA | PRP
  titleFr          String
  titleEn          String
  documentId       String  @db.Uuid        // Document (type SOP) dans M0
  currentVersionId String? @db.Uuid        // DocumentVersion en vigueur
  effectiveDate    DateTime? @db.Date
  reviewIntervalMonths Int @default(24)
  nextReviewAt     DateTime? @db.Date
  ownerId          String  @db.Uuid
  platformFeatures String[]                // écrans et fonctions BioVigil qui appliquent la PNF
  regulatoryRefs   String[]                // REQ-…
  status           String  @default("planned") // planned | draft | effective | under_revision | retired
}

model M7TrainingRequirement {               // matrice rôle × PNF
  id        String  @id @db.Uuid
  sopId     String  @db.Uuid
  role      String                         // rôle RBAC ou fonction (ventes, service à la clientèle…)
  mandatory Boolean @default(true)
  blocksFunction String?                   // permission bloquée tant que la formation n'est pas faite
}

model M7TrainingAssignment {
  id              String  @id @db.Uuid
  userId          String  @db.Uuid
  sopId           String  @db.Uuid
  sopVersionId    String  @db.Uuid
  assignedAt      DateTime @db.Timestamptz
  dueAt           DateTime @db.Timestamptz // ≤ date d'effet (REQ-M7-026)
  completedAt     DateTime? @db.Timestamptz
  method          String?                  // read_and_understand | session | quiz | practical
  score           Int?
  signatureId     String? @db.Uuid         // attestation : signification `acknowledged` (DC-M7-02 acceptée)
  trainerId       String? @db.Uuid
  status          String  @default("assigned") // assigned | completed | overdue | waived
  @@unique([userId, sopVersionId])
}

model M7Qualification {                     // REQ-M7-028
  id              String  @id @db.Uuid
  personId        String  @db.Uuid
  jobDescriptionVersionId String? @db.Uuid
  cvDocumentId    String? @db.Uuid
  pvDesignation   String?                  // pv_responsible | pv_alternate | qhcp | qp_rsd | aqp_rsd
  validFrom       DateTime @db.Date
  validTo         DateTime? @db.Date
}

model M7Supplier {                          // REQ-M7-004
  id              String  @id @db.Uuid
  organizationId  String  @db.Uuid          // FK Organization
  partnerId       String? @db.Uuid          // FK Partner (si partenaire PV ou qualité)
  serviceType     String                    // hosting | idp | email | fax | as2 | pv_vendor | licensor | cmo | 3pl
  agreementDocIds String[] @db.Uuid         // contrat, entente qualité, SDEA, entente Loi 25
  qualificationStatus String @default("pending") // pending | qualified | conditional | disqualified
  lastAuditAt     DateTime? @db.Date
  nextReviewAt    DateTime? @db.Date
  dataOutsideQuebec Boolean @default(false) // déclenche l'art. 17
}

model M7Audit {
  id           String  @id @db.Uuid
  type         String                       // internal | supplier | partner_pv
  scope        String
  auditorPersonId String @db.Uuid           // indépendant de la PV (contrôle applicatif)
  plannedAt    DateTime @db.Date
  performedAt  DateTime? @db.Date
  reportVersionId String? @db.Uuid
  managementReviewedAt DateTime? @db.Date
}

model M7AuditFinding {
  id        String @id @db.Uuid
  auditId   String @db.Uuid
  severity  String                          // critical | major | minor (aligné GUI-0063)
  category  String                          // catégorie GUI-0063
  text      String
  capaId    String? @db.Uuid
}

model M7InspectionEvent {
  id            String  @id @db.Uuid
  authority     String                      // HC_GVP | HC_GMP | HC_OCS | other
  announcedAt   DateTime? @db.Timestamptz
  startAt       DateTime? @db.Timestamptz
  endAt         DateTime? @db.Timestamptz
  inspectors    Json                        // noms et titres (renseignements professionnels)
  exitNoticeVersionId String? @db.Uuid
  rating        String?                     // C | NC
  responseDueAt DateTime? @db.Timestamptz   // délai de la lettre
  responseSentSubmissionId String? @db.Uuid // FK Submission (M6)
  status        String  @default("announced")
}

model M7InspectionObservation {
  id          String  @id @db.Uuid
  inspectionId String @db.Uuid
  number      String
  riskLevel   Int                           // 1 | 2 | 3
  upgraded    Boolean @default(false)
  repeat      Boolean @default(false)
  category    String                        // catégorie GUI-0063
  text        String
  responseText String?
  capaIds     String[] @db.Uuid
}

model M7InspectorRequest {
  id            String  @id @db.Uuid
  inspectionId  String  @db.Uuid
  requestedAt   DateTime @db.Timestamptz
  description   String
  assigneeId    String  @db.Uuid
  dueAt         DateTime @db.Timestamptz    // ≤ 72 h (REQ-M7-033)
  providedAt    DateTime? @db.Timestamptz
  providedRefs  String[]
}

model M7InspectorSession {
  id            String  @id @db.Uuid
  inspectionId  String? @db.Uuid
  userId        String  @db.Uuid            // compte read_only_auditor
  scopeModules  String[]
  startsAt      DateTime @db.Timestamptz
  endsAt        DateTime @db.Timestamptz
  openedById    String  @db.Uuid
  justification String
  revokedAt     DateTime? @db.Timestamptz
}

model M7ContinuityActivation {
  id            String  @id @db.Uuid
  level         String                      // N1 | N2 | N3
  startedAt     DateTime @db.Timestamptz
  endedAt       DateTime? @db.Timestamptz
  declaredById  String  @db.Uuid
  reason        String
  offlineKitVersion String?
  backlogCount  Int?
  reconciliationVersionId String? @db.Uuid
  deviationId   String? @db.Uuid
}

model M7ContinuityTest {
  id           String @id @db.Uuid
  performedAt  DateTime @db.Timestamptz
  type         String                       // tabletop | technical | full
  result       String
  reportVersionId String? @db.Uuid
}
```

### 5.3 `m7_privacy.prisma`
```prisma
model M7PrivacyImpactAssessment {           // EFVP (art. 3.3, 17)
  id             String  @id @db.Uuid
  number         String  @unique            // BIO-EFVP-2027-001
  trigger        String                     // new_system | redesign | outside_quebec | new_supplier | new_purpose
  subjectRef     String                     // système, fournisseur ou flux
  dataCategories String[]                   // santé (ICSR), identification, coordonnées professionnelles…
  destinations   String[]                   // ex. "Inde (Rusan Pharma)", "États-Unis (FDA ESG en transit)", "Ontario"
  legalRegimeAssessment String?             // art. 17 : régime juridique de l'État destinataire
  risks          Json
  measures       Json                       // contractuelles, techniques
  responsableConsultedAt DateTime? @db.Timestamptz
  conclusion     String?                    // adequate | adequate_with_measures | not_adequate
  documentVersionId String? @db.Uuid        // EFVP signée
  status         String  @default("draft")
  nextReviewAt   DateTime? @db.Date
}

model M7CrossBorderTransfer {               // art. 17
  id            String  @id @db.Uuid
  supplierId    String? @db.Uuid
  destination   String
  purpose       String
  efvpId        String  @db.Uuid
  agreementDocVersionId String @db.Uuid     // entente écrite
  activeFrom    DateTime @db.Date
  activeTo      DateTime? @db.Date
}

model M7PrivacyIncident {                   // registre (règlement, art. 7)
  id                 String  @id @db.Uuid
  number             String  @unique        // BIO-INC-RP-2027-001
  infoDescription    String                 // 1° renseignements visés (ou motif)
  circumstances      String                 // 2° brève description des circonstances
  occurredFrom       DateTime? @db.Timestamptz // 3° date ou période (approx.)
  occurredTo         DateTime? @db.Timestamptz
  awareAt            DateTime @db.Timestamptz  // 4° prise de connaissance
  affectedCount      Int?                   // 5° nombre de personnes (approx.)
  affectedCountApprox Boolean @default(false)
  riskAssessment     String?                // 6° éléments menant à la conclusion
  seriousHarmRisk    Boolean?
  caiNoticeAt        DateTime? @db.Timestamptz // 7° dates des avis
  personsNoticeAt    DateTime? @db.Timestamptz
  publicNotice       Boolean  @default(false)
  publicNoticeReason String?
  measures           String?                // 8° mesures prises
  responsableConsultedAt DateTime? @db.Timestamptz
  status             String  @default("reported")
  retentionUntil     DateTime @db.Date      // ≥ 5 ans (REQ-M7-039)
  linkedPvCaseRef    String?                // si l'incident touche un ICSR (sans PII ici)
}

model M7PrivacyNotice {
  id          String  @id @db.Uuid
  incidentId  String  @db.Uuid
  recipient   String                         // cai | person | public | other_body
  sentAt      DateTime @db.Timestamptz
  documentVersionId String @db.Uuid
  channelSubmissionId String? @db.Uuid       // FK Submission (M6) si envoyé par M6
}
```

**Demandes de contrat M0 (toutes tranchées le 2026-11-28, `04_registres_transverses.md` §1 : 01, 02, 03, 04 et 05 acceptées ; 06 satisfaite par l'événement existant `core.audit.chain_verification_failed`) :** DC-M7-01 (rôle `privacy_officer`) ; DC-M7-02 (signification `acknowledged` pour les attestations de formation, ou réutilisation de `reviewed` si M0 refuse) ; DC-M7-03 (plusieurs fichiers Prisma par module) ; DC-M7-04 (`Partner.partner_type` + `it_vendor`, sinon `M7Supplier` suffit) ; DC-M7-05 (`Submission.authority` + `CAI` pour les avis Loi 25).

---

## 6. Règles d'échéance

Codes dans `packages/contracts/deadlines/m7.ts`. Les délais marqués « interne » sont des choix prudents de Biomed, non imposés par un texte, et paramétrables.

| RULE_CODE | Jour 0 | Délai (jours civils) | Rappels | Escalade | Preuve |
|---|---|---|---|---|---|
| `M7_RELEASE_GATE` | Candidat de version | Avant la mise en production (bloquant) | — | Le pipeline refuse le déploiement | `M7Release.vsrVersionId` signé `approved` |
| `M7_PERIODIC_REVIEW` | Dernière revue | 365 j (risque élevé) / 730 j (moyen) (interne ; Annex 11 §11) | J-60, J-30, J-5, J0 | qa → pv_head | `M7PeriodicReview.completedAt` |
| ~~`M7_SOP_REVIEW`~~ | **Retirée (doublon)** : la revue périodique des PNF utilise `CORE_DOC_PERIODIC_REVIEW` de M0, avec `DocumentTypePolicy(sop).periodic_review_months = 24` paramétrée par M7 | — | — | — | — |
| `M7_TRAINING_BEFORE_EFFECTIVE` | Approbation d'une version de PNF | Avant la date d'effet (REQ-M7-026) | J-10, J-5, J-2 | Gestionnaire → qa ; option : blocage de la fonction | `M7TrainingAssignment.completedAt` ≤ date d'effet |
| `M7_NEW_HIRE_TRAINING` | Attribution d'un rôle | Avant la première action dans la fonction (interne) | J+2, J+5 | Gestionnaire | Formation complétée |
| `M7_DEVIATION_INVESTIGATION` | `detectedAt` | 30 j (interne) | J-10, J-2 | qa | Cause fondamentale signée |
| `M7_CAPA_PLAN` | Création de la CAPA | 30 j ; 5 j si risque 1 GVP (interne) | J-5, J-2 | qa → direction | Plan approuvé |
| `M7_CAPA_EFFECTIVENESS` | `implementedAt` | 90 j (interne) | J-10 | qa | Vérification d'efficacité |
| `M7_EMERGENCY_CHANGE_RETRO` | `emergency_implemented` | 2 jours ouvrables (interne) | J+1 | qa | Approbation rétrospective |
| `M7_AUDIT_TRAIL_REVIEW` | Dernière revue | 30 j (fonctions à risque élevé), 90 j (autres) (interne ; PI 041-1 §9.8) | J-5 | qa | `M7AuditTrailReview` |
| `M7_ACCESS_REVIEW` | Dernière revue | 90 j (interne) | J-10 | admin_system → qa | `M7AccessReview` |
| `M7_RESTORE_TEST` | Dernier test | 90 j (trimestriel, `01_architecture.md` §7 ; règle unique, reprend `CORE_BACKUP_RESTORE_TEST`) | J-14 | admin_system → qa | `M7BackupRestoreTest` |
| `M7_CONTINUITY_TEST` | Dernier test | 365 j (interne) | J-30 | qa | `M7ContinuityTest` |
| `M7_SUPPLIER_REVIEW` | Dernière revue | 365 j (élevé) / 730 j (autres) (interne) | J-30 | qa | Fournisseur requalifié |
| `M7_PV_AGREEMENT_REVIEW` | Signature de l'entente | 24 mois (interne ; GUI-0102 : revue périodique) | J-60 | pv_head | Revue signée |
| `M7_INSPECTOR_REQUEST` | `requestedAt` | ≤ 72 h (REQ-M7-033) ; cible même jour (interne) | +4 h, +24 h | pv_head | `providedAt` |
| `M7_INSPECTION_RESPONSE` | Réception de l'avis de fin | Délai de la lettre (à saisir) ; 15 j par défaut prudent (interne) | J-7, J-3 | pv_head → direction | Réponse transmise (M6) |
| `M7_PRIVACY_INCIDENT_ASSESS` | `awareAt` | 72 h pour évaluer le risque (interne ; la loi dit « avec diligence ») | +24 h, +48 h | privacy_officer → responsable | `riskAssessment` signé |
| `M7_PRIVACY_NOTICE` | Conclusion « préjudice sérieux » | 72 h (interne ; « avec diligence ») | +24 h | responsable | `M7PrivacyNotice` CAI + personnes |
| `M7_INCIDENT_REGISTER_RETENTION` *(classe de conservation `RetentionClassDef` de M0, pas une échéance : INT-10)* | `awareAt` | ≥ 5 ans ; destruction impossible avant | — | — | `retentionUntil` |
| `M7_EFVP_BEFORE_GO_LIVE` | Changement ou système avec `personalInfo=true` | Avant la mise en production (bloquant) | — | Le pipeline refuse le déploiement | EFVP `approved` |
| `M7_EFVP_REVIEW` | Approbation de l'EFVP | 24 mois ou à chaque refonte (interne) | J-30 | privacy_officer | EFVP révisée |

---

## 7. API

Préfixe `/api/v1/m7`. Toutes les écritures passent par `audit.record` ; les signatures, par `esign`.

| Méthode | Chemin | Rôle | Entrée | Sortie | Événements |
|---|---|---|---|---|---|
| GET/POST/PATCH | `/systems[/:id]` | qa, admin_system | élément d'inventaire | élément | `validation.system.updated` |
| GET/POST | `/systems/:id/risk-assessments` | qa, admin_system, pv_head | évaluation | évaluation | — |
| POST | `/requirements/sync` | compte CI | `{specFiles[{path, gitBlob, content}]}` | `{added, changed, withdrawn}` | `validation.requirement.changed` |
| GET | `/requirements` | tous | filtres (module, statut, couverture) | liste | — |
| POST | `/tests/sync` | compte CI | `{commitSha, testCases[], junitReports[]}` | `{testCases, executions}` | `validation.tests.ingested` |
| POST | `/releases` | compte CI | `{version, commitSha, imageDigests}` | release `candidate` | `validation.release.created` |
| POST | `/releases/:id/traceability` | compte CI, qa | — | `M7TraceabilitySnapshot` (JSON, CSV, DOCX/PDF-A) | `validation.traceability.generated` |
| GET | `/releases/:id/gate` | pipeline (compte de service) | — | `{allowed, reasons[]}` (VSR, EFVP, REQ non couverts) | — |
| POST | `/releases/:id/vsr/sign` | qa | `esign approved` | release `validated` | `validation.release.approved` |
| POST | `/connectors/:channel/qualify` | qa | `{oqExecutionIds[]}` | qualification | `validation.connector.qualified` (consommé par M6) |
| GET/POST/PATCH | `/manual-tests[/:id]/executions` | exécutants désignés | résultats, preuves | exécution | — |
| CRUD | `/changes` ; POST `/changes/:id/(submit|approve|reject|verify|implement|close)` | §4 | demande | demande | `quality.change.status_changed` |
| CRUD | `/deviations` ; `/capas` | §4 | — | — | `quality.deviation.opened`, `quality.capa.due_soon`, `quality.capa.closed` |
| CRUD | `/sops` ; POST `/sops/:id/effective` | §4 | PNF + version | PNF | `quality.sop.effective` |
| GET/PUT | `/training/matrix` | pv_head, qp_rsd, qa | matrice rôle × PNF | matrice | `training.matrix.updated` |
| GET | `/training/me` ; POST `/training/assignments/:id/complete` | tous | `{method, score?}` + `esign` | attribution | `training.assignment.completed` |
| CRUD | `/qualifications`, `/suppliers`, `/audits`, `/audits/:id/findings` | qa, pv_head | — | — | `quality.audit.finding_created` |
| CRUD | `/periodic-reviews`, `/audit-trail-reviews`, `/access-reviews`, `/restore-tests` | qa, admin_system | — | — | `validation.periodic_review.completed` |
| CRUD | `/inspections`, `/inspections/:id/(requests|observations)` | pv_head, qa, qp_rsd | — | — | `inspection.observation.recorded` |
| POST | `/inspections/:id/sessions` ; DELETE `/sessions/:id` | pv_head, qa, qp_rsd | `{userId, scopeModules, startsAt, endsAt, justification}` | lien `InspectionEvent` ↔ `InspectionSession` : **délègue à M0** `POST /api/v1/m0/inspection-sessions` (M0 tient la session, la garde de périmètre et le journal des consultations ; INT-08) | `inspection.session.started` / `.revoked` |
| ~~POST~~ | ~~`/inspector/unmask`~~ | — | **Retiré (doublon)** : utiliser M0 `POST /api/v1/m0/pii/unmask` (motif `inspection`, approbation `pv_head`) | — | — |
| GET | `/dashboards/gvp` | tous (lecture), read_only_auditor | période | indicateurs GUI-0063 (§9) | — |
| CRUD | `/privacy/efvp`, `/privacy/transfers` | privacy_officer, qa, admin_system | — | — | `privacy.efvp.approved` |
| CRUD | `/privacy/incidents` ; POST `/privacy/incidents/:id/(assess|notify|close)` | privacy_officer, qa ; signalement : tous | — | — | `privacy.incident.reported`, `privacy.incident.serious_harm_assessed` |
| GET | `/privacy/register/export` | privacy_officer | — | registre PDF/A + CSV (pour la CAI) | (audité) |
| POST | `/continuity/activations` ; PATCH `/:id/close` | admin_system, pv_head, qp_rsd, qa | `{level, reason}` | activation | `continuity.plan.activated` / `.deactivated` |
| GET | `/continuity/offline-kit` | pv_head, qp_rsd, qa | — | trousse (PDF/A chiffré) | (audité) |

---

## 8. Événements

**Publiés :** `validation.requirement.changed` `{code, change: added|changed|withdrawn, specGitBlob}` ; `validation.tests.ingested` `{commitSha, count, failed}` ; `validation.traceability.generated` `{releaseId, stats}` ; `validation.release.approved` `{releaseId, version, vsrVersionId}` ; `validation.connector.qualified` `{channel, authority, environment, validationRecordId}` ; `quality.change.status_changed` `{changeId, from, to}` ; `quality.deviation.opened` `{deviationId, source}` ; `quality.capa.due_soon` / `.closed` ; `quality.sop.effective` `{sopId, versionId, effectiveDate}` ; `training.assignment.created` / `.completed` / `.overdue` `{userId, sopVersionId}` ; `inspection.session.started` / `.revoked` ; `inspection.observation.recorded` `{inspectionId, riskLevel, category}` ; `privacy.incident.reported` / `.serious_harm_assessed` `{incidentId}` (sans PII) ; `privacy.efvp.approved` ; `continuity.plan.activated` / `.deactivated` `{activationId, level}`.

**Consommés** (lecture seule, pour les indicateurs et les déclencheurs) :

| Événement | Producteur | Usage M7 |
|---|---|---|
| `core.deadline.met` / `.missed` | M0 | Indicateurs de respect des délais par catégorie GUI-0063 ; un délai manqué ouvre une déviation |
| `icsr.case.submitted`, `icsr.message.rejected` | M1 | Délai des ICSR, taux de rejet |
| `safety.report.*`, `safety.signal.*`, `safety.foreign_action.notified` | M2 | ASR et signaux préparés à temps |
| `literature.run.completed` | M3 | Veille documentée |
| `supply.recall.*`, `supply.shortage.*`, `supply.rsd_incident.*`, `supply.rsd_monthly_report.submitted` | M4 | Indicateurs de conformité |
| `submission.receipt.confirmed`, `submission.channel.outage_declared` | M6 | Preuves ; une panne propose l'activation de la continuité |
| `core.audit.chain_verification_failed` | M0 (existant ; DC-M7-06 satisfaite) | Incident critique → déviation + CAPA |
| `core.user.role_granted` / `core.user.role_revoked` | M0 | Revue des accès |
| `core.document_version.status_changed` (`documentType = sop`, `to = signed`) | M0 | Crée les attributions de formation |

---

## 9. Écrans

| Écran | Contenu | Actions |
|---|---|---|
| **Inventaire des systèmes** | Systèmes, catégorie GAMP, impact GxP, RP, région d'hébergement, état validé, prochaine revue | Créer, évaluer les risques, lancer une revue périodique |
| **Registre des exigences** | REQ par module (statut, couverture, dernier résultat), URS liées | Filtrer « non couvert », « à confirmer », « en échec » |
| **Matrice de traçabilité** | REQ ↔ URS ↔ spec (hachage) ↔ tests ↔ résultats ↔ version ; statistiques | Générer, comparer deux versions, signer (QA), exporter |
| **Versions et validation** | Candidats, plan de validation, IQ/OQ/PQ, écarts, VSR, barrière | Signer le VSR, rejeter |
| **Exécution de tests manuels** | Script pas à pas, résultat attendu ou obtenu, preuves | Saisir, joindre, ouvrir une déviation |
| **Changements** | Liste, état, REQ touchés, étendue de revalidation, PR liées | Flux §3.2 |
| **Déviations et CAPA** | Tableaux avec échéances, tendances | Flux §3.3 ; vérification d'efficacité |
| **Bibliothèque de PNF** | Liste §10.2, statut, version en vigueur, prochaine revue, fonctions BioVigil associées | Créer, réviser, rendre effective |
| **Ma formation / matrice de formation** | Attributions, échéances ; matrice rôle × PNF ; taux de conformité | Attester (e-sign), assigner, exempter (raison) |
| **Personnel PV** | Organigramme, responsable PV + suppléant, QHCP, RQ ou RQS, descriptions de tâches | Mettre à jour |
| **Fournisseurs et ententes** | Qualification, ententes (SDEA Rusan…), revue, données hors Québec | Requalifier |
| **Audits** | Programme, rapports, constats, revue de direction | Planifier, consigner |
| **Préparation à l'inspection (GUI-0063)** | Par catégorie GUI-0063 : indicateurs, seuil d'alerte, risque potentiel associé (1, 2 ou 3) si l'écart persiste. Mention : « indicatif ; ne prédit pas la cote de Santé Canada » | Ouvrir une CAPA préventive |
| **Inspection en cours** | Demandes de l'inspecteur (compte à rebours 72 h), documents fournis, sessions actives, observations | Assigner, fournir, révoquer une session |
| **Mode inspecteur** (vue `read_only_auditor`) | Bandeau « Consultation d'inspection » ; navigation limitée au périmètre ; PII masquées ; filigrane sur les exports ; accès à la piste d'audit filtrée | Consulter, exporter (filigrane) |
| **Revues techniques** | Revues de piste d'audit (échantillonnage, chaîne de hachage), revues d'accès, tests de restauration | Consigner, signer |
| **Loi 25 : EFVP** | Questionnaire, destinations, régime juridique, mesures, avis du responsable | Rédiger, approuver |
| **Loi 25 : incidents et registre** | Registre (8 champs), compte à rebours, avis CAI et personnes (gabarits) | Signaler, évaluer, aviser, exporter le registre |
| **Loi 25 : communications hors Québec** | Flux (Rusan en Inde, transit FDA aux États-Unis, régions infonuagiques), ententes | Créer, lier l'EFVP |
| **Continuité** | État (N0 à N3), trousse hors ligne (date du dernier export), file de saisie rétrospective, rapprochement | Activer, désactiver, télécharger la trousse |

**Tableau GUI-0063 : indicateurs minimaux (catégorie → indicateur → risque potentiel indicatif)**

| Catégorie GUI-0063 | Indicateur (source) | Alerte | Risque si non corrigé |
|---|---|---|---|
| Déclaration des EI graves | % d'ICSR graves soumis ≤ 15 j ; nombre non soumis (M0, M1) | < 100 % ; ≥ 1 non soumis | 3 (retard) ; 2 (↑) si non soumis ; 1 si aucun soumis |
| ASR et rapports de cas | ASR préparé à temps ; avis de changement important « sans délai » (M2) | Retard | 3 ; 1 si changement important non notifié |
| Gestion des signaux | Revue des signaux faite à la fréquence prévue (M2, M3) | Aucune revue sur la période | 2 |
| Procédures | PNF PV obligatoires « effective » (§10.2) | PNF manquante | 2 (système absent) ; 3 (incomplète) |
| Système de PV : formation | % de formations complétées avant la date d'effet | < 100 % | 3 ; 2 si personnel clé non qualifié |
| Système de PV : ententes | Ententes PV en vigueur et revues (SDEA) | Échue ou absente | 2 ou 3 |
| Système de PV : systèmes informatisés | Systèmes GxP validés ; restaurations trimestrielles faites | Non validé ; test manqué | 2 (non validé) ; 3 (pas de sauvegarde) |
| Système de PV : continuité | Plan testé dans l'année | Non testé | 3 |
| Tenue des dossiers | Revues de piste d'audit faites ; chaîne de hachage intacte ; demandes servies ≤ 72 h | Écart | 2 (intégrité) ; 1 si falsification |
| Mesures étrangères, étiquetage | Délais M2 et M5 respectés | Retard | 1 (non notifié) |

---

## 10. Documents, gabarits et exports

### 10.1 Gabarits fournis par M7 (M0 `documents`, FR et EN)

| Gabarit | Champs fusionnés | Sortie | Signatures |
|---|---|---|---|
| Plan de validation (PV-BIOVIGIL) | version, périmètre, systèmes, environnements, rôles | DOCX → PDF/A | authored, reviewed, approved (qa) |
| Évaluation des risques | fonctions, cotes, contrôles | DOCX/PDF-A | authored, approved |
| URS consolidées | REQ + URS | DOCX/PDF-A | approved |
| Protocoles IQ/OQ/PQ + scripts manuels | cas, pas, attendus | DOCX/PDF-A | authored, reviewed, approved |
| Rapport IQ automatisé | versions, empreintes, contrôles | PDF/A | reviewed |
| Matrice de traçabilité | instantané | PDF/A + CSV + JSON | reviewed, approved (qa) |
| Rapport de validation (VSR) | résultats, écarts, risques résiduels, fréquence de revue de la piste d'audit | DOCX/PDF-A | reviewed, approved |
| Demande de changement | §5 | PDF/A | approved |
| Fiche de déviation ; fiche CAPA | §5 | PDF/A | approved (qa) |
| Rapport de revue périodique | intrants agrégés | PDF/A | reviewed, approved |
| Attestation de formation ; relevé de formation par personne | attributions | PDF/A | attestation (DC-M7-02) |
| Dossier d'inspection (index de la salle documentaire) | liste des documents | PDF/A | — |
| Réponse aux observations | observations + CAPA | DOCX/PDF-A | approved (pv_head) → M6 |
| EFVP | §5.3 | DOCX/PDF-A | approved (responsable) |
| Avis à la CAI (11 éléments) ; avis aux personnes (6 éléments) | registre | DOCX/PDF-A | approved (responsable) |
| Registre des incidents (export) | 8 champs | PDF/A + CSV | — |
| Trousse de continuité | formulaires, contacts, canaux de repli (M6), liste de travail | PDF/A chiffré | approved (qa) |
| Rapport de rapprochement après panne | saisies rétrospectives, écarts | PDF/A | reviewed, approved |

Toute copie remise à l'inspecteur est une copie conforme (métadonnées incluses, REQ-M7-023), avec un filigrane « Copie pour inspection — nom — date ».

### 10.2 Bibliothèque des PNF que la plateforme doit appuyer
« Appuyer » veut dire : M7 crée l'entrée, la lie aux fonctions BioVigil qui l'appliquent, assigne la formation et suit la revue. Le contenu est rédigé par Biomed.

| Code | Titre | Fonctions BioVigil liées | Base |
|---|---|---|---|
| PNF-PV-001 | Réception, saisie et suivi des effets indésirables (jour 0, critères minimaux) | M1 | GUI-0102 ; ligne directrice EI |
| PNF-PV-002 | Évaluation médicale : gravité, caractère attendu, causalité (QHCP) | M1 | GUI-0102 |
| PNF-PV-003 | Déclaration accélérée (15 j) et transmission E2B ou repli | M1, M6 | C.01.017 |
| PNF-PV-004 | Suivis (*follow-up*) et redémarrage de l'horloge | M1 | Ligne directrice EI |
| PNF-PV-005 | Rapports de synthèse annuels (ASR) et rapports sur un enjeu (IRSR) | M2, M6 | C.01.018-019 |
| PNF-PV-006 | Notification d'un changement important des risques et avantages | M2, M6 | C.01.018 |
| PNF-PV-007 | Gestion des signaux et veille de l'environnement | M2 | GUI-0102 |
| PNF-PV-008 | Veille bibliographique | M3 | GUI-0102 |
| PNF-PV-009 | Mesures étrangères (risque grave) | M2, M5 | RAD |
| PNF-PV-010 | Échec inhabituel d'efficacité | M1 | C.01.017 |
| PNF-PV-011 | Ententes de PV (SDEA) et rapprochement avec les partenaires (Rusan, concédants) | M7 | GUI-0102 |
| PNF-PV-012 | Mise à jour de l'étiquetage pour la sécurité (y compris l'alignement sur le concédant dans les 30 j) | M5 | GUI-0102 ; traitement administratif |
| PNF-PV-013 | Formation PV de tout le personnel (ventes, service à la clientèle, information médicale) | M7 | GUI-0102 |
| PNF-PV-014 | Conservation et récupération des dossiers de PV (25 ans, 72 h) | M0, M7 | C.01.020 |
| PNF-PV-015 | Désignation et suppléance du responsable PV | M7 | GUI-0102 |
| PNF-QA-001 | Maîtrise des documents et des PNF | M0, M7 | GUI-0102 |
| PNF-QA-002 | Formation et qualification | M7 | GUI-0102 |
| PNF-QA-003 | Déviations | M7 | GUI-0102 |
| PNF-QA-004 | CAPA et vérification de l'efficacité | M7 | GUI-0102 |
| PNF-QA-005 | Gestion des changements | M7 | GUI-0102 ; Annexe 11 §10 |
| PNF-QA-006 | Audits internes et audits de fournisseurs | M7 | GUI-0102 |
| PNF-QA-007 | Qualification des fournisseurs (dont TI et infonuagique) | M7 | Annexe 11 §3 |
| PNF-QA-008 | Préparation et conduite des inspections (BPV, BPF, BSC) | M7 | GUI-0063 |
| PNF-QA-009 | Rappels (24 h, stratégie en 72 h) | M4, M6 | GUI-0039 |
| PNF-QA-010 | Pénuries et cessations de vente | M4, M6 | RAD C.01.014.9 et suiv. |
| PNF-QA-011 | Plaintes qualité | M4 | BPF |
| PNF-CSV-001 | Validation des systèmes informatisés | M7 | Annexe 11 §4 ; GUI-0102 |
| PNF-CSV-002 | Gestion et revue des accès | M0, M7 | Annexe 11 §12 |
| PNF-CSV-003 | Revue de la piste d'audit | M7 | Annexe 11 §9 ; PI 041-1 §9.8 |
| PNF-CSV-004 | Sauvegarde, restauration et archivage | M7 | Annexe 11 §7, §17 |
| PNF-CSV-005 | Gestion des incidents TI | M7 | Annexe 11 §13 |
| PNF-CSV-006 | Continuité des activités : mode manuel et retour | M7 | Annexe 11 §16 ; GUI-0102 |
| PNF-CSV-007 | Signatures électroniques | M0 | Annexe 11 §14 |
| PNF-CSV-008 | Revue périodique des systèmes | M7 | Annexe 11 §11 |
| PNF-CSV-009 | Mise en production et déploiement | M7 | Annexe 11 §10 |
| PNF-CSV-010 | Migration de données (dont l'import de la documentation antérieure) | M7 | Annexe 11 §4.8 |
| PNF-RA-001 | Soumissions électroniques (CESG, REP, eCTD, non-eCTD) et accusés | M6 | REQ-M6-001 à 021 |
| PNF-RA-002 | Canaux de repli et preuves d'envoi | M6 | REQ-M6-024, 029 |
| PNF-RSD-001 | Pertes et vols (police 24 h, ministre 72 h) | M4, M6 | RSD art. 67-68 |
| PNF-RSD-002 | Rapport mensuel (15 du mois suivant) | M4, M6 | RSD art. 85 |
| PNF-RSD-003 | Permis d'importation et d'exportation | M5 | RSD |
| PNF-RSD-004 | Transactions douteuses (72 h) | M4 | RSD art. 69 |
| PNF-RSD-005 | Destruction des substances désignées | M4 | RSD |
| PNF-PRP-001 | Gouvernance des renseignements personnels et désignation du responsable | M7 | Loi 25 art. 3.1-3.2 |
| PNF-PRP-002 | EFVP | M7 | art. 3.3, 17 |
| PNF-PRP-003 | Incidents de confidentialité et registre | M7 | art. 3.5-3.8 ; règlement |
| PNF-PRP-004 | Demandes d'accès et de rectification | M7 | Loi sur le privé |
| PNF-PRP-005 | Conservation, destruction et anonymisation | M7 | art. 23 |
| PNF-PRP-006 | Communication hors Québec | M7 | art. 17 |

Les références RSD et RAD viennent de la recherche antérieure de Biomed (`/home/claude/revision.md`) ; elles appartiennent aux specs M4 et M5.

---

## 11. Intégrations externes

| Source / destination | Usage | Format | Fréquence | Erreurs | Mode dégradé |
|---|---|---|---|---|---|
| Dépôt Git (specs, `.feature`, tests) | Registre des REQ et des tests | Markdown, Gherkin, TypeScript | Chaque fusion sur `main` (CI) | Spec mal formée → CI en échec, message clair | Exécution locale de `tools/traceability` |
| CI (GitHub Actions ou équivalent) | Résultats JUnit, empreintes des images, appel de la barrière | JUnit XML, JSON | Chaque pipeline | Compte de service ; réessais | Téléversement manuel des rapports (audité) |
| Infrastructure-as-code (Terraform, Bicep) | IQ automatisée | état et plan | Chaque déploiement en validation | IQ en échec → release `rejected` | IQ manuelle (script) |
| Sauvegardes (fournisseur infonuagique) | Preuve des restaurations | journaux | Trimestriel | Test en échec → déviation | — |
| M6 | Envoi de la réponse d'inspection ; avis à la CAI (courriel ; autorité `CAI`, DC-M7-05 acceptée) | `Submission` | Sur événement | Voir M6 | Voir M6 |
| Commission d'accès à l'information | Avis d'incident | Formulaire de la CAI (mode de dépôt : à confirmer) | Sur incident | — | Courriel ou poste |
| Pages officielles (GUI-0050, GUI-0102, GUI-0063, Loi 25) | Veille des versions | HTML | Mensuelle (tâche `M7_GUIDANCE_WATCH`) | Échec → tâche manuelle | Vérification manuelle |

**Constats pour l'EFVP initiale (à traiter avant la mise en production, REQ-M7-036 et 040) :**
- **Appliqué** (`01_architecture.md` §8) : région principale Canada Est (Québec) si les services requis y sont offerts. Canada Central (Toronto) est hors du Québec : tout usage (région principale de repli, réplication géographique, sauvegardes, journaux du fournisseur) exige EFVP + entente écrite (art. 17) avant la production. Les régions effectives et la région jumelée des sauvegardes sont à confirmer auprès du fournisseur.
- L'échange de données de PV avec **Rusan Pharma** (Inde) au titre de la SDEA est une communication hors Québec (art. 17) : EFVP et entente écrite avec des clauses de protection.
- Les transactions CESG transitent par la passerelle de la **FDA** (États-Unis). Elles contiennent surtout des renseignements professionnels, mais l'EFVP doit le constater ; les ICSR doivent passer par le canal CVP (M6) et non par le CESG (canal à confirmer, TPMO).
- Microsoft Entra ID et M365 (courriel, télécopie) : entente, région des données, EFVP.

---

## 12. Piste d'audit et validation

**Audité :** toute création, modification ou signature d'un plan, d'une URS, d'un script, d'une exécution, d'une matrice ou d'un VSR ; les synchronisations des REQ et des tests (avec le commit) ; chaque transition des changements, déviations, CAPA, PNF et formations ; l'ouverture, l'usage et la révocation des sessions inspecteur, **y compris chaque page vue et chaque export** ; chaque démasquage de PII (raison) ; les EFVP et les incidents Loi 25 (chaque champ du registre) ; les activations de continuité et les saisies rétrospectives.

**Contrôles de validation propres à M7 :**
- Le générateur de matrice est lui-même validé (OQ) : jeu de specs et de tests de référence, avec un résultat attendu figé. Toute modification de `tools/traceability` passe par un changement.
- Barrière CI : échec si un REQ `confirmé` n'a aucun test d'acceptation, si un test référence un REQ inconnu, ou si un REQ disparaît sans retrait explicite.
- Barrière de déploiement : `GET /releases/:id/gate` doit répondre `allowed=true` (VSR approuvé, EFVP à jour, aucun REQ de risque élevé en échec).
- Indépendance : contrôle applicatif ; l'exécutant d'un test ne peut pas l'approuver, et l'auditeur interne de la PV n'a pas de rôle PV.
- Intégrité : la revue de la piste d'audit vérifie la chaîne de hachage de M0 ; une rupture ouvre un incident critique, une déviation et une CAPA.
- Mode inspecteur : tests négatifs (hors périmètre, après l'expiration, PII masquées, écriture refusée).
- Continuité : test annuel avec un export réel de la trousse, une restauration et un rapprochement.

---

## 13. Tests d'acceptation

Fichiers : `apps/api/tests/acceptance/m7/*.feature`.

```gherkin
@REQ-M7-007 @REQ-M7-005
Scénario: Échec de la CI pour un REQ confirmé sans test
  Étant donné la spec M4 qui contient "REQ-M4-012" au statut "confirmé"
  Et aucun fichier .feature étiqueté "@REQ-M4-012"
  Quand la CI exécute la synchronisation des exigences et des tests
  Alors la barrière de traçabilité échoue avec "REQ-M4-012 non couvert"

@REQ-M7-001 @REQ-M7-025
Scénario: Déploiement refusé sans rapport de validation approuvé
  Étant donné la version "1.4.0" au statut "candidate"
  Et aucun VSR signé "approved"
  Quand le pipeline interroge la barrière de déploiement
  Alors la réponse est allowed=false avec la raison "vsr_missing"

@REQ-M7-015
Scénario: L'analyse d'impact propose les REQ touchés
  Étant donné une demande de changement liée à une PR qui modifie "packages/deadlines/rules/m1"
  Quand l'analyse d'impact s'exécute
  Alors les REQ de M1 liés aux règles d'échéance sont listés
  Et les tests de régression correspondants sont proposés pour la revalidation

@REQ-M7-026
Scénario: Formation exigée avant la date d'effet d'une PNF
  Étant donné la PNF "PNF-PV-003" version 2 approuvée avec une date d'effet dans 10 jours
  Et la matrice qui exige cette PNF pour le rôle pv_specialist
  Quand la version est approuvée
  Alors chaque pv_specialist reçoit une attribution due au plus tard à la date d'effet
  Et, si l'option de blocage est active, un pv_specialist non formé ne peut pas soumettre un ICSR après la date d'effet

@REQ-M7-027
Scénario: Une déviation planifiée exige une approbation préalable
  Étant donné une déviation planifiée au statut "opened" sans approbation
  Quand l'utilisateur tente de la marquer "appliquée"
  Alors l'action est refusée avec "m7.errors.planned_deviation_not_approved"

@REQ-M7-032 @REQ-M7-033
Scénario: Demande d'un inspecteur suivie sur 72 heures
  Étant donné une inspection BPV en cours
  Quand pv_head consigne une demande à 10 h HE le lundi
  Alors l'échéance est fixée à 10 h HE le jeudi
  Et un rappel est envoyé à +4 h et à +24 h si la demande n'est pas servie

@REQ-M7-017 @REQ-M7-022
Scénario: Le mode inspecteur est limité et tracé
  Étant donné une session inspecteur limitée au module M1 et valide jusqu'à 17 h
  Quand l'inspecteur ouvre un cas ICSR
  Alors les champs PII sont masqués
  Et la consultation est inscrite à la piste d'audit
  Quand il tente d'ouvrir le module M4
  Alors l'accès est refusé
  Quand il est 17 h 01
  Alors la session est expirée

@REQ-M7-037 @REQ-M7-039
Scénario: Incident de confidentialité à risque sérieux
  Étant donné un incident signalé : un courriel contenant des initiales de patient envoyé au mauvais destinataire
  Quand privacy_officer conclut à un risque de préjudice sérieux
  Alors les gabarits d'avis à la CAI et aux personnes sont générés
  Et le registre contient les 8 éléments requis
  Et retentionUntil est au moins 5 ans après awareAt

@REQ-M7-040 @REQ-M7-036
Scénario: Communication hors Québec sans EFVP
  Étant donné le fournisseur "Rusan Pharma" avec dataOutsideQuebec=true
  Et aucune EFVP approuvée ni entente écrite liée
  Quand pv_head active l'échange de données SDEA
  Alors l'activation est refusée avec "m7.errors.art17_efvp_required"

@REQ-M7-012
Scénario: Test de restauration trimestriel manqué
  Étant donné un dernier test de restauration il y a 93 jours
  Quand la règle M7_RESTORE_TEST s'exécute
  Alors admin_system et qa reçoivent une alerte
  Et l'indicateur « systèmes informatisés » du tableau GUI-0063 passe en alerte

@REQ-M7-020 @REQ-M7-024
Scénario: Retour après une panne et saisie rétrospective
  Étant donné une activation de continuité N3 close
  Et 3 cas saisis sur papier pendant la panne
  Quand ils sont saisis dans BioVigil
  Alors chacun est marqué "retro_entry" et exige la vérification d'une seconde personne
  Et le rapport de rapprochement ne peut être signé que lorsque les 3 sont vérifiés

@REQ-M7-014
Scénario: Rupture de la chaîne de hachage de la piste d'audit
  Étant donné une revue de piste d'audit sur M1
  Quand la vérification de la chaîne de hachage échoue
  Alors une déviation de source "system_incident" est ouverte
  Et une CAPA est requise
```

---

## 14. Lots de travail pour agents Claude Code

Légende : **P0** = démarrable dès que M0 est disponible ; **P** = parallélisable une fois les dépendances livrées.

| ID | Titre | Description courte | Dépend de | Fichiers possédés | Est. (j-agent) | Critères de fin | Parall. |
|---|---|---|---|---|---|---|---|
| M7-01 | Schéma : validation | §5.1 + migration | M0 core | `packages/db/schema/m7_validation.prisma`, migration `*_m7_validation` | 1,5 | Migration verte | P0 |
| M7-02 | Schéma : qualité | §5.2 + migration | M0 core | `packages/db/schema/m7_quality.prisma`, migration `*_m7_quality` | 1,5 | idem | P0 |
| M7-03 | Schéma : Loi 25 | §5.3 + migration (chiffrement des champs sensibles) | M0 core | `packages/db/schema/m7_privacy.prisma`, migration `*_m7_privacy` | 1 | idem | P0 |
| M7-04 | Contrats M7 | Zod, OpenAPI, événements, règles d'échéance ; DC-M7-01 à 06 | M0 contracts | `packages/contracts/m7/**`, `packages/contracts/events/(validation|quality|training|inspection|privacy|continuity).*`, `packages/contracts/deadlines/m7.ts`, `docs/contract-requests/2026-11-28-m7-*` | 1 | Publiés ; demandes déposées | P0 |
| M7-05 | Analyseur de REQ | Lecture des tableaux de la section 2 des specs → `M7Requirement` ; détection des ajouts, changements et retraits | 01, 04 | `tools/traceability/src/req-parser/**` | 2 | Jeu de specs de référence ; couverture ≥ 80 % | P |
| M7-06 | Collecteur de tests | Étiquettes Gherkin `@REQ-…`, titres Vitest et Playwright `[REQ-…]`, JUnit → `M7TestCase` et `M7TestExecution` | 01, 04 | `tools/traceability/src/test-collector/**` | 2,5 | Rapprochement exact sur un corpus | P |
| M7-07 | Générateur de matrice + barrière CI | JSON, CSV et DOCX/PDF-A ; règles d'échec ; action CI | 05, 06 | `tools/traceability/src/matrix/**`, `.github/workflows/traceability.yml`, `docs/validation/traceability/**` | 2 | Scénario §13 vert | P |
| M7-08 | Gabarits de validation | Plan, risques, URS, IQ/OQ/PQ, VSR, matrice (§10.1) | M0 documents | `docs/validation/templates/**`, `apps/api/src/m7-quality/templates/**` | 2,5 | Rendu FR/EN | P0 |
| M7-09 | Inventaire et évaluation des risques | API et services §5.1 | 01, 04 | `apps/api/src/m7-quality/systems/**` | 2 | REQ-M7-002, 006 testés | P |
| M7-10 | Versions, barrière de déploiement, VSR | `M7Release`, `/gate`, signature du VSR, `validation.release.approved` | 01, 07 | `apps/api/src/m7-quality/releases/**` | 2 | REQ-M7-001 testé | P |
| M7-11 | IQ automatisée | Contrôles post-déploiement (versions, empreintes, région, chiffrement, NTP, sauvegardes actives) | 10 | `tools/iq/**`, `infra/validation/**` | 2 | Rapport IQ en PDF/A | P |
| M7-12 | Exécution OQ/PQ manuelle | Scripts pas à pas, preuves, revue ; qualification des connecteurs (`validation.connector.qualified`) | 01, 08 | `apps/api/src/m7-quality/manual-tests/**` | 3 | Exécutant ≠ approbateur | P |
| M7-13 | Gestion des changements | Flux §3.2 ; liens PR ; impact sur les REQ via la matrice | 02, 07 | `apps/api/src/m7-quality/changes/**` | 3 | REQ-M7-015 testé | P |
| M7-14 | Déviations | Flux §3.3 | 02 | `apps/api/src/m7-quality/deviations/**` | 2 | REQ-M7-027 testé | P |
| M7-15 | CAPA | Flux + vérification de l'efficacité + règles | 02 | `apps/api/src/m7-quality/capa/**` | 2 | Règles `M7_CAPA_*` testées | P |
| M7-16 | Bibliothèque de PNF | Registre, chargement des 49 entrées du §10.2, révision périodique | 02 | `apps/api/src/m7-quality/sops/**`, `packages/db/seeds/m7_sops.ts` | 2 | Liste complète chargée | P |
| M7-17 | Formation | Matrice, attribution automatique, attestation (signification `acknowledged`), quiz simple, blocage optionnel | 02, 16 | `apps/api/src/m7-quality/training/**` | 3 | REQ-M7-026 testé | P |
| M7-18 | Personnel et qualifications | Organigramme, désignations (PV, suppléant, QHCP, RQ) | 02 | `apps/api/src/m7-quality/personnel/**` | 1,5 | REQ-M7-028 testé | P |
| M7-19 | Fournisseurs, ententes, audits | Qualification, ententes, audits indépendants, constats | 02 | `apps/api/src/m7-quality/(suppliers|audits)/**` | 2 | REQ-M7-004, 029, 030 testés | P |
| M7-20 | Revues techniques | Revue périodique (intrants agrégés), revue de piste d'audit (échantillonnage + chaîne de hachage), revue des accès, tests de restauration | 01 ; M0 audit | `apps/api/src/m7-quality/reviews/**`, `apps/worker/src/m7/reviews/**` | 2,5 | REQ-M7-012, 014, 016, 017 testés | P |
| M7-21 | Inspections et demandes | Registre, demandes (72 h), observations GUI-0063, réponse via M6 | 02 ; M6 API | `apps/api/src/m7-quality/inspections/**` | 2,5 | REQ-M7-032, 033 testés | P |
| M7-22 | Mode inspecteur (intégration) | Liaison de l'inspection M7 aux sessions M0 (M0-22 fournit sessions, garde de périmètre, masquage, démasquage motivé, journal des consultations : INT-08), filigrane des exports d'inspection, salle documentaire, tests négatifs de bout en bout | 21 ; M0-22 | `apps/api/src/m7-quality/inspector/**`, `apps/web/app/[locale]/inspector/**` | 1,5 | Tests négatifs verts | P |
| M7-23 | Tableau GUI-0063 | Indicateurs §9 depuis les événements (projection en lecture) | 04 ; événements M0 à M6 | `apps/worker/src/m7/kpi/**`, `apps/api/src/m7-quality/dashboards/**` | 2,5 | Valeurs vérifiées sur des données synthétiques | P |
| M7-24 | EFVP et communications hors Québec | Questionnaire, destinations, ententes, barrière `M7_EFVP_BEFORE_GO_LIVE` | 03 | `apps/api/src/m7-quality/privacy/efvp/**` | 2,5 | REQ-M7-036, 040 testés | P |
| M7-25 | Incidents Loi 25 et registre | Flux §3.4, gabarits d'avis, export du registre | 03, 08 | `apps/api/src/m7-quality/privacy/incidents/**` | 2,5 | REQ-M7-037 à 039 testés | P |
| M7-26 | Continuité | Trousse hors ligne (export chiffré quotidien), activation, saisie rétrospective, rapprochement | 02 ; M6 (canaux de repli) | `apps/api/src/m7-quality/continuity/**`, `apps/worker/src/m7/offline-kit/**` | 3 | REQ-M7-020, 024 testés | P |
| M7-27 | Écrans : validation | Inventaire, REQ, matrice, versions, tests manuels, changements | 09-13 | `apps/web/app/[locale]/quality/(validation|changes)/**` | 3 | Playwright ; WCAG AA | P |
| M7-28 | Écrans : qualité | Déviations, CAPA, PNF, formation, personnel, fournisseurs, audits | 14-19 | `apps/web/app/[locale]/quality/(deviations|capa|sops|training|people|suppliers|audits)/**` | 3 | idem | P |
| M7-29 | Écrans : inspection, Loi 25, continuité | §9 | 21-26 | `apps/web/app/[locale]/quality/(inspections|privacy|continuity)/**` | 2,5 | idem | P |
| M7-30 | Veille des lignes directrices | Tâche mensuelle de détection des changements (GUI-0050, 0102, 0063, Loi 25) | 04 | `apps/worker/src/m7/watch/**` | 1 | Alerte sur un changement simulé | P0 |
| M7-31 | Tests d'acceptation M7 | Scénarios §13 + compléments | lots ciblés | `apps/api/tests/acceptance/m7/**` | 2 | Tous les REQ M7 couverts | P (au fil de l'eau) |
| M7-32 | Dossier de validation initial de BioVigil | Plan de validation, évaluation des risques, URS consolidées, protocoles, matrice v1, VSR (documents) | 07, 08, 11, 12 + modules | `docs/validation/biovigil-v1/**` | 3 | Signé QA avant la mise en production | — (fin) |
| M7-33 | EFVP initiale de BioVigil (document) | Constats du §11 (régions, Rusan, FDA, Microsoft), mesures, entente | 24 | `docs/validation/privacy/efvp-biovigil-v1/**` | 1,5 | Approuvée par le responsable | P |

Parallélisme : M7-01, 02, 03, 04, 08 et 30 démarrent ensemble. Ensuite, trois filières indépendantes : traçabilité (05 → 06 → 07 → 10 → 11), qualité (14, 15, 16 → 17, 18, 19, 20, 21 → 22, 23) et Loi 25 et continuité (24, 25, 26).

---

## 15. Questions ouvertes

1. **Biomed** : qui est le responsable de la protection des renseignements personnels (PDG par défaut, art. 3.1) et une délégation écrite est-elle prévue ? Faut-il un rôle `privacy_officer` (DC-M7-01) ?
2. **Biomed / TI** : quelles régions infonuagiques sont réellement utilisées (Canada East à Québec, Canada Central à Toronto) ? Quels sont les fournisseurs Entra ID, M365 et télécopie, et où sont leurs données ? Ces réponses fixent l'EFVP (art. 17).
3. **Biomed / Rusan** : la SDEA contient-elle des clauses de protection conformes à l'art. 17 (entente écrite) ? Faut-il un avenant ?
4. **Biomed (AQ)** : les délais internes (§6 : CAPA, déviations, revues, 72 h Loi 25) et le seuil de blocage pour la formation (avertissement ou blocage) sont-ils acceptés ?
5. **Santé Canada (inspections BPV)** : délai attendu pour la réponse à l'avis de fin d'inspection (non fixé par GUI-0063) ; attentes sur la validation d'un système de PV développé à l'interne.
6. **CAI** : mode de dépôt actuel de l'avis d'incident (formulaire en ligne ou courriel).
7. **Règlement sur les incidents, art. 8** : point de départ exact des 5 ans de conservation du registre (à confirmer dans le texte intégral).
8. **GAMP 5 (2e éd.)** : guide complet non consulté (payant). Les détails des catégories et du cycle de vie sont tirés du résumé de l'ISPE ; l'AQ de Biomed doit valider l'interprétation.
9. ~~**M0** : réponses à DC-M7-01 à 06~~ **Résolu** (04 §1).
10. **Guide** : ~~`00_LISEZMOI.md` et `03_plan_agents.md` sont absents~~ (créés le 2026-11-28) ; la durée de conservation par défaut des enregistrements non PV (`01_architecture.md` §7) reste à fixer (proposition : 25 ans pour tout enregistrement lié à la PV ; 5 ans minimum pour le registre Loi 25 ; durée des registres RSD à confirmer dans la spec M4).

---

## 16. Sources

Toutes consultées le 2026-11-28.

| Titre | URL |
|---|---|
| Santé Canada — Annexe 11 aux lignes directrices sur les BPF : systèmes informatisés (GUI-0050) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/annexe-11-lignes-directrices-systemes-informatises-gui-0050.html |
| Santé Canada — GVP guidelines (GUI-0102) : Overview | https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/good-manufacturing-practices/guidance-documents/pharmacovigilance-guidelines-0102.html |
| Santé Canada — GUI-0102 : Pharmacovigilance system | https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/good-manufacturing-practices/guidance-documents/pharmacovigilance-guidelines-0102/pharmacovigilance-system.html |
| Santé Canada — GUI-0063 : Aperçu (FR) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/classification-observations-liees-pharmacovigilance-fonction-risque-0063.html |
| Santé Canada — GUI-0063 : Risk and rating | https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/good-manufacturing-practices/guidance-documents/risk-classification-pharmacovigilance-observations-0063/risk-rating.html |
| Santé Canada — GUI-0063 : Sample observations | https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/good-manufacturing-practices/guidance-documents/risk-classification-pharmacovigilance-observations-0063/sample-observations.html |
| Santé Canada — Reporting adverse reactions to marketed health products (conservation 25 ans, 72 h) | https://www.canada.ca/en/health-canada/services/drugs-health-products/reports-publications/medeffect-canada/reporting-adverse-reactions-marketed-health-products-guidance-industry/guidance-document.html |
| PIC/S — PI 041-1 Good Practices for Data Management and Integrity | https://picscheme.org/docview/4234 |
| GMP-Compliance — PIC/S publishes final document on data integrity | https://gmp-compliance.org/gmp-news/pic-s-publishes-final-document-on-data-integrity |
| ISPE — What you need to know about GAMP 5 Guide, 2nd Edition | https://ispe.org/pharmaceutical-engineering/january-february-2023/what-you-need-know-about-gampr-5-guide-2nd-edition |
| LégisQuébec — Loi sur la protection des renseignements personnels dans le secteur privé (P-39.1) | https://www.legisquebec.gouv.qc.ca/fr/document/lc/P-39.1 |
| LégisQuébec — Règlement sur les incidents de confidentialité (A-2.1, r. 3.1) | https://www.legisquebec.gouv.qc.ca/fr/document/rc/A-2.1,%20r.%203.1 |
| Spec M6 de BioVigil (canaux et repli) | /home/claude/pv_guide/modules/M6_soumissions.md |
| Recherche antérieure de Biomed (RSD, RAD, RAMQ) | /home/claude/revision.md |
