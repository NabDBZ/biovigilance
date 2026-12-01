# M0 — Socle de BioVigil (spécification de module)

| Élément | Valeur |
|---|---|
| Module | M0 — Socle (identité, rôles, audit, signatures, documents et éditeur, export, import, recherche, échéances, tâches, notifications, référentiels, administration, contrats) |
| Propriétaire | Agent A (voir `01_architecture.md` §4) |
| Version de la spec | 0.1 (brouillon pour revue AQ) — 28 novembre 2026 |
| Paquets possédés | `packages/contracts`, `packages/db/schema/core.prisma`, `packages/audit`, `packages/esign`, `packages/documents`, `packages/deadlines`, `packages/events`, `packages/ui`, `packages/config`, `packages/config-eslint`, `apps/api/src/m0-core`, `apps/web/app/(core)`, `apps/worker/src/m0-core` + ajouts signalés au §5.3 |
| Convention | « à confirmer » = non vérifié dans une source officielle ouverte pendant la rédaction, ou décision Biomed requise. Les comportements « à confirmer » sont derrière un indicateur (feature flag) réglé sur la valeur la plus prudente (`CLAUDE.md` §7). |

---

## 1. Objectif et périmètre

M0 fournit à tous les modules les services transverses validables : identité OIDC/MFA, RBAC + règles, piste d'audit chaînée, signatures électroniques, gestion documentaire (cycle de vie, conservation, destruction contrôlée), éditeur TipTap, exports DOCX/PDF-A/ZIP, import de la documentation antérieure, recherche unifiée, moteur d'échéances, tâches, notifications, tableau de bord, référentiels communs (produits, DIN, substances, partenaires, personnes RP/RQ/RQS), administration, i18n, observabilité, sauvegarde/restauration et propriété de `packages/contracts`.
**Hors périmètre** : logique métier PV (M1-M3), rappels/pénuries/RSD (M4), ingestion BDPP et veille (M5), transmission CESG et `Submission` fonctionnelle (M6), registre des incidents de confidentialité, EFVP, plans et rapports de validation (M7). M0 fournit à ces modules les crochets techniques (événements, gabarits, exports).

---

## 2. Exigences réglementaires

Abréviations des sources (URL complètes au §16) : **[A11]** Santé Canada, Annexe 11 aux BPF, GUI-0050 ; **[BPV-R]** GUI-0102, page « Règlement » ; **[BPV-S]** GUI-0102, page « Système de pharmacovigilance » ; **[RAD]** Règlement sur les aliments et drogues, C.R.C., ch. 870, page 48 ; **[P39]** Loi sur la protection des renseignements personnels dans le secteur privé (RLRQ, c. P-39.1) ; **[RIC]** Règlement sur les incidents de confidentialité (RLRQ, c. A-2.1, r. 3.1) ; **[TI]** Loi concernant le cadre juridique des technologies de l'information (RLRQ, c. C-1.1) ; **[PICS]** PIC/S PI 041-1 ; **[GAMP]** ISPE, GAMP 5, 2e édition ; **[LI]** Loi d'interprétation (L.R.C. 1985, ch. I-21).

> Applicabilité : l'Annexe 11 vise les systèmes informatisés utilisés dans des activités BPF. BioVigil traite des activités BPF (plaintes, rappels : M4) et BPV. GUI-0102 exige qu'un système électronique de PV soit validé pour son utilisation prévue. M0 applique donc l'Annexe 11 et PI 041 à toute la plateforme comme référentiel de rigueur. Cette décision est **à confirmer par l'AQ de Biomed (M7)**.

### 2.1 Gouvernance, validation, fournisseurs

| REQ | Exigence (en clair) | Base | Délai / fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M0-001 | Appliquer la gestion du risque pendant tout le cycle de vie du système. L'effort de validation est proportionné à l'impact GxP, à la complexité et à la nouveauté. | [A11] §4.1 ; [GAMP] approche fondée sur le risque (ICH Q9), pensée critique | Continu | [A11] ; [GAMP] | confirmé |
| REQ-M0-002 | Les exigences de l'utilisateur sont spécifiées et traçables tout au long du cycle de vie. Chaque REQ porte un identifiant ; chaque test le référence (matrice générée par M7). | [A11] §4.4 pt 4 ; `CLAUDE.md` §2 | À chaque lot | [A11] | confirmé |
| REQ-M0-003 | Tenir un inventaire à jour des systèmes et composants pertinents et de leur fonction (version applicative, versions des composants, configuration). | [A11] §4.4 pt 3 | À chaque déploiement | [A11] | confirmé |
| REQ-M0-004 | Le système électronique qui crée, modifie ou conserve des dossiers requis est validé pour son utilisation prévue ; les rapports de validation consignent les tests. | [BPV-R] tenue des dossiers ; [BPV-S] validation des systèmes informatiques | Avant mise en service, puis à chaque changement | [BPV-R] ; [BPV-S] | confirmé |
| REQ-M0-005 | Tout changement, y compris de configuration (paramètres, feature flags, rôles, gabarits), suit une procédure définie : évaluation, approbation, enregistrement. | [A11] §4.10 ; [BPV-S] « évaluer et approuver tous les changements apportés au matériel ou aux logiciels » | À chaque changement | [A11] ; [BPV-S] | confirmé |
| REQ-M0-006 | Réexaminer périodiquement le système pour confirmer qu'il reste valide. M0 fournit les rapports d'entrée : accès, audit, incidents, changements, sauvegardes. | [A11] §4.11 | Périodique ; fréquence annuelle proposée (**à confirmer** par M7) | [A11] | confirmé (fréquence à confirmer) |
| REQ-M0-007 | Une entente officielle encadre tout tiers qui intervient sur le système, ses responsabilités comprises. Les serveurs infonuagiques sont un service délégué couvert par contrat. | [A11] §4.3 ; [BPV-R] « les serveurs infonuagiques doivent être considérés comme un service délégué » | Avant utilisation | [A11] ; [BPV-R] | confirmé |
| REQ-M0-008 | Le personnel a les qualifications, la formation et le niveau d'accès qui conviennent à ses responsabilités. Une option empêche d'attribuer un rôle sans attestation de formation. | [A11] §4.2 ; [BPV-S] personnel et formation | À l'attribution d'un rôle | [A11] ; [BPV-S] | confirmé |

### 2.2 Contrôle d'accès et identité

| REQ | Exigence | Base | Délai / fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M0-009 | Restreindre l'accès par des moyens logiques : SSO OIDC (Entra ID de Biomed) et MFA obligatoire pour tout compte humain. | [A11] §4.12 pt 1 ; décision `01_architecture.md` §2 | Chaque connexion | [A11] | confirmé |
| REQ-M0-010 | L'étendue des contrôles de sécurité dépend du caractère critique : chiffrement des PII, réauthentification pour les actions critiques, durcissement. | [A11] §4.12 pt 2 | Continu | [A11] | confirmé |
| REQ-M0-011 | Enregistrer la création, la modification et l'annulation des autorisations d'accès (rôles, permissions, comptes de service). | [A11] §4.12 pt 3 | Chaque changement | [A11] | confirmé |
| REQ-M0-012 | Tenir à jour la liste des personnes autorisées à accéder au système (rapport exportable et daté). | [BPV-R] « tenir à jour une liste des personnes autorisées » | Sur demande ; revue périodique | [BPV-R] | confirmé |
| REQ-M0-013 | Un identifiant individuel par utilisateur ; comptes et mots de passe partagés interdits. | [PICS] §9.5 attente 1 | Continu | [PICS] | confirmé |
| REQ-M0-014 | Fermer la session après une période d'inactivité ; la reprise exige une authentification complète. | [PICS] §9.5 attente 1 | 15 min par défaut (valeur **à confirmer** par Biomed) | [PICS] | confirmé (valeur à confirmer) |
| REQ-M0-015 | Journaliser les connexions réussies et échouées, avec l'heure et la durée de session. | [PICS] §9.5 attente 1 | Chaque connexion | [PICS] | confirmé |
| REQ-M0-016 | Droits d'administration strictement contrôlés, séparés des rôles métier ; moindre privilège ; l'administrateur ne fait pas de travail courant (pas de saisie métier, pas de signature). | [PICS] §9.5 attente 1 | Continu | [PICS] | confirmé |
| REQ-M0-017 | Le système documentaire enregistre l'identité des opérateurs qui saisissent, modifient, confirment ou suppriment des données, avec la date et l'heure. | [A11] §4.12 pt 4 | Chaque action | [A11] | confirmé |

### 2.3 Piste d'audit

| REQ | Exigence | Base | Délai / fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M0-018 | Enregistrer toute création, modification ou suppression logique de données réglementées, avec le motif des modifications et suppressions. | [A11] §4.9 | Chaque action | [A11] | confirmé |
| REQ-M0-019 | Chaque événement d'audit contient : utilisateur, action, ancienne et nouvelle valeur, date et heure, motif, approbateur le cas échéant. | [PICS] §9.6 attente 2 ; [BPV-R] contenu de la piste | Chaque action | [PICS] ; [BPV-R] | confirmé |
| REQ-M0-020 | La piste est générée par le système, toujours active et verrouillée. Tout changement de sa configuration par un administrateur est lui-même journalisé. | [PICS] §9.6 attente 1 | Continu | [PICS] | confirmé |
| REQ-M0-021 | Les valeurs antérieures ne sont jamais écrasées ; la piste permet de reconstituer la suite des événements. | [PICS] §9.6 attente 2 | Continu | [PICS] | confirmé |
| REQ-M0-022 | Les dossiers électroniques sont protégés contre la suppression intentionnelle ou accidentelle (ajout seulement, chaîne de hachage, ancrage WORM). | [BPV-R] ; [A11] §4.7 pt 1 | Continu ; vérification quotidienne | [BPV-R] ; [A11] | confirmé |
| REQ-M0-023 | La piste d'audit est consultable sous une forme intelligible et imprimable : écran inspecteur, export PDF/CSV. | [PICS] §9.6 attente 2 ; [A11] §4.8 | Sur demande (inspection) | [PICS] ; [A11] | confirmé |
| REQ-M0-024 | Revue de la piste d'audit fondée sur le risque, avec un programme planifié (revues aléatoires et ciblées). M0 fournit les vues, les échantillons et la tâche planifiée. | [PICS] §9.8 attentes 1-2 | Mensuelle proposée (**à confirmer** M7) | [PICS] | confirmé (fréquence à confirmer) |
| REQ-M0-025 | Toute modification d'un document technologique est consignée (qui l'a demandée, quand, par qui, pourquoi), et cette trace fait partie du document. | [TI] art. 21 | Chaque modification | [TI] | confirmé |

### 2.4 Signatures électroniques

| REQ | Exigence | Base | Délai / fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M0-026 | La signature électronique a, dans l'entreprise, la même valeur qu'une signature manuscrite. L'utilisateur accepte une déclaration à l'activation de sa signature. | [A11] §4.14 pt 1 ; [BPV-R] « alternative acceptable à une signature manuscrite » | Une fois par utilisateur, puis à chaque nouvelle version de la déclaration | [A11] ; [BPV-R] | confirmé |
| REQ-M0-027 | La signature est définitivement liée au document signé : hachage de la version, impossibilité de la déplacer, vérification. | [A11] §4.14 pt 2 ; [TI] art. 39 | Chaque signature | [A11] ; [TI] | confirmé |
| REQ-M0-028 | La signature inclut la date et l'heure de son application. | [A11] §4.14 pt 3 | Chaque signature | [A11] | confirmé |
| REQ-M0-029 | Signature unique, contrôlée, créée selon une procédure documentée. | [BPV-R] « contrôles garantissant que chaque signature est unique » | Activation | [BPV-R] | confirmé |
| REQ-M0-030 | La signature est traçable au signataire. Toute modification d'un enregistrement signé est visible, et l'enregistrement apparaît non signé jusqu'à une nouvelle revue et une nouvelle signature. | [PICS] §9.5 attente 4 | Chaque modification | [PICS] | confirmé |
| REQ-M0-031 | La signification de la signature (`authored`, `reviewed`, `approved`, `submitted`) est enregistrée. Le nom imprimé, la signification, la date et l'heure apparaissent sur l'écran et sur le PDF (page de signatures). | `01_architecture.md` §5 ; [A11] §4.8 (copies imprimées claires) | Chaque signature | [A11] | **à confirmer** (aucune source canadienne ouverte n'impose la signification ni la manifestation ; pratique retenue par prudence) |
| REQ-M0-032 | Réauthentification de l'utilisateur au moment de chaque signature, MFA comprise. | `CLAUDE.md` §2 ; [A11] §4.12 pt 2 | Chaque signature | [A11] | **à confirmer** (exigence interne ; aucune source canadienne ouverte ne la prescrit) |
| REQ-M0-033 | Les procédures écrites portent un identifiant unique. Leurs révisions sont datées, approuvées et signées par le personnel désigné, avec historique, motif et numéro de révision. | [BPV-S] procédures écrites | Chaque révision | [BPV-S] | confirmé |

### 2.5 Intégrité des données

| REQ | Exigence | Base | Délai / fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M0-034 | Données conformes ALCOA+ : attribuables, lisibles, contemporaines, originales, exactes, complètes, cohérentes, durables, disponibles. | [PICS] §2.3, §7.4-7.5 | Continu | [PICS] | confirmé |
| REQ-M0-035 | Les données critiques saisies manuellement sont vérifiées par une seconde personne ou par un moyen électronique validé. M0 fournit le service de double vérification ; chaque module désigne ses champs critiques. | [A11] §4.6 ; [PICS] §9.7 | Chaque saisie critique | [A11] ; [PICS] | confirmé |
| REQ-M0-036 | Les échanges électroniques de données comportent des contrôles intégrés : sommes de contrôle, validation de schéma, complétude. | [A11] §4.5 ; [PICS] §9.4, §9.7 | Chaque échange ou import | [A11] ; [PICS] | confirmé |
| REQ-M0-037 | La documentation est fiable, complète, cohérente et exacte. Les enregistrements restent lisibles : aucune donnée masquée ou retirée, et chaque changement est documenté et traçable. | [BPV-R] | Continu | [BPV-R] | confirmé |
| REQ-M0-038 | Un dossier converti (import antérieur, numérisation) est conservé comme copie authentique, issue d'un processus de conversion qualifié qui préserve l'intégrité. | [BPV-R] ; [PICS] §7.7 | Chaque import | [BPV-R] ; [PICS] | confirmé |
| REQ-M0-039 | Le transfert d'un document vers une autre technologie (import, OCR, conversion PDF/A) est documenté, de façon à démontrer l'équivalence avec la source. | [TI] art. 17-18 | Chaque lot d'import ou de conversion | [TI] | confirmé |
| REQ-M0-040 | L'intégrité du document technologique est assurée pendant tout son cycle de vie, condition pour qu'il tienne lieu d'original. | [TI] art. 5, 6, 12, 19 | Continu | [TI] | confirmé |
| REQ-M0-041 | L'identifiant du document et ses métadonnées sont conservés avec lui pendant tout son cycle de vie, pour permettre de reconstituer les activités. | [TI] art. 46 ; [PICS] §9.9 attente 2 | Continu | [TI] ; [PICS] | confirmé |

### 2.6 Conservation, sauvegarde, archivage, destruction, continuité

| REQ | Exigence | Base | Délai / fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M0-042 | Conserver les dossiers des rapports et fiches d'observation visés à C.01.017 à C.01.019 pendant 25 ans après leur création, sur papier ou sous forme électronique, même si l'activité est déléguée à un tiers. | [RAD] C.01.020(1)-(2) ; [BPV-R] | 25 ans | [RAD] ; [BPV-R] | confirmé |
| REQ-M0-043 | Donner accès aux dossiers dans un délai raisonnable pendant la conservation, et les remettre dans l'une des langues officielles. | [BPV-R] | Sur demande de Santé Canada | [BPV-R] | confirmé |
| REQ-M0-044 | Faire des sauvegardes de toutes les données pertinentes à intervalles réguliers et prédéfinis, et les vérifier. | [A11] §4.7 pt 2 ; [BPV-R] | Quotidienne + PITR (`01_architecture.md` §7) | [A11] ; [BPV-R] | confirmé |
| REQ-M0-045 | Les sauvegardes ont des contrôles équivalents, sont stockées dans un lieu distinct et permettent une restauration complète, testée régulièrement. | [PICS] §9.9 attentes 1, 3 | Test de restauration trimestriel (`01_architecture.md` §7) | [PICS] | confirmé |
| REQ-M0-046 | Les archives restent accessibles, lisibles et intègres, ce qui est vérifié. Après un changement important du système, la capacité de récupération est garantie et testée. | [A11] §4.17 | Annuelle + à chaque changement majeur | [A11] | confirmé |
| REQ-M0-047 | Obtenir des copies imprimées claires des données électroniques, métadonnées et changements compris. | [A11] §4.8 ; [PICS] §9.9 attente 4 | Sur demande | [A11] ; [PICS] | confirmé |
| REQ-M0-048 | La destruction suit des règles écrites préalables (durées et conditions) qui empêchent toute destruction prématurée ; les renseignements confidentiels sont protégés jusqu'à la destruction. | [PICS] §9.9 attente 5 ; [TI] art. 20 | À l'échéance de conservation | [PICS] ; [TI] | confirmé |
| REQ-M0-049 | Des dispositions de continuité (système manuel ou de rechange) sont prises, documentées et testées. | [A11] §4.16 ; [BPV-S] plan de continuité | Test annuel proposé (**à confirmer** M7) | [A11] ; [BPV-S] | confirmé |
| REQ-M0-050 | Toute migration de données (y compris l'import de la documentation antérieure) suit une stratégie d'atténuation qui garantit que les données originales ne sont ni perdues ni altérées. | [BPV-S] plan de continuité | Chaque migration | [BPV-S] | confirmé |
| REQ-M0-051 | Tous les incidents, pas seulement les défaillances, sont rapportés et évalués ; la cause fondamentale des incidents critiques est déterminée. M0 émet les incidents techniques vers M7. | [A11] §4.13 | Chaque incident | [A11] | confirmé |
| REQ-M0-052 | Les registres tenus en vertu du RSD sont conservés au moins 2 ans (règle de conservation `RSD_RECORDS` utilisée par M4). | RSD (DORS/2025-242), art. 87 | 2 ans minimum | [RSD] | **à confirmer** (page non ouverte pendant cette rédaction ; repris de `revision.md` B-24) |

### 2.7 Protection des renseignements personnels (Loi 25)

| REQ | Exigence | Base | Délai / fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M0-053 | Le titre et les coordonnées du responsable de la protection des renseignements personnels sont publiés ; BioVigil les affiche (page « Confidentialité ») à partir d'un paramètre administré. | [P39] art. 3.1 | Permanent | [P39] | confirmé |
| REQ-M0-054 | Les politiques de gouvernance (conservation, destruction, rôles) sont établies. M0 rend les règles de conservation explicites, versionnées, approuvées et exportables. | [P39] art. 3.2 | À chaque changement de règle | [P39] | confirmé |
| REQ-M0-055 | Une EFVP est faite pour tout projet de système d'information qui implique des renseignements personnels, et le responsable est consulté dès le début. M0 fournit l'inventaire des PII et des flux ; M7 produit l'EFVP. | [P39] art. 3.3 | Avant la mise en service et à chaque refonte | [P39] | confirmé |
| REQ-M0-056 | Incident de confidentialité : prendre des mesures raisonnables pour réduire le risque de préjudice ; aviser la CAI et les personnes en cas de risque de préjudice sérieux. M0 détecte les accès anormaux et émet `core.security.privacy_incident_suspected` (registre tenu par M7). | [P39] art. 3.5-3.7 | Avec diligence (art. 3.5) | [P39] | confirmé |
| REQ-M0-057 | Tenir un registre des incidents de confidentialité, avec le contenu prescrit, conservé au moins 5 ans après la connaissance de l'incident. M0 fournit la règle de conservation `PRIVACY_INCIDENT_REGISTER` ; M7 tient le registre. | [P39] art. 3.8 ; [RIC] art. 7-8 | ≥ 5 ans | [P39] ; [RIC] | confirmé |
| REQ-M0-058 | Avant de communiquer un renseignement personnel à l'extérieur du Québec : EFVP, puis entente écrite. L'export de documents portant des PII vers une organisation hors Québec est bloqué sans autorisation de transfert valide. | [P39] art. 17 | Avant chaque communication | [P39] | confirmé. Décision d'intégration : l'hébergement, la réplication ou le traitement hors Québec (ex. Azure Canada Central, Toronto) sont traités comme visés par l'art. 17 (« confier […] la tâche de conserver ») : région principale Canada Est (Québec), sinon EFVP + entente écrite avant la production (`01_architecture.md` §8) |
| REQ-M0-059 | Le mandat confié à un fournisseur (hébergeur, sous-traitant PV) est écrit et précise les mesures de protection, l'usage limité, la non-conservation et l'avis d'atteinte. | [P39] art. 18.3 | Avant le mandat | [P39] | confirmé |
| REQ-M0-060 | Les mesures de sécurité sont proportionnées à la sensibilité : PII chiffrées au repos, masquées par défaut, exclues des journaux ; démasquage motivé et audité. | [P39] art. 10 ; `CLAUDE.md` §2 | Continu | [P39] | confirmé |
| REQ-M0-061 | Une fois les fins accomplies, détruire ou anonymiser les renseignements personnels, sous réserve d'un délai de conservation prévu par la loi (ex. 25 ans). Mécanisme : effacement cryptographique. | [P39] art. 23 | À l'échéance | [P39] | confirmé |
| REQ-M0-062 | Droits d'accès et de rectification : retrouver les renseignements d'une personne et les produire sous forme intelligible. Une rectification se fait par correction auditée, jamais par écrasement. | [P39] art. 27-28 | Sur demande (délai légal **à confirmer** M7) | [P39] | confirmé (délai à confirmer) |
| REQ-M0-063 | Confidentialité par défaut : les paramètres offrent le plus haut niveau de confidentialité sans intervention de l'utilisateur (PII masquées, notifications sans PII, partage désactivé). | [P39] art. 9.1 | Continu | [P39] | **à confirmer** (l'art. 9.1 vise les produits offerts au public ; appliqué par prudence) |

### 2.8 Calcul des délais (moteur d'échéances)

| REQ | Exigence | Base | Délai / fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M0-064 | Les délais PV se comptent en **jours civils** à partir du jour 0. Pour les ICSR, le jour 0 est le jour où les quatre critères minimaux sont disponibles. Un suivi cliniquement pertinent fait recommencer le délai. Le moteur gère les jours civils, le jour 0 et le recommencement. | [RAD] C.01.017 ; [BPV-R] « 15 jours civils », jour zéro, recommencement | 15 jours (règle M1) | [RAD] ; [BPV-R] | confirmé |
| REQ-M0-065 | Calcul : le jour 0 ne compte pas (échéance = jour 0 + N, fin de journée, heure de l'Est). Le report au premier jour ouvrable quand l'échéance tombe un jour férié (LI art. 26) n'est **pas** appliqué par défaut ; il s'active règle par règle. | [LI] art. 26 et 27(5) | Chaque calcul | [LI] | confirmé ; **à confirmer** : Santé Canada accepte-t-il le report de l'art. 26 pour les déclarations PV ? (défaut prudent : aucun report) |
| REQ-M0-066 | Le moteur accepte une échéance fixée par l'autorité. Exemple : rapport de synthèse relatif à un sujet de préoccupation, délai fixé par le ministre, d'au moins 30 jours sauf risque imminent. | [RAD] C.01.019(3) | Selon la lettre | [RAD] | confirmé |

---

## 3. Processus métier

### 3.1 Processus (étapes numérotées)

**P1 — Arrivée, changement de rôle et départ d'un utilisateur**
1. L'admin système crée l'invitation (courriel Entra ID) ; le compte est créé au premier login OIDC (`oidc_subject` + `tid`), à l'état `pending_activation` et sans aucun rôle.
2. L'utilisateur accepte la déclaration d'équivalence de la signature (REQ-M0-026) et fixe sa langue.
3. Un gestionnaire demande un rôle ; si le flag `rbac.require_training_attestation` est activé, une attestation de formation (document M7) est jointe (REQ-M0-008).
4. Rôle privilégié (`admin_system`, `qa`, `pv_head`, `qp_rsd`) : une deuxième personne approuve (`qa`, ou `pv_head` pour un rôle `qa`). Tout est audité (REQ-M0-011).
5. Départ : désactivation immédiate (BioVigil + Entra ID), réaffectation des tâches, retrait des étapes de signature en attente, audit.

**P2 — Cycle de vie d'un document natif**
1. Création à partir d'un gabarit (`template`), avec type, titre, langue, confidentialité, nœud du plan de classement (classe de conservation par défaut héritée) et liens vers les entités (produit, DIN, cas…).
2. Rédaction collaborative dans TipTap : champs fusionnés dynamiques, commentaires, suivi des modifications. L'état `draft` est modifiable et sauvegardé en continu, et chaque point de sauvegarde (`checkpoint`) est audité.
3. Soumission en revue : les suggestions non résolues bloquent la soumission. Le contenu est **gelé** : les champs fusionnés sont résolus et figés (`merge_snapshot`) et le hachage SHA-256 canonique est calculé. Les étapes de signature sont créées selon le plan du type de document.
4. Les réviseurs signent `reviewed` ou rejettent avec motif. Un rejet fait revenir le document à `draft` et invalide les signatures (REQ-M0-030).
5. L'approbateur signe `approved`. Le système rend le DOCX et le PDF/A avec la page de signatures, verrouille la version (`locked_at`), écrit les fichiers dans le stockage WORM et passe l'état à `signed` (immuable). La version précédente passe à `superseded`.
6. Soumission (M6) : M6 appelle `documents.markSubmitted` après envoi, avec une signature `submitted` du soumetteur ; l'état passe à `submitted`.
7. Pour modifier un document signé, on crée une nouvelle version (copie de la version signée, numéro incrémenté, motif du changement obligatoire).
8. Conservation : la date `retention_until` se calcule à partir de la classe. À échéance, le système crée une demande de destruction (voir P5).

**P3 — Signature électronique**
1. L'utilisateur clique sur « Signer ». Le système affiche la signification (texte FR/EN), le hachage abrégé de la version et la déclaration.
2. `esign.createChallenge` crée un défi à usage unique valide 5 min, puis redirige vers Entra ID avec `prompt=login` (réauthentification) et une exigence MFA (contexte d'authentification, **à confirmer**).
3. Au retour, le jeton est vérifié : `nonce`, `auth_time` de moins de 120 s, MFA présente (`amr` ou `acrs`, **à confirmer**), même `oid` que l'utilisateur de la session.
4. `esign.sign` vérifie que le hachage de la version est toujours le même et que l'étape de signature est attribuée à cet utilisateur et non encore signée. Il enregistre la `Signature`, l'événement d'audit et l'événement `core.signature.applied`.
5. Deux échecs de réauthentification bloquent la signature pendant 15 min et notifient la sécurité (REQ-M0-015).

**P4 — Import de la documentation antérieure**
1. L'AQ ou les AR créent un lot d'import en indiquant la source, la procédure de transfert (SOP) et le responsable.
2. Dépôt des fichiers (glisser-déposer, ZIP, dossier) : pour chaque fichier, calcul du SHA-256, détection des doublons, stockage de l'original intact.
3. Extraction : texte (Tika), OCR FR+EN si pas de couche texte, détection de la langue, extraction des courriels (en-têtes et pièces jointes, qui deviennent des items enfants), détection heuristique de PII. Un document suspecté de contenir des PII reçoit la confidentialité `restricted_pii`.
4. Le système suggère des rattachements (DIN à 8 chiffres reconnus dans `product_presentations`, nom de produit, substance, partenaire, type, date) ; une personne confirme chaque rattachement (ALCOA, attribuable).
5. Pour chaque item confirmé, le système crée un `Document` (`origin = imported`) avec une version `signed` ou `superseded` selon le statut d'origine, l'original comme rendu principal et le texte comme rendu dérivé, puis l'indexe.
6. Clôture : le système génère le **procès-verbal de transfert** (comptes, hachages, anomalies, exclusions), que l'AQ signe `reviewed` (REQ-M0-039, REQ-M0-050).

**P5 — Conservation et destruction contrôlée**
1. Une tâche quotidienne repère les documents dont `retention_until` est échue, sans gel juridique ni lien vers un enregistrement encore actif.
2. Le système crée une `DisposalRequest` (`proposed`), avec la liste des documents et la justification (classe, base légale).
3. Le propriétaire du document et l'AQ l'examinent, puis l'approuvent par signature `approved` (deux personnes distinctes).
4. Exécution : le système vérifie de nouveau l'admissibilité, supprime les objets (après expiration du verrou WORM), détruit la clé de données (effacement cryptographique des PII dans l'audit) et laisse une fiche résiduelle (`lifecycle = disposed` : numéro, type, dates, hachage, lien vers le certificat).
5. Il génère le certificat de destruction (PDF/A signé) et l'audit `dispose`.

**P6 — Échéance réglementaire**
1. Un module appelle `deadlines.schedule` avec la règle, l'entité, le jour 0 et sa preuve.
2. Le moteur calcule `due_at`, crée la tâche liée et planifie les rappels (par défaut J-5, J-2, J0) et l'escalade.
3. Le module appelle `deadlines.markMet` avec la preuve (ex. accusé de réception M6).
4. À `due_at`, si l'échéance n'est pas respectée, elle passe à `missed`. L'escalade atteint `pv_head` et `qa`, et une justification est exigée (déviation M7).
5. Recommencement : `deadlines.restart` crée une nouvelle échéance liée et met l'ancienne à `superseded`.

### 3.2 Machine à états — `DocumentVersion`

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> in_review : submitForReview
  in_review --> draft : reject / contenu modifié
  in_review --> approved : dernière signature « approved »
  approved --> signed : rendu PDF/A + verrou WORM réussis (système)
  approved --> draft : échec de rendu non récupérable (motif)
  signed --> submitted : markSubmitted (M6)
  signed --> superseded : nouvelle version signée
  submitted --> superseded : nouvelle version signée
  signed --> obsolete : retrait sans remplacement
  submitted --> obsolete : retrait sans remplacement
```

| État | Événement | État suivant | Rôle autorisé | Contrôle |
|---|---|---|---|---|
| — | `create` / `newVersion` | `draft` | `core.document.create` (ou `edit` pour une nouvelle version) | Motif obligatoire si la version source est `signed` ; audit |
| `draft` | `updateContent` | `draft` | `core.document.edit` + membre des rédacteurs | Concurrence optimiste (`revision`) ; audit par point de sauvegarde |
| `draft` | `submitForReview` | `in_review` | rédacteur | Aucune suggestion non résolue ; champs fusionnés résolus ; hachage calculé ; plan de signatures complet |
| `in_review` | `reject(reason)` | `draft` | réviseur ou approbateur assigné | Motif obligatoire ; signatures invalidées (`invalidated_at`) |
| `in_review` | `sign(reviewed)` | `in_review` | réviseur assigné | Réauthentification ; hachage inchangé ; séparation des tâches (le réviseur n'est pas l'auteur si `sod.author_cannot_review`) |
| `in_review` | `sign(approved)` (dernière étape) | `approved` | approbateur assigné | Toutes les étapes `reviewed` sont signées ; l'approbateur n'est pas l'auteur |
| `approved` | `render.completed` | `signed` | système | Conformité PDF/A vérifiée ; hachages des rendus enregistrés ; `locked_at` ; verrou WORM |
| `signed` | `markSubmitted` | `submitted` | M6 (compte de service) + signature `submitted` | `submissionId` valide |
| `signed`/`submitted` | `supersede` | `superseded` | système (à la signature de N+1) | Automatique |
| `signed`/`submitted` | `retire(reason)` | `obsolete` | `core.document.approve` + `qa` | Motif ; signature `approved` |

### 3.3 Machines à états — autres entités

| Entité | État | Événement | Suivant | Rôle | Contrôle |
|---|---|---|---|---|---|
| `Deadline` | `open` | `markMet(evidence)` | `met` | module propriétaire (service) | Preuve obligatoire (`evidence_ref`) |
| `Deadline` | `open` | horloge ≥ `due_at` | `missed` | système | Escalade ; tâche « justification de retard » |
| `Deadline` | `open` | `waive(justification)` | `waived` | `core.deadline.waive` (`pv_head`, `qa`) | Motif + signature `approved` |
| `Deadline` | `open`/`missed` | `restart(newDay0)` | `superseded` | module propriétaire | Nouvelle échéance liée (`parent_deadline_id`) |
| `Deadline` | `missed` | `markMet` | `missed` (avec `met_at`) | module | Retard calculé (`late_by_minutes`) |
| `Task` | `open` | `claim`/`assign` | `in_progress` | assigné ou `core.task.assign` | — |
| `Task` | `in_progress` | `block(reason)` | `blocked` | assigné | Motif |
| `Task` | `open`/`in_progress`/`blocked` | `complete(outcome)` | `done` | assigné | Résultat obligatoire si la tâche est liée à une échéance |
| `Task` | tout état sauf `done` | `cancel(reason)` | `cancelled` | créateur ou `core.task.assign` | Motif |
| `ImportBatch` | `draft` → `ingesting` → `review` → `completed` | `start`, `ingest.done`, `close` | — | `core.import.run` / `core.import.review` | PV de transfert signé avant `completed` |
| `DisposalRequest` | `proposed` → `under_review` → `approved` → `executed` (ou `rejected`) | `submit`, `approve`×2, `execute` | — | propriétaire + `qa` | Deux signatures distinctes ; nouvelle vérification de l'admissibilité |
| `ConfigChangeRequest` | `proposed` → `approved` → `applied` (ou `rejected`) | — | — | demandeur ≠ approbateur | REQ-M0-005 |
| `User` | `pending_activation` → `active` → `suspended` → `deactivated` | — | — | `core.user.manage` | Désactivation irréversible (un nouveau compte est requis pour réactiver) |
| `ContractRequest` | `proposed` → `accepted`/`rejected` → `released` | — | — | agent M0 | Version semver publiée |

---

## 4. Rôles et permissions

### 4.1 Modèle
- **RBAC** : les rôles de `01_architecture.md` §6, attribués par `UserRoleAssignment` (validité, portée optionnelle par module ou produit). Chaque rôle donne un ensemble de **permissions** déclarées dans `packages/contracts/src/authz/permissions.ts` sous la forme `<module>.<ressource>.<action>`.
- **Règles par module (ABAC)** : chaque module enregistre ses politiques (`PolicyRegistry.register`) qui affinent une permission selon la ressource : confidentialité, propriétaire, étape de signature assignée, statut, produit. La décision est `deny` par défaut. Une politique peut seulement **restreindre** une permission RBAC, jamais l'élargir.
- **Séparation des tâches** (flags `sod.*`, tous activés par défaut) : l'auteur ne peut ni réviser ni approuver sa propre version. L'admin système ne peut ni signer, ni démasquer de PII, ni modifier une donnée métier. Le demandeur d'un changement de configuration ne peut pas l'approuver.
- **Démasquage des PII** : la permission `core.pii.unmask` ne suffit pas. Un motif choisi dans une liste est exigé, le démasquage dure 15 min, il est audité (`view_pii`) et il reste toujours limité aux champs demandés.
- **Inspecteur** (`read_only_auditor`) : compte nominatif à durée limitée (date de fin obligatoire, au plus 30 jours, prolongeable), lecture de tout ce qui n'est pas `restricted_pii`, piste d'audit, exports d'inspection. Chaque consultation est journalisée dans la session d'inspection.

### 4.2 Matrice rôle × action (M0)

Légende : ✔ = permis ; ◐ = permis sous condition (précisée) ; — = refusé.

| Action (permission) | admin_system | pv_head | pv_specialist | qp_rsd | qa | regulatory_affairs | medical_reviewer | read_only_auditor |
|---|---|---|---|---|---|---|---|---|
| Se connecter, voir son tableau de bord, ses tâches et ses notifications | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `core.user.manage` (inviter, suspendre, désactiver) | ✔ | — | — | — | — | — | — | — |
| `core.role.assign` (demander un rôle) | ✔ | ◐ son équipe PV | — | ◐ RSD | ✔ | — | — | — |
| `core.role.approve` (rôle privilégié, 2e personne) | — | ◐ pour `qa` | — | — | ✔ | — | — | — |
| `core.access.report` (liste des utilisateurs autorisés) | ✔ | ✔ | — | ✔ | ✔ | — | — | ✔ |
| `core.audit.read` (toute la piste) | ◐ technique, sans PII | ✔ | ◐ ses entités | ◐ RSD | ✔ | ◐ ses entités | ◐ ses entités | ✔ |
| `core.audit.export` | — | ✔ | — | ✔ | ✔ | — | — | ✔ |
| `core.audit.verify_chain` | ✔ | — | — | — | ✔ | — | — | ✔ |
| `core.pii.unmask` | — | ✔ | ✔ | — | ◐ enquête | — | ✔ | ◐ sur demande écrite, approuvée par `pv_head` |
| `core.document.read` (selon la confidentialité) | ◐ métadonnées | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ sauf `restricted_pii` |
| `core.document.create` / `edit` | — | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| `core.document.review` (signer `reviewed`) | — | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| `core.document.approve` (signer `approved`) | — | ✔ | — | ✔ | ✔ | ◐ docs AR | ◐ évaluations médicales | — |
| `core.document.export` (DOCX, PDF/A, ZIP) | — | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ (PDF/A des versions signées) |
| `core.document.retire` | — | ◐ + `qa` | — | ◐ + `qa` | ✔ | — | — | — |
| `core.legal_hold.manage` | — | ✔ | — | ✔ | ✔ | — | — | — |
| `core.disposal.request` / `approve` | — | ✔ / ✔ | — | ✔ / ✔ | ✔ / ✔ | ✔ / — | — | — |
| `core.template.manage` | — | ✔ | — | ✔ | ✔ | ✔ | — | — |
| `core.import.run` / `review` | — | ✔ / ✔ | ✔ / — | ✔ / ✔ | ✔ / ✔ | ✔ / ✔ | — | — |
| `core.search.use` (résultats filtrés par ACL) | ◐ métadonnées | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `core.referential.read` | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `core.referential.write` (produits, DIN, substances, partenaires, personnes) | — | ◐ personnes PV | — | ◐ substances, personnes RSD | ✔ | ✔ | — | — |
| `core.deadline.read` | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `core.deadline.waive` | — | ✔ | — | ✔ (règles RSD) | ✔ | — | — | — |
| `core.task.assign` | — | ✔ | — | ✔ | ✔ | ✔ | — | — |
| `core.settings.propose` / `approve` | ✔ / — | — / ✔ | — | — / ✔ (RSD) | — / ✔ | — | — | — |
| `core.flags.propose` / `approve` | ✔ / — | — / ✔ | — | — | — / ✔ | — | — | — |
| `core.holiday.manage` | ✔ (proposition) | — | — | — | ✔ (approbation) | — | — | — |
| `core.system.info` (inventaire, versions, sauvegardes) | ✔ | — | — | — | ✔ | — | — | ✔ |
| `core.inspection.manage` (ouvrir une session d'inspection) | — | ✔ | — | ✔ | ✔ | — | — | — |
| `core.transfer_authorization.manage` (communication hors Québec) | — | ◐ proposition | — | — | ✔ (avec le responsable de la protection des RP) | — | — | — |

Les comptes de service (`service_account`) reçoivent uniquement des permissions techniques nominatives (ex. `m6.submission.mark_sent`). Ils ne signent jamais (aucune signification).

**Rôles ajoutés par décision d'intégration (04 §1 et §5)** :
- `employee` (rôle de base, attribué automatiquement à tout compte humain `active`, non privilégié) : première ligne de la matrice ci-dessus, plus `m1.intake.create_internal` (formulaire interne d'EI, M1), `m7.change.create`, `m7.deviation.open`, `m7.privacy_incident.report`, `m7.training.self`. Aucune lecture de dossier réglementé.
- `privacy_officer` (DC-M7-01, privilégié) : `core.transfer_authorization.manage` (approbation), `core.pii.unmask` (enquête, motif obligatoire), `core.audit.read` (incidents), lecture de E20 ; permissions M7 Loi 25. Ne signe aucun document de PV.
- `executive_reader` (CR-M5-03, non privilégié) : `core.search.use` limité aux documents `internal` signés, `core.deadline.read`, `core.referential.read`, tableaux de bord agrégés sans PII (M0 E2, M1 §9.10, M2, M4 E1, M5, M6, M7) et rapports approuvés. Aucune écriture, aucune signature, aucun démasquage, aucun accès à la piste d'audit.
- Désignation `qhp` (PSQ) : ce n'est pas un rôle RBAC mais une désignation `PersonRegulatoryRole` ; les politiques ABAC de M2 et M3 l'exigent pour les signatures PSQ (repli `m2.qhpRoles` tant qu'aucune désignation n'existe).

---

## 5. Modèle de données du module

### 5.1 Principes
- Fichier : `packages/db/schema/core.prisma` (multi-fichiers Prisma `prismaSchemaFolder` : **à confirmer** selon la version de Prisma retenue au lot M0-04). Base en `snake_case` (`@@map`/`@map`), TypeScript en `camelCase`.
- Identifiants : UUID v7 (`@default(uuid(7))`, **à confirmer** selon la version de Prisma ; sinon génération applicative `uuidv7()`), stockés en `@db.Uuid`. Horodatages en `@db.Timestamptz(6)`, valeur posée par le serveur.
- **Références polymorphes** (`entity_module`, `entity_type`, `entity_id`) sans clé étrangère : elles sont validées par `EntityTypeRegistry` (§7.1).
- **PII** : les colonnes marquées `/// @pii` contiennent un chiffrement applicatif (`Bytes`, enveloppe AES-256-GCM), avec une clé de données par enregistrement (`EncryptionKey`) qui permet l'effacement cryptographique. Les éventuelles colonnes de recherche sont des index aveugles HMAC (`*_bidx`). Une extension Prisma (`packages/security`) chiffre, déchiffre et masque les valeurs.
- **Ajout seulement** : `audit_events`, `auth_events`, `signatures`, `deadline_reminders` et `event_outbox` (une fois publié) reçoivent un `REVOKE UPDATE, DELETE` pour le rôle applicatif et un déclencheur `BEFORE UPDATE OR DELETE` qui lève une exception (migration SQL brute).
- Suppression logique : `deleted_at`, `deleted_by`, `delete_reason`, dans un audit obligatoire.

### 5.2 Schéma Prisma (core)

```prisma
// packages/db/schema/core.prisma — propriété exclusive de M0. Toute modification passe par une demande de contrat.
generator client {
  provider        = "prisma-client-js"
  previewFeatures = ["postgresqlExtensions"]   // requis pour `extensions` (à confirmer selon la version de Prisma)
}

datasource db {
  provider   = "postgresql"
  url        = env("DATABASE_URL")
  extensions = [pgcrypto, pg_trgm, unaccent, citext]
}

// ───────────────────────────── Énumérations ─────────────────────────────
enum ModuleCode { m0 m1 m2 m3 m4 m5 m6 m7 }
enum Locale { fr en }
enum DocLanguage { fr en bilingual other }
enum Confidentiality { internal confidential restricted_pii }

enum OrganizationRole {
  biomed licensor cmo three_pl @map("3pl") cro distributor pv_vendor hosting_provider authority other
}
enum PartnerType { licensor cmo three_pl @map("3pl") cro distributor pv_vendor hosting_provider it_vendor }   // it_vendor : DC-M7-04 (04 §1)
enum AgreementKind { quality_agreement sdea licence supply service data_processing hosting }

enum RsdSchedule { annex1_narcotic annex2_part1_controlled annex2_part3_anabolic targeted restricted none }
enum RsdSymbol { N C T none }
enum ProductStatus { development submitted authorized marketed dormant discontinued }
enum DinStatus { pending assigned marketed dormant cancelled }
enum AuthorizationType {
  din noc admin_submission rsd_dealer_licence del import_permit export_permit ramq_listing ramq_manufacturer_recognition
  del_amendment pcpa_tpf inesss_evaluation market_notification right_to_sell small_business_status   // CR-M5-01 (04 §1) ; le détail reste dans M5AuthorizationDetail.subtype
}
enum AuthorizationStatus { draft pending active suspended expired cancelled }
enum RegulatoryRole { rp qp aqp pv_head pv_head_alternate qa_head privacy_officer qhp }   // qhp = PSQ (professionnel de la santé qualifié) : DC-M2-04

enum UserStatus { pending_activation active suspended deactivated }
enum AuthEventType {
  login_success login_failure logout session_timeout reauth_success reauth_failure mfa_missing token_refresh_failure
}
enum ActorType { user service system }

enum DocumentType {
  template sop policy form report correspondence evidence publication agreement
  submission_package validation_record certificate legacy other
}
enum DocumentOrigin { native imported generated }
enum DocumentLifecycle { active pending_disposal disposed }
enum DocumentVersionStatus { draft in_review approved signed submitted superseded obsolete }
enum ContentFormat { tiptap_json binary }
enum RenditionFormat { docx pdfa pdf xml zip text_extract ocr_pdf original }
enum SignatureMeaning { authored reviewed approved submitted acknowledged witnessed }   // acknowledged : DC-M7-02 (attestation de formation) ; witnessed : témoin RSD (INT-07)
enum SignatureTargetKind { document_version entity_snapshot }
enum SignatureStepStatus { pending signed declined cancelled }
enum RetentionTrigger { created closed superseded product_discontinued authorization_expired custom }
enum RetentionEndAction { review destroy anonymize keep_permanent }
enum DisposalStatus { proposed under_review approved executed rejected }

enum DeadlineStatus { open met missed waived superseded }
enum TaskStatus { open in_progress blocked done cancelled }
enum TaskPriority { low normal high critical }
enum NotificationChannel { in_app email }
enum NotificationStatus { queued sent failed read }

enum ImportBatchStatus { draft ingesting review completed cancelled }
enum ImportItemStatus { received extracted needs_review confirmed excluded failed duplicate }

enum SubmissionAuthority { HC_CV HC_MHPD HC_PDD HC_OCS HC_ROEB HC_SHORTAGES RAMQ INESSS pCPA CAI }   // DC-M2-01, DC-M6-01, M4-00, DC-M7-05 (04 §1)
enum SubmissionChannel { CESG_AS2 CESG_USP CESG_API CVP_AS2 email portal fax mail physical_media }   // DC-M6-01 : CESG_WEBTRADER remplacé par CESG_USP
enum SubmissionStatus { draft packaging ready queued sent acknowledged rejected cancelled }            // DC-M6-01 (correspondance avec M6Transmission : M6 §3.3)
enum SearchRecordSource {   // CR-M5-02, DC-M3-03
  literature bdpp recalls cv_database web foreign_authority noc gsur patent_register data_protection
  shortages gazette regulatory_web ramq inesss pcpa internal_document
}
enum ConfigChangeStatus { proposed approved applied rejected }
enum ContractRequestStatus { proposed accepted rejected released }

// ───────────────────────────── Référentiels ─────────────────────────────
model Organization {
  id                        String             @id @default(uuid(7)) @db.Uuid
  legalName                 String             @map("legal_name")
  nameOnRsdLicence          String?            @map("name_on_rsd_licence")
  neq                       String?            @unique @db.Char(10)          // Numéro d'entreprise du Québec
  delNumber                 String?            @map("del_number")             // ex. 101061-B
  address                   Json                                              // {line1, city, province, postalCode, country}
  countryCode               String             @map("country_code") @db.Char(2)
  provinceCode              String?            @map("province_code") @db.VarChar(3) // QC, ON…
  roles                     OrganizationRole[]
  smallBusinessStatusUntil  DateTime?          @map("small_business_status_until") @db.Date
  createdAt                 DateTime           @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt                 DateTime           @updatedAt @map("updated_at") @db.Timestamptz(6)
  deletedAt                 DateTime?          @map("deleted_at") @db.Timestamptz(6)
  deleteReason              String?            @map("delete_reason")
  partners                  Partner[]
  persons                   Person[]
  authorizationsHeld        RegulatoryAuthorization[]
  transferAuthorizations    DataTransferAuthorization[]
  @@map("organizations")
}

model Partner {
  id             String             @id @default(uuid(7)) @db.Uuid
  organizationId String             @map("organization_id") @db.Uuid
  organization   Organization       @relation(fields: [organizationId], references: [id])
  partnerType    PartnerType        @map("partner_type")
  active         Boolean            @default(true)
  agreements     PartnerAgreement[]
  licensedProducts Product[]        @relation("ProductLicensor")
  createdAt      DateTime           @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt      DateTime           @updatedAt @map("updated_at") @db.Timestamptz(6)
  deletedAt      DateTime?          @map("deleted_at") @db.Timestamptz(6)
  @@unique([organizationId, partnerType])
  @@map("partners")
}

model PartnerAgreement {                          // AJOUT (02 : « agreements[] »)
  id            String        @id @default(uuid(7)) @db.Uuid
  partnerId     String        @map("partner_id") @db.Uuid
  partner       Partner       @relation(fields: [partnerId], references: [id])
  kind          AgreementKind
  documentId    String        @map("document_id") @db.Uuid
  document      Document      @relation(fields: [documentId], references: [id])
  effectiveFrom DateTime      @map("effective_from") @db.Date
  effectiveTo   DateTime?     @map("effective_to") @db.Date
  createdAt     DateTime      @default(now()) @map("created_at") @db.Timestamptz(6)
  @@map("partner_agreements")
}

model Substance {
  id          String      @id @default(uuid(7)) @db.Uuid
  innFr       String      @map("inn_fr")
  innEn       String      @map("inn_en")
  rsdSchedule RsdSchedule @map("rsd_schedule")
  symbol      RsdSymbol
  atcCode     String?     @map("atc_code") @db.VarChar(7)
  products    ProductSubstance[]
  createdAt   DateTime    @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt   DateTime    @updatedAt @map("updated_at") @db.Timestamptz(6)
  deletedAt   DateTime?   @map("deleted_at") @db.Timestamptz(6)
  @@unique([innFr])
  @@map("substances")
}

model Product {
  id                 String              @id @default(uuid(7)) @db.Uuid
  brandName          String              @map("brand_name")        // ex. Bio-Méthylphénidate ER
  dosageForm         String              @map("dosage_form")       // code de forme (liste contrôlée, à confirmer avec M5 : codes BDPP)
  route              String
  sterile            Boolean             @default(false)
  storageCondition   String?             @map("storage_condition") // AJOUT ex. « 2-8 °C »
  licensorPartnerId  String?             @map("licensor_partner_id") @db.Uuid
  licensor           Partner?            @relation("ProductLicensor", fields: [licensorPartnerId], references: [id])
  status             ProductStatus
  substances         ProductSubstance[]
  presentations      ProductPresentation[]
  createdAt          DateTime            @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt          DateTime            @updatedAt @map("updated_at") @db.Timestamptz(6)
  deletedAt          DateTime?           @map("deleted_at") @db.Timestamptz(6)
  @@unique([brandName])
  @@map("products")
}

model ProductSubstance {                          // AJOUT : remplace « substance_ids[] » (intégrité référentielle)
  productId   String    @map("product_id") @db.Uuid
  substanceId String    @map("substance_id") @db.Uuid
  product     Product   @relation(fields: [productId], references: [id])
  substance   Substance @relation(fields: [substanceId], references: [id])
  @@id([productId, substanceId])
  @@map("product_substances")
}

model ProductPresentation {
  id          String     @id @default(uuid(7)) @db.Uuid
  productId   String     @map("product_id") @db.Uuid
  product     Product    @relation(fields: [productId], references: [id])
  strength    String                                     // ex. « 36 mg »
  din         String?    @unique @db.Char(8)             // un DIN par teneur ; contrôle : ^[0-9]{8}$
  dinStatus   DinStatus  @map("din_status")
  marketDate  DateTime?  @map("market_date") @db.Date
  upcGtin     String?    @map("upc_gtin") @db.VarChar(14)
  unitsPerPack             Int?     @map("units_per_pack")                         // M4-00 : format de l'emballage
  substanceAmountPerUnitMg Decimal? @map("substance_amount_per_unit_mg") @db.Decimal(18,6) // M4-00 : conversion en mg (rapport mensuel RSD)
  baseUnit                 String?  @map("base_unit")                              // M4-00 : « mg » par défaut
  authorizations RegulatoryAuthorization[]
  createdAt   DateTime   @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt   DateTime   @updatedAt @map("updated_at") @db.Timestamptz(6)
  deletedAt   DateTime?  @map("deleted_at") @db.Timestamptz(6)
  @@unique([productId, strength])
  @@map("product_presentations")
}

model RegulatoryAuthorization {
  id                     String              @id @default(uuid(7)) @db.Uuid
  type                   AuthorizationType
  number                 String?
  status                 AuthorizationStatus
  holderOrganizationId   String              @map("holder_organization_id") @db.Uuid
  holder                 Organization        @relation(fields: [holderOrganizationId], references: [id])
  productPresentationId  String?             @map("product_presentation_id") @db.Uuid
  presentation           ProductPresentation? @relation(fields: [productPresentationId], references: [id])
  issuedAt               DateTime?           @map("issued_at") @db.Date
  expiresAt              DateTime?           @map("expires_at") @db.Date
  conditions             String?                                       // texte des conditions (FR/EN selon l'acte)
  createdAt              DateTime            @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt              DateTime            @updatedAt @map("updated_at") @db.Timestamptz(6)
  deletedAt              DateTime?           @map("deleted_at") @db.Timestamptz(6)
  @@index([type, status])
  @@index([expiresAt])
  @@map("regulatory_authorizations")
}

model Person {                                   // RP, RQ, RQS au sens du RSD ; responsables PV/AQ ; responsable Loi 25
  id             String                 @id @default(uuid(7)) @db.Uuid
  userId         String?                @unique @map("user_id") @db.Uuid
  user           User?                  @relation(fields: [userId], references: [id])
  organizationId String                 @map("organization_id") @db.Uuid
  organization   Organization           @relation(fields: [organizationId], references: [id])
  fullName       String                 @map("full_name")     // renseignement personnel d'employé : exclu des journaux
  title          String?
  workEmail      String?                @map("work_email") @db.Citext
  roleTenures    PersonRegulatoryRole[]
  createdAt      DateTime               @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt      DateTime               @updatedAt @map("updated_at") @db.Timestamptz(6)
  deletedAt      DateTime?              @map("deleted_at") @db.Timestamptz(6)
  @@map("persons")
}

model PersonRegulatoryRole {                    // AJOUT : remplace « roles_regulatory[] » (historique des désignations)
  id                    String         @id @default(uuid(7)) @db.Uuid
  personId              String         @map("person_id") @db.Uuid
  person                Person         @relation(fields: [personId], references: [id])
  role                  RegulatoryRole
  siteRef               String?        @map("site_ref")     // installation RSD (référence M4/M5)
  validFrom             DateTime       @map("valid_from") @db.Date
  validTo               DateTime?      @map("valid_to") @db.Date
  designationDocumentId String?        @map("designation_document_id") @db.Uuid
  createdAt             DateTime       @default(now()) @map("created_at") @db.Timestamptz(6)
  @@index([role, validTo])
  @@map("person_regulatory_roles")
}

// ───────────────────────────── Identité et accès ─────────────────────────────
model User {
  id                  String               @id @default(uuid(7)) @db.Uuid
  oidcIssuer          String               @map("oidc_issuer")
  oidcSubject         String               @map("oidc_subject")       // claim `oid` Entra ID (stable), à confirmer vs `sub`
  email               String               @db.Citext
  displayName         String               @map("display_name")
  locale              Locale               @default(fr)
  status              UserStatus           @default(pending_activation)
  isServiceAccount    Boolean              @default(false) @map("is_service_account")
  accessExpiresAt     DateTime?            @map("access_expires_at") @db.Timestamptz(6) // obligatoire pour read_only_auditor
  esignDeclarationVersion String?          @map("esign_declaration_version")
  esignDeclarationAcceptedAt DateTime?     @map("esign_declaration_accepted_at") @db.Timestamptz(6)
  lastLoginAt         DateTime?            @map("last_login_at") @db.Timestamptz(6)
  person              Person?
  roleAssignments     UserRoleAssignment[] @relation("Assignee")
  createdAt           DateTime             @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt           DateTime             @updatedAt @map("updated_at") @db.Timestamptz(6)
  deactivatedAt       DateTime?            @map("deactivated_at") @db.Timestamptz(6)
  @@unique([oidcIssuer, oidcSubject])
  @@unique([email])
  @@map("users")
}

model Role {                                    // AJOUT : rôles en table (02 : « roles[] » sur User)
  code        String               @id                  // admin_system, pv_head, …
  labelKey    String               @map("label_key")    // clé i18n
  privileged  Boolean              @default(false)      // exige une 2e approbation
  permissions String[]                                  // codes déclarés dans contracts/authz
  assignments UserRoleAssignment[]
  @@map("roles")
}

model UserRoleAssignment {                      // AJOUT
  id                String     @id @default(uuid(7)) @db.Uuid
  userId            String     @map("user_id") @db.Uuid
  user              User       @relation("Assignee", fields: [userId], references: [id])
  roleCode          String     @map("role_code")
  role              Role       @relation(fields: [roleCode], references: [code])
  scopeModule       ModuleCode? @map("scope_module")
  scopeProductId    String?    @map("scope_product_id") @db.Uuid
  validFrom         DateTime   @default(now()) @map("valid_from") @db.Timestamptz(6)
  validTo           DateTime?  @map("valid_to") @db.Timestamptz(6)
  requestedBy       String     @map("requested_by") @db.Uuid
  approvedBy        String?    @map("approved_by") @db.Uuid
  trainingEvidenceDocumentId String? @map("training_evidence_document_id") @db.Uuid
  revokedAt         DateTime?  @map("revoked_at") @db.Timestamptz(6)
  revokedBy         String?    @map("revoked_by") @db.Uuid
  revokeReason      String?    @map("revoke_reason")
  createdAt         DateTime   @default(now()) @map("created_at") @db.Timestamptz(6)
  @@index([userId, revokedAt])
  @@map("user_role_assignments")
}

model AuthEvent {                               // AJOUT — journal des connexions (ajout seulement)
  id           BigInt        @id @default(autoincrement())
  at           DateTime      @default(now()) @db.Timestamptz(6)
  type         AuthEventType
  userId       String?       @map("user_id") @db.Uuid
  subjectHash  String?       @map("subject_hash")     // HMAC du login tenté si utilisateur inconnu
  sessionId    String?       @map("session_id")
  ipAddress    String?       @map("ip_address") @db.Inet
  userAgent    String?       @map("user_agent")
  sessionDurationSec Int?    @map("session_duration_sec")
  detail       Json?                                  // sans PII
  @@index([userId, at])
  @@map("auth_events")
}

model InspectionSession {                       // AJOUT — espace inspecteur
  id             String    @id @default(uuid(7)) @db.Uuid
  authority      String                               // ex. « Santé Canada — Inspection BPV »
  inspectorUserIds String[] @map("inspector_user_ids") @db.Uuid
  openedBy       String    @map("opened_by") @db.Uuid
  startsAt       DateTime  @map("starts_at") @db.Timestamptz(6)
  endsAt         DateTime  @map("ends_at") @db.Timestamptz(6)
  itemsProvided  Json      @default("[]") @map("items_provided") // [{documentVersionId|exportId, at, by}]
  closedAt       DateTime? @map("closed_at") @db.Timestamptz(6)
  @@map("inspection_sessions")
}

// ───────────────────────────── Fichiers et chiffrement ─────────────────────────────
model FileObject {                              // AJOUT — référence unique vers le stockage objet
  id              String    @id @default(uuid(7)) @db.Uuid
  bucket          String
  objectKey       String    @map("object_key")
  objectVersionId String?   @map("object_version_id")
  sizeBytes       BigInt    @map("size_bytes")
  mime            String
  sha256          String    @db.Char(64)
  wormRetainUntil DateTime? @map("worm_retain_until") @db.Timestamptz(6)
  encryptionKeyId String?   @map("encryption_key_id") @db.Uuid
  uploadedBy      String    @map("uploaded_by") @db.Uuid
  createdAt       DateTime  @default(now()) @map("created_at") @db.Timestamptz(6)
  purgedAt        DateTime? @map("purged_at") @db.Timestamptz(6)  // destruction contrôlée
  attachments     Attachment[]
  renditions      DocumentRendition[]
  @@unique([bucket, objectKey, objectVersionId])
  @@index([sha256])
  @@map("file_objects")
}

model EncryptionKey {                           // AJOUT — clé de données par enregistrement (effacement cryptographique)
  id           String    @id @default(uuid(7)) @db.Uuid
  scopeModule  ModuleCode @map("scope_module")
  scopeType    String    @map("scope_type")
  scopeId      String    @map("scope_id") @db.Uuid
  wrappedKey   Bytes     @map("wrapped_key")       // enveloppée par la KEK du coffre de clés (Canada)
  kekId        String    @map("kek_id")
  createdAt    DateTime  @default(now()) @map("created_at") @db.Timestamptz(6)
  destroyedAt  DateTime? @map("destroyed_at") @db.Timestamptz(6)
  destroyedByDisposalId String? @map("destroyed_by_disposal_id") @db.Uuid
  @@unique([scopeModule, scopeType, scopeId])
  @@map("encryption_keys")
}

model Attachment {
  id           String     @id @default(uuid(7)) @db.Uuid
  ownerModule  ModuleCode @map("owner_module")
  ownerType    String     @map("owner_type")
  ownerId      String     @map("owner_id") @db.Uuid
  fileId       String     @map("file_id") @db.Uuid
  file         FileObject @relation(fields: [fileId], references: [id])
  mime         String
  hash         String     @db.Char(64)
  piiFlag      Boolean    @default(false) @map("pii_flag")
  createdBy    String     @map("created_by") @db.Uuid
  createdAt    DateTime   @default(now()) @map("created_at") @db.Timestamptz(6)
  deletedAt    DateTime?  @map("deleted_at") @db.Timestamptz(6)
  deleteReason String?    @map("delete_reason")
  @@index([ownerModule, ownerType, ownerId])
  @@map("attachments")
}

// ───────────────────────────── Documents ─────────────────────────────
model ClassificationNode {                      // AJOUT — plan de classement
  id                      String   @id @default(uuid(7)) @db.Uuid
  code                    String   @unique                 // ex. « PV-03-02 »
  parentId                String?  @map("parent_id") @db.Uuid
  parent                  ClassificationNode? @relation("Tree", fields: [parentId], references: [id])
  children                ClassificationNode[] @relation("Tree")
  titleFr                 String   @map("title_fr")
  titleEn                 String   @map("title_en")
  defaultRetentionClass   String   @map("default_retention_class")
  defaultConfidentiality  Confidentiality @map("default_confidentiality")
  active                  Boolean  @default(true)
  documents               Document[]
  @@map("classification_nodes")
}

model RetentionClass {                          // AJOUT — règles de conservation versionnées
  code          String             @id                       // PV_RECORDS_25Y, RSD_RECORDS, PRIVACY_INCIDENT_REGISTER, DEFAULT_UNCLASSIFIED…
  version       Int
  titleFr       String             @map("title_fr")
  titleEn       String             @map("title_en")
  legalBasis    String             @map("legal_basis")       // ex. « RAD C.01.020(2) »
  trigger       RetentionTrigger
  durationYears Int?               @map("duration_years")    // null = permanent
  endAction     RetentionEndAction @map("end_action")
  approvedBy    String?            @map("approved_by") @db.Uuid
  approvedAt    DateTime?          @map("approved_at") @db.Timestamptz(6)
  @@map("retention_classes")
}

model Document {
  id                   String            @id @default(uuid(7)) @db.Uuid
  number               String            @unique                 // BIO-DOC-2026-000123 ; SOP : BIO-SOP-PV-001
  type                 DocumentType
  title                String
  module               ModuleCode
  language             DocLanguage
  confidentiality      Confidentiality
  origin               DocumentOrigin    @default(native)
  classificationNodeId String            @map("classification_node_id") @db.Uuid
  classificationNode   ClassificationNode @relation(fields: [classificationNodeId], references: [id])
  retentionClassCode   String            @map("retention_class_code")
  retentionStartsAt    DateTime?         @map("retention_starts_at") @db.Timestamptz(6)
  retentionUntil       DateTime?         @map("retention_until") @db.Timestamptz(6)   // null = indéterminé (jamais détruit)
  legalHold            Boolean           @default(false) @map("legal_hold")
  lifecycle            DocumentLifecycle @default(active)
  ownerUserId          String            @map("owner_user_id") @db.Uuid
  templateDocumentId   String?           @map("template_document_id") @db.Uuid
  currentVersionId     String?           @unique @map("current_version_id") @db.Uuid  // dernière version
  effectiveVersionId   String?           @unique @map("effective_version_id") @db.Uuid // dernière version signée en vigueur
  versions             DocumentVersion[]
  links                DocumentLink[]
  agreements           PartnerAgreement[]
  createdBy            String            @map("created_by") @db.Uuid
  createdAt            DateTime          @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt            DateTime          @updatedAt @map("updated_at") @db.Timestamptz(6)
  deletedAt            DateTime?         @map("deleted_at") @db.Timestamptz(6)
  deleteReason         String?           @map("delete_reason")
  @@index([module, type])
  @@index([retentionUntil, legalHold, lifecycle])
  @@map("documents")
}

model DocumentLink {                            // AJOUT — remplace « entity_ref » (plusieurs liens)
  documentId   String     @map("document_id") @db.Uuid
  document     Document   @relation(fields: [documentId], references: [id])
  entityModule ModuleCode @map("entity_module")
  entityType   String     @map("entity_type")
  entityId     String     @map("entity_id") @db.Uuid
  linkRole     String     @default("subject") @map("link_role")   // subject, evidence, reference
  createdBy    String     @map("created_by") @db.Uuid
  createdAt    DateTime   @default(now()) @map("created_at") @db.Timestamptz(6)
  @@id([documentId, entityModule, entityType, entityId, linkRole])
  @@index([entityModule, entityType, entityId])
  @@map("document_links")
}

model DocumentVersion {
  id              String                @id @default(uuid(7)) @db.Uuid
  documentId      String                @map("document_id") @db.Uuid
  document        Document              @relation(fields: [documentId], references: [id])
  version         String                                        // « 1.0 », « 1.1 », « 2.0 »
  major           Int
  minor           Int
  status          DocumentVersionStatus @default(draft)
  contentFormat   ContentFormat         @map("content_format")
  contentRef      Json?                 @map("content_ref")       // TipTap JSON (brouillon)
  frozenContent   Json?                 @map("frozen_content")    // TipTap JSON figé à in_review
  mergeSnapshot   Json?                 @map("merge_snapshot")    // {key: {value, sourceRef, resolvedAt}}
  yjsState        Bytes?                @map("yjs_state")         // état collaboratif (brouillon)
  revision        Int                   @default(0)               // concurrence optimiste
  sourceFileId    String?               @map("source_file_id") @db.Uuid   // binaire importé/déposé
  hashSha256      String?               @map("hash_sha256") @db.Char(64)  // hachage canonique (JCS) du contenu figé + métadonnées
  changeReason    String?               @map("change_reason")
  changeSummary   String?               @map("change_summary")
  effectiveAt     DateTime?             @map("effective_at") @db.Timestamptz(6)  // AJOUT : date d'entrée en vigueur (SOP)
  lockedAt        DateTime?             @map("locked_at") @db.Timestamptz(6)
  supersededById  String?               @map("superseded_by_id") @db.Uuid
  renditions      DocumentRendition[]
  signatures      Signature[]
  signatureSteps  SignatureStep[]
  comments        DocumentComment[]
  createdBy       String                @map("created_by") @db.Uuid
  createdAt       DateTime              @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt       DateTime              @updatedAt @map("updated_at") @db.Timestamptz(6)
  @@unique([documentId, major, minor])
  @@index([status])
  @@map("document_versions")
}

model DocumentRendition {                       // AJOUT — remplace « rendered_files[] »
  id                    String          @id @default(uuid(7)) @db.Uuid
  documentVersionId     String          @map("document_version_id") @db.Uuid
  documentVersion       DocumentVersion @relation(fields: [documentVersionId], references: [id])
  format                RenditionFormat
  language              DocLanguage
  fileId                String          @map("file_id") @db.Uuid
  file                  FileObject      @relation(fields: [fileId], references: [id])
  conformance           String?                                  // « PDF/A-2b » (profil à confirmer)
  conformanceReport     Json?           @map("conformance_report")
  includesSignaturePage Boolean         @default(false) @map("includes_signature_page")
  generatorVersion      String          @map("generator_version") // inventaire (REQ-M0-003)
  createdAt             DateTime        @default(now()) @map("created_at") @db.Timestamptz(6)
  @@index([documentVersionId, format])
  @@map("document_renditions")
}

model DocumentComment {                         // AJOUT — commentaires ancrés (fils)
  id                String          @id @default(uuid(7)) @db.Uuid
  documentVersionId String          @map("document_version_id") @db.Uuid
  documentVersion   DocumentVersion @relation(fields: [documentVersionId], references: [id])
  threadId          String          @map("thread_id") @db.Uuid
  anchorId          String?         @map("anchor_id")            // id de la marque TipTap
  authorId          String          @map("author_id") @db.Uuid
  body              String                                        // aucune PII patient (avertissement à l'écran)
  resolvedAt        DateTime?       @map("resolved_at") @db.Timestamptz(6)
  resolvedBy        String?         @map("resolved_by") @db.Uuid
  createdAt         DateTime        @default(now()) @map("created_at") @db.Timestamptz(6)
  deletedAt         DateTime?       @map("deleted_at") @db.Timestamptz(6)
  @@index([documentVersionId, threadId])
  @@map("document_comments")
}

model DocumentTypePolicy {                      // AJOUT — plan de signatures et règles par type
  documentType       DocumentType  @id @map("document_type")
  requiredSteps      Json          @map("required_steps")   // [{order, meaning, role, minSigners}]
  numberingPattern   String        @map("numbering_pattern") // ex. « BIO-SOP-{area}-{seq:3} »
  defaultRetention   String        @map("default_retention")
  periodicReviewMonths Int?        @map("periodic_review_months")
  @@map("document_type_policies")
}

model LegalHold {                               // AJOUT
  id          String     @id @default(uuid(7)) @db.Uuid
  reason      String
  scope       Json                                // {documentIds?:[], entity?:{module,type,id}, query?:{…}}
  placedBy    String     @map("placed_by") @db.Uuid
  placedAt    DateTime   @default(now()) @map("placed_at") @db.Timestamptz(6)
  releasedBy  String?    @map("released_by") @db.Uuid
  releasedAt  DateTime?  @map("released_at") @db.Timestamptz(6)
  @@map("legal_holds")
}

model DisposalRequest {                         // AJOUT
  id                    String         @id @default(uuid(7)) @db.Uuid
  number                String         @unique                    // BIO-DSP-2027-000001
  status                DisposalStatus @default(proposed)
  documentIds           String[]       @map("document_ids") @db.Uuid
  justification         String
  requestedBy           String         @map("requested_by") @db.Uuid
  executedAt            DateTime?      @map("executed_at") @db.Timestamptz(6)
  certificateDocumentId String?        @map("certificate_document_id") @db.Uuid
  createdAt             DateTime       @default(now()) @map("created_at") @db.Timestamptz(6)
  @@map("disposal_requests")
}

// ───────────────────────────── Signatures ─────────────────────────────
model SignatureStep {                           // AJOUT — étapes attendues
  id                String              @id @default(uuid(7)) @db.Uuid
  documentVersionId String              @map("document_version_id") @db.Uuid
  documentVersion   DocumentVersion     @relation(fields: [documentVersionId], references: [id])
  order             Int
  meaning           SignatureMeaning
  assigneeUserId    String?             @map("assignee_user_id") @db.Uuid
  assigneeRole      String?             @map("assignee_role")
  status            SignatureStepStatus @default(pending)
  signatureId       String?             @unique @map("signature_id") @db.Uuid
  taskId            String?             @map("task_id") @db.Uuid
  declineReason     String?             @map("decline_reason")
  @@unique([documentVersionId, order])
  @@map("signature_steps")
}

model SignatureChallenge {                      // AJOUT — défi de réauthentification à usage unique
  id          String           @id @default(uuid(7)) @db.Uuid
  userId      String           @map("user_id") @db.Uuid
  targetKind  SignatureTargetKind @map("target_kind")
  targetId    String           @map("target_id") @db.Uuid
  meaning     SignatureMeaning
  targetHash  String           @map("target_hash") @db.Char(64)
  nonceHash   String           @map("nonce_hash") @db.Char(64)
  expiresAt   DateTime         @map("expires_at") @db.Timestamptz(6)
  consumedAt  DateTime?        @map("consumed_at") @db.Timestamptz(6)
  failures    Int              @default(0)
  createdAt   DateTime         @default(now()) @map("created_at") @db.Timestamptz(6)
  @@map("signature_challenges")
}

model SignedSnapshot {                          // AJOUT — signature d'une entité (ex. évaluation médicale M1)
  id           String     @id @default(uuid(7)) @db.Uuid
  entityModule ModuleCode @map("entity_module")
  entityType   String     @map("entity_type")
  entityId     String     @map("entity_id") @db.Uuid
  canonicalJson Json      @map("canonical_json")   // PII chiffrées en enveloppe
  hashSha256   String     @map("hash_sha256") @db.Char(64)
  createdAt    DateTime   @default(now()) @map("created_at") @db.Timestamptz(6)
  @@map("signed_snapshots")
}

model Signature {                               // ajout seulement
  id                 String              @id @default(uuid(7)) @db.Uuid
  targetKind         SignatureTargetKind @default(document_version) @map("target_kind")
  documentVersionId  String?             @map("document_version_id") @db.Uuid
  documentVersion    DocumentVersion?    @relation(fields: [documentVersionId], references: [id])
  snapshotId         String?             @map("snapshot_id") @db.Uuid
  signerUserId       String              @map("signer_user_id") @db.Uuid
  signerPrintedName  String              @map("signer_printed_name")   // figé à la signature
  signerTitle        String?             @map("signer_title")
  meaning            SignatureMeaning
  meaningStatementFr String              @map("meaning_statement_fr")
  meaningStatementEn String              @map("meaning_statement_en")
  reason             String?
  signedAt           DateTime            @default(now()) @map("signed_at") @db.Timestamptz(6)
  authMethod         String              @map("auth_method")            // « oidc_reauth_mfa »
  authTime           DateTime            @map("auth_time") @db.Timestamptz(6)
  signedHash         String              @map("signed_hash") @db.Char(64) // hachage de la cible au moment de signer
  auditEventId       String              @map("audit_event_id") @db.Uuid
  invalidatedAt      DateTime?           @map("invalidated_at") @db.Timestamptz(6) // seulement avant l'état signed (rejet)
  invalidationReason String?             @map("invalidation_reason")
  @@index([documentVersionId])
  @@index([signerUserId, signedAt])
  @@map("signatures")
}

// ───────────────────────────── Audit ─────────────────────────────
model AuditEvent {                              // ajout seulement ; chaîné par hachage
  id            String     @id @default(uuid(7)) @db.Uuid
  seq           BigInt     @unique @default(autoincrement())   // AJOUT : ordre de chaînage
  at            DateTime   @default(now()) @db.Timestamptz(6)  // horloge du serveur de BD
  actorType     ActorType  @map("actor_type")                  // AJOUT
  actorId       String     @map("actor_id") @db.Uuid
  onBehalfOfId  String?    @map("on_behalf_of_id") @db.Uuid    // AJOUT (compte de service agissant pour un utilisateur)
  action        String                                         // create|update|soft_delete|restore|sign|export|submit|view_pii|status_change|grant|revoke|config_change|dispose|login…
  module        ModuleCode                                     // AJOUT
  entityType    String     @map("entity_type")
  entityId      String     @map("entity_id") @db.Uuid
  before        Json?                                          // PII en enveloppe {"$enc":…, "kid":…}
  after         Json?
  changedPaths  String[]   @map("changed_paths")               // AJOUT
  reason        String?
  approvedBy    String?    @map("approved_by") @db.Uuid        // AJOUT (approbateur, REQ-M0-019)
  correlationId String     @map("correlation_id")              // AJOUT
  sessionId     String?    @map("session_id")
  prevHash      String     @map("prev_hash") @db.Char(64)
  hash          String     @unique @db.Char(64)
  schemaVersion Int        @default(1) @map("schema_version")
  @@index([entityType, entityId, seq])
  @@index([actorId, at])
  @@index([module, at])
  @@map("audit_events")
}

model AuditAnchor {                             // AJOUT — ancrage périodique hors base (WORM)
  id          String   @id @default(uuid(7)) @db.Uuid
  upToSeq     BigInt   @map("up_to_seq")
  lastHash    String   @map("last_hash") @db.Char(64)
  objectKey   String   @map("object_key")
  tsaToken    Bytes?   @map("tsa_token")        // jeton d'horodatage RFC 3161 (optionnel, à confirmer)
  anchoredAt  DateTime @default(now()) @map("anchored_at") @db.Timestamptz(6)
  @@map("audit_anchors")
}

// ───────────────────────────── Échéances, tâches, notifications ─────────────────────────────
model Deadline {
  id              String         @id @default(uuid(7)) @db.Uuid
  ruleCode        String         @map("rule_code")
  ruleVersion     Int            @map("rule_version")             // AJOUT
  ruleSnapshot    Json           @map("rule_snapshot")            // AJOUT : définition figée au calcul
  module          ModuleCode                                      // AJOUT
  entityType      String         @map("entity_type")
  entityId        String         @map("entity_id") @db.Uuid
  day0            DateTime       @db.Date                         // date locale (America/Toronto)
  day0At          DateTime?      @map("day0_at") @db.Timestamptz(6)   // AJOUT : instant (règles en heures)
  day0Evidence    Json?          @map("day0_evidence")            // AJOUT : {documentId?, note}
  dueAt           DateTime       @map("due_at") @db.Timestamptz(6)
  status          DeadlineStatus @default(open)
  metAt           DateTime?      @map("met_at") @db.Timestamptz(6)
  metEvidence     Json?          @map("met_evidence")             // AJOUT : {kind, ref}
  lateByMinutes   Int?           @map("late_by_minutes")          // AJOUT
  justification   String?
  escalationLevel Int            @default(0) @map("escalation_level") // AJOUT
  ownerUserId     String?        @map("owner_user_id") @db.Uuid   // AJOUT
  ownerRole       String?        @map("owner_role")               // AJOUT
  parentDeadlineId String?       @map("parent_deadline_id") @db.Uuid // AJOUT (recommencement)
  reminders       DeadlineReminder[]
  createdAt       DateTime       @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt       DateTime       @updatedAt @map("updated_at") @db.Timestamptz(6)
  @@index([status, dueAt])
  @@index([module, entityType, entityId])
  @@map("deadlines")
}

model DeadlineReminder {                        // AJOUT — preuve des rappels et escalades (ajout seulement)
  id          String   @id @default(uuid(7)) @db.Uuid
  deadlineId  String   @map("deadline_id") @db.Uuid
  deadline    Deadline @relation(fields: [deadlineId], references: [id])
  kind        String                               // reminder | escalation
  offsetLabel String   @map("offset_label")        // « J-5 », « J-2 », « J0 », « J+1 »
  sentAt      DateTime @default(now()) @map("sent_at") @db.Timestamptz(6)
  recipients  String[] @db.Uuid
  @@map("deadline_reminders")
}

model HolidayCalendarDay {                      // AJOUT — jours fériés (affichage ; calcul seulement si la règle l'exige)
  id         String   @id @default(uuid(7)) @db.Uuid
  calendar   String                                // CA_FED, QC, ON (ON : jour ouvrable de Santé Canada, M6 ; INT-09)
  date       DateTime @db.Date
  nameFr     String   @map("name_fr")
  nameEn     String   @map("name_en")
  sourceUrl  String   @map("source_url")
  approvedBy String?  @map("approved_by") @db.Uuid
  @@unique([calendar, date])
  @@map("holiday_calendar_days")
}

model Task {
  id            String       @id @default(uuid(7)) @db.Uuid
  number        String       @unique                         // AJOUT : BIO-TSK-2026-000001
  type          String                                       // AJOUT : code déclaré par le module (ex. m1.case.triage)
  module        ModuleCode                                   // AJOUT
  title         String                                       // aucune PII ; clé i18n ou référence métier
  titleKey      String?      @map("title_key")               // AJOUT
  titleParams   Json?        @map("title_params")            // AJOUT (sans PII)
  assigneeId    String?      @map("assignee_id") @db.Uuid
  assigneeRole  String?      @map("assignee_role")           // AJOUT : file par rôle
  dueAt         DateTime?    @map("due_at") @db.Timestamptz(6)
  deadlineId    String?      @map("deadline_id") @db.Uuid    // AJOUT
  entityModule  ModuleCode   @map("entity_module")
  entityType    String       @map("entity_type")
  entityId      String       @map("entity_id") @db.Uuid
  status        TaskStatus   @default(open)
  priority      TaskPriority @default(normal)
  outcome       String?                                      // AJOUT
  blockedReason String?      @map("blocked_reason")          // AJOUT
  createdBy     String       @map("created_by") @db.Uuid
  completedBy   String?      @map("completed_by") @db.Uuid
  completedAt   DateTime?    @map("completed_at") @db.Timestamptz(6)
  createdAt     DateTime     @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt     DateTime     @updatedAt @map("updated_at") @db.Timestamptz(6)
  @@index([assigneeId, status, dueAt])
  @@index([assigneeRole, status, dueAt])
  @@map("tasks")
}

model Notification {                            // AJOUT
  id           String              @id @default(uuid(7)) @db.Uuid
  recipientId  String              @map("recipient_id") @db.Uuid
  channel      NotificationChannel
  templateCode String              @map("template_code")
  params       Json                                         // validé par le schéma Zod du gabarit : aucune PII
  entityModule ModuleCode?         @map("entity_module")
  entityType   String?             @map("entity_type")
  entityId     String?             @map("entity_id") @db.Uuid
  status       NotificationStatus  @default(queued)
  sentAt       DateTime?           @map("sent_at") @db.Timestamptz(6)
  readAt       DateTime?           @map("read_at") @db.Timestamptz(6)
  error        String?
  createdAt    DateTime            @default(now()) @map("created_at") @db.Timestamptz(6)
  @@index([recipientId, status, createdAt])
  @@map("notifications")
}

model NotificationPreference {                  // AJOUT
  userId       String   @map("user_id") @db.Uuid
  templateCode String   @map("template_code")
  emailEnabled Boolean  @default(true) @map("email_enabled")
  digest       String   @default("immediate")              // immediate | daily
  @@id([userId, templateCode])
  @@map("notification_preferences")
}

// ───────────────────────────── Recherche ─────────────────────────────
model SearchEntry {                             // AJOUT — index unifié (colonnes tsvector par migration SQL)
  id              String          @id @default(uuid(7)) @db.Uuid
  sourceModule    ModuleCode      @map("source_module")
  sourceType      String          @map("source_type")
  sourceId        String          @map("source_id") @db.Uuid
  title           String
  body            String                                    // texte sans PII (les PII sont exclues de l'index)
  language        DocLanguage
  tsvFr           Unsupported("tsvector")? @map("tsv_fr")   // GENERATED ALWAYS AS (to_tsvector('biovigil_fr', …)) STORED
  tsvEn           Unsupported("tsvector")? @map("tsv_en")
  productIds      String[]        @map("product_ids") @db.Uuid
  dins            String[]
  docType         String?         @map("doc_type")
  status          String?
  confidentiality Confidentiality
  requiredPermission String       @map("required_permission")
  occurredAt      DateTime?       @map("occurred_at") @db.Timestamptz(6)
  urlPath         String          @map("url_path")
  updatedAt       DateTime        @updatedAt @map("updated_at") @db.Timestamptz(6)
  deletedAt       DateTime?       @map("deleted_at") @db.Timestamptz(6)
  @@unique([sourceModule, sourceType, sourceId])
  @@map("search_entries")
}

model SavedSearch {                             // AJOUT
  id        String   @id @default(uuid(7)) @db.Uuid
  ownerId   String   @map("owner_id") @db.Uuid
  name      String
  query     Json                                  // SearchQuery (contrat)
  shared    Boolean  @default(false)
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
  @@map("saved_searches")
}

model SearchRecord {                            // trace des recherches réglementaires (veille, littérature) — M3/M5 écrivent
  id                 String   @id @default(uuid(7)) @db.Uuid
  source             SearchRecordSource                     // énumération (CR-M5-02) ; écriture par SearchRecordService (DC-M3-03)
  sourceModule       ModuleCode @map("source_module")
  detailRef          Json?    @map("detail_ref")             // {module, type, id} du détail propre au module (ex. M5SearchRecordDetail)
  query              String
  runAt              DateTime @map("run_at") @db.Timestamptz(6)
  resultsCount       Int      @map("results_count")
  reviewerId         String?  @map("reviewer_id") @db.Uuid
  evidenceDocumentId String?  @map("evidence_document_id") @db.Uuid
  @@map("search_records")
}

// ───────────────────────────── Import ─────────────────────────────
model ImportBatch {                             // AJOUT
  id                       String            @id @default(uuid(7)) @db.Uuid
  number                   String            @unique              // BIO-IMP-2026-0001
  sourceDescription        String            @map("source_description")
  procedureDocumentId      String?           @map("procedure_document_id") @db.Uuid
  status                   ImportBatchStatus @default(draft)
  counts                   Json              @default("{}")
  transferRecordDocumentId String?           @map("transfer_record_document_id") @db.Uuid
  startedBy                String            @map("started_by") @db.Uuid
  createdAt                DateTime          @default(now()) @map("created_at") @db.Timestamptz(6)
  completedAt              DateTime?         @map("completed_at") @db.Timestamptz(6)
  items                    ImportItem[]
  @@map("import_batches")
}

model ImportItem {                              // AJOUT
  id                  String           @id @default(uuid(7)) @db.Uuid
  batchId             String           @map("batch_id") @db.Uuid
  batch               ImportBatch      @relation(fields: [batchId], references: [id])
  parentItemId        String?          @map("parent_item_id") @db.Uuid   // pièce jointe d'un courriel
  originalFilename    String           @map("original_filename")
  originalPath        String?          @map("original_path")
  originalModifiedAt  DateTime?        @map("original_modified_at") @db.Timestamptz(6)
  fileId              String           @map("file_id") @db.Uuid
  sha256              String           @db.Char(64)
  mime                String
  status              ImportItemStatus @default(received)
  textFileId          String?          @map("text_file_id") @db.Uuid
  ocrApplied          Boolean          @default(false) @map("ocr_applied")
  ocrConfidence       Float?           @map("ocr_confidence")
  detectedLanguage    DocLanguage?     @map("detected_language")
  piiSuspected        Boolean          @default(false) @map("pii_suspected")
  duplicateOfItemId   String?          @map("duplicate_of_item_id") @db.Uuid
  suggestions         Json?                                            // [{kind:'din', value, presentationId, confidence}]
  confirmedDocumentId String?          @map("confirmed_document_id") @db.Uuid
  reviewedBy          String?          @map("reviewed_by") @db.Uuid
  reviewedAt          DateTime?        @map("reviewed_at") @db.Timestamptz(6)
  errors              Json?
  @@index([batchId, status])
  @@index([sha256])
  @@map("import_items")
}

// ───────────────────────────── Administration, contrats, événements ─────────────────────────────
model Setting {                                 // AJOUT — paramètres typés (registre dans contracts)
  key        String   @id
  value      Json
  version    Int      @default(1)
  updatedBy  String   @map("updated_by") @db.Uuid
  updatedAt  DateTime @updatedAt @map("updated_at") @db.Timestamptz(6)
  @@map("settings")
}

model FeatureFlag {                             // AJOUT
  key           String   @id                      // ex. deadlines.holiday_extension.M1_HC_SERIOUS_DOMESTIC_ADR_15D
  enabled       Boolean
  value         Json?
  prudentDefault Json    @map("prudent_default")
  descriptionKey String  @map("description_key")
  ownerModule   ModuleCode @map("owner_module")
  version       Int      @default(1)
  updatedAt     DateTime @updatedAt @map("updated_at") @db.Timestamptz(6)
  @@map("feature_flags")
}

model ConfigChangeRequest {                     // AJOUT — maîtrise des changements (REQ-M0-005)
  id          String             @id @default(uuid(7)) @db.Uuid
  targetKind  String             @map("target_kind")   // setting | flag | role | retention_class | holiday | template_policy
  targetKey   String             @map("target_key")
  proposed    Json
  current     Json?
  reason      String
  status      ConfigChangeStatus @default(proposed)
  proposedBy  String             @map("proposed_by") @db.Uuid
  approvedBy  String?            @map("approved_by") @db.Uuid
  appliedAt   DateTime?          @map("applied_at") @db.Timestamptz(6)
  createdAt   DateTime           @default(now()) @map("created_at") @db.Timestamptz(6)
  @@map("config_change_requests")
}

model DataTransferAuthorization {               // AJOUT — Loi 25 art. 17 (communication hors Québec)
  id                    String       @id @default(uuid(7)) @db.Uuid
  organizationId        String       @map("organization_id") @db.Uuid
  organization          Organization @relation(fields: [organizationId], references: [id])
  destinationCountry    String       @map("destination_country") @db.Char(2)
  destinationProvince   String?      @map("destination_province") @db.VarChar(3)
  purpose               String
  efvpDocumentId        String       @map("efvp_document_id") @db.Uuid
  agreementDocumentId   String       @map("agreement_document_id") @db.Uuid
  validFrom             DateTime     @map("valid_from") @db.Date
  validTo               DateTime?    @map("valid_to") @db.Date
  approvedBy            String       @map("approved_by") @db.Uuid    // responsable de la protection des RP ou délégué
  createdAt             DateTime     @default(now()) @map("created_at") @db.Timestamptz(6)
  @@map("data_transfer_authorizations")
}

model ContractRequest {                         // AJOUT — miroir des fichiers docs/contract-requests
  id              String                @id @default(uuid(7)) @db.Uuid
  slug            String                @unique        // 2026-12-02-m1-icsr-reporter-field
  requestingModule ModuleCode           @map("requesting_module")
  impactedModules ModuleCode[]          @map("impacted_modules")
  filePath        String                @map("file_path")
  status          ContractRequestStatus @default(proposed)
  decision        String?
  releasedVersion String?               @map("released_version")   // semver de @biovigil/contracts
  createdAt       DateTime              @default(now()) @map("created_at") @db.Timestamptz(6)
  decidedAt       DateTime?             @map("decided_at") @db.Timestamptz(6)
  @@map("contract_requests")
}

model EventOutbox {                             // AJOUT — patron « outbox transactionnelle »
  id            String    @id @default(uuid(7)) @db.Uuid
  name          String                              // module.entité.verbe_passé
  schemaVersion Int       @map("schema_version")
  payload       Json                                // aucune PII
  actorId       String?   @map("actor_id") @db.Uuid
  correlationId String    @map("correlation_id")
  occurredAt    DateTime  @default(now()) @map("occurred_at") @db.Timestamptz(6)
  publishedAt   DateTime? @map("published_at") @db.Timestamptz(6)
  attempts      Int       @default(0)
  @@index([publishedAt, occurredAt])
  @@map("event_outbox")
}

model ProcessedEvent {                          // AJOUT — idempotence des consommateurs
  consumer    String
  eventId     String   @map("event_id") @db.Uuid
  processedAt DateTime @default(now()) @map("processed_at") @db.Timestamptz(6)
  @@id([consumer, eventId])
  @@map("processed_events")
}

// ───────────────────────────── Soumissions (déclarée par M0, gouvernée par M6) ─────────────────────────────
model Submission {
  id                         String              @id @default(uuid(7)) @db.Uuid
  authority                  SubmissionAuthority
  channel                    SubmissionChannel
  payloadDocumentVersionIds  String[]            @map("payload_document_version_ids") @db.Uuid
  dossierId                  String?             @map("dossier_id")
  sequence                   String?
  status                     SubmissionStatus    @default(draft)      // DC-M6-01
  sourceModule               ModuleCode          @map("source_module")   // module amont (M1, M2, M4, M5, M7)
  sourceRef                  Json                @map("source_ref")      // EntityRef amont ; clé d'idempotence (sourceModule, sourceRef, payload)
  deadlineId                 String?             @map("deadline_id") @db.Uuid  // échéance amont protégée
  sentAt                     DateTime?           @map("sent_at") @db.Timestamptz(6)
  ackReceivedAt              DateTime?           @map("ack_received_at") @db.Timestamptz(6)
  hcOfficialReceiptAt        DateTime?           @map("hc_official_receipt_at") @db.Timestamptz(6) // DC-M6-01 : ACK Receipt (CESG) ou ACK E2B (CVP)
  deemedReceiptDate          DateTime?           @map("deemed_receipt_date") @db.Date             // DC-M6-01 : jour ouvrable réputé (après 17 h HE → jour ouvrable suivant)
  ackPayload                 Json?               @map("ack_payload")
  createdAt                  DateTime            @default(now()) @map("created_at") @db.Timestamptz(6)
  @@map("submissions")
}
```

**Migrations SQL brutes accompagnant le schéma (lots M0-04 et M0-40)** : configuration FTS `biovigil_fr` (`french` + `unaccent`) et `biovigil_en`, colonnes générées `tsv_fr`/`tsv_en` + index GIN, index `pg_trgm` sur `search_entries.title` et `dins`, `REVOKE UPDATE, DELETE` + déclencheurs d'interdiction sur les tables en ajout seulement, contrainte `CHECK (din ~ '^[0-9]{8}$')`, séquences de numérotation métier par année (`biovigil_number(prefix, year)`), rôle PostgreSQL `biovigil_app` distinct du propriétaire du schéma.

### 5.3 Ajouts au modèle commun (à reporter dans `02_modele_donnees_commun.md` après approbation)

| # | Ajout / écart par rapport à 02 | Motif | Modules impactés |
|---|---|---|---|
| A1 | `PartnerAgreement` (table) au lieu de `agreements[]` | FK vers `Document` ; dates d'effet ; ententes SDEA et d'hébergement (REQ-M0-007, REQ-M0-059) | M4, M5, M7 |
| A2 | `ProductSubstance` (table) au lieu de `substance_ids[]` | Intégrité référentielle | tous |
| A3 | `Product.storage_condition` | Chaîne du froid (Bio-Sémaglutide) affichée dans les gabarits | M4, M5 |
| A4 | `PersonRegulatoryRole` (historique des désignations) au lieu de `roles_regulatory[]` ; valeurs `pv_head_alternate`, `privacy_officer` | Remplaçants qualifiés (GUI-0102) ; responsable Loi 25 (REQ-M0-053) ; préavis RSD de 5/10 jours sur les changements (M4/M5) | M4, M5, M7 |
| A5 | `Organization.country_code`, `province_code`, `roles[]` | Contrôle de la communication hors Québec (REQ-M0-058) | M6, M7 |
| A6 | `Role`, `UserRoleAssignment` (tables) au lieu de `User.roles[]` ; `User.status`, `access_expires_at`, champs de déclaration de signature | Historique des autorisations (REQ-M0-011) ; inspecteur à durée limitée | tous |
| A7 | `AuthEvent`, `InspectionSession` | REQ-M0-015, REQ-M0-023 | M7 |
| A8 | `FileObject`, `EncryptionKey` ; `Attachment.file_ref` → `file_id` | WORM, hachage, effacement cryptographique (REQ-M0-061) | tous |
| A9 | `Document` : `number`, `origin`, `classification_node_id`, `retention_*`, `legal_hold`, `lifecycle`, `owner_user_id`, `current/effective_version_id` ; `DocumentLink` remplace `entity_ref` | Plan de classement, conservation, plusieurs rattachements (produit + DIN + cas) | tous |
| A10 | `DocumentVersion` : `major/minor`, `frozen_content`, `merge_snapshot`, `yjs_state`, `revision`, `source_file_id`, `change_reason`, `effective_at` ; statut `obsolete` | Gel des champs fusionnés (ALCOA) ; historique des révisions (REQ-M0-033) ; retrait sans remplacement | tous |
| A11 | `DocumentRendition` au lieu de `rendered_files[]` ; `DocumentComment`, `DocumentTypePolicy`, `ClassificationNode`, `RetentionClass`, `LegalHold`, `DisposalRequest` | Gestion documentaire complète | tous |
| A12 | `Signature` : `target_kind`, `snapshot_id`, `signer_printed_name`, `meaning_statement_*`, `auth_time`, `signed_hash`, `audit_event_id`, `invalidated_*` ; `SignatureStep`, `SignatureChallenge`, `SignedSnapshot` | REQ-M0-027 à REQ-M0-032 ; signature d'entités (M1, M2) | M1, M2, M4, M6 |
| A13 | `AuditEvent` : `seq`, `actor_type`, `on_behalf_of_id`, `module`, `changed_paths`, `approved_by`, `correlation_id`, `session_id`, `schema_version` ; `AuditAnchor` | REQ-M0-019 à REQ-M0-022 | tous |
| A14 | `Deadline` : `rule_version`, `rule_snapshot`, `module`, `day0_at`, `day0_evidence`, `met_evidence`, `late_by_minutes`, `escalation_level`, `owner_*`, `parent_deadline_id` ; statut `superseded` ; `DeadlineReminder`, `HolidayCalendarDay` | REQ-M0-064 à REQ-M0-066 ; preuve des rappels | M1, M2, M4, M5, M6 |
| A15 | `Task` : `number`, `type`, `module`, `title_key/params`, `assignee_role`, `deadline_id`, `outcome`, `blocked_reason`, `created_by`, `completed_*`, statut `blocked`/`cancelled` | Files par rôle, lien avec les échéances | tous |
| A16 | `Notification`, `NotificationPreference`, `SearchEntry`, `SavedSearch`, `ImportBatch`, `ImportItem`, `Setting`, `FeatureFlag`, `ConfigChangeRequest`, `DataTransferAuthorization`, `ContractRequest`, `EventOutbox`, `ProcessedEvent` | Services M0 | tous |
| A17 | `Submission.status` reste une chaîne en attendant l'énumération M6 | Propriété fonctionnelle M6 | M6 |
| A19 | Décisions d'intégration du 2026-11-28 (`04_registres_transverses.md` §1) : énumérations `SubmissionAuthority`, `SubmissionChannel`, `SubmissionStatus`, `SearchRecordSource`, `SignatureMeaning` (+ `acknowledged`, `witnessed`), `RegulatoryRole` (+ `qhp`), `AuthorizationType` (CR-M5-01), `PartnerType` (+ `it_vendor`) ; `ProductPresentation.units_per_pack`, `substance_amount_per_unit_mg`, `base_unit` ; `Submission.source_*`, `deadline_id`, `hc_official_receipt_at`, `deemed_receipt_date` ; calendrier `ON` | Demandes de contrat acceptées | M1 à M7 |
| A18 | Structure du dépôt : nouveaux paquets `packages/security` (PII, chiffrement, masquage), `packages/tasks`, `packages/search`, `packages/notifications`, `packages/identity` (OIDC, garde, politiques), `packages/i18n`, `packages/testing` (simulacres en mémoire) | Frontières nettes pour les agents ; simulacres dès le jour 1 | tous (ajout à `01_architecture.md` §3) |

---

## 6. Règles d'échéance

### 6.1 Sémantique du moteur (s'applique à toutes les règles des modules)
- **Déclaration** : chaque module déclare ses règles dans `packages/contracts/src/deadlines/<module>.ts` (type `DeadlineRuleDef`, §7.1.6). M0 les enregistre au démarrage, et une règle inconnue est refusée. Toute modification d'une règle fait monter `version` ; une échéance garde la définition figée (`rule_snapshot`) en vigueur à son calcul.
- **Jour 0** : c'est une **date locale** (America/Toronto) fournie par le module, avec sa preuve (`day0Evidence`). Pour les règles en heures, le module fournit l'instant `day0At`.
- **Types de calcul** :
  - `calendar_days` : échéance = 23:59:59 (heure de l'Est) du jour `day0 + N`. Le jour 0 ne compte pas (LI 27(5)). Exemple : jour 0 = 1er mars, N = 15 → échéance le 16 mars à 23:59:59 HE.
  - `hours` : échéance = `day0At + N h`.
  - `months` : même quantième du mois `day0 + N` (dernier jour du mois s'il n'existe pas).
  - `business_days` : N jours ouvrables (calendriers `holidayCalendars`, fins de semaine exclues), fin de journée HE. **Défaut prudent** : tant que le flag `deadlines.business_days.<RULE_CODE>` n'est pas activé après approbation, le moteur compte N **jours civils** (échéance plus courte). Demandes DC-M2-02 et M4-00 (`04_registres_transverses.md` §1).
  - `offset_before` : « au moins N avant » une date cible. Le module fournit la date cible comme `day0` ; échéance = 23:59:59 HE du jour `day0 − N` (unité `calendar_days` ou `months` ; si le quantième n'existe pas, jour précédent). Ex. pénurie prévue (6 mois avant), cessation (12 mois avant), avis RSD art. 29 (30 j avant). Si l'échéance calculée est déjà passée à la planification, le moteur la crée `open` avec `dueAt = maintenant` et une escalade immédiate (la règle de repli du module, ex. 5 jours, s'applique en parallèle).
  - `anchor` : date ancrée, ex. « le 15 du mois suivant », « le 1er octobre de chaque année ».
  - `explicit` : date fixée par l'autorité (lettre, C.01.019) ; le module fournit `dueAt`.
- **Jours fériés** : calendriers `CA_FED`, `QC` et `ON` (jours ouvrables de Santé Canada à Ottawa, utilisés par M6 pour le jour réputé de réception ; liste à confirmer). `holidayPolicy = 'none'` par défaut (prudent). `extend_to_next_business_day` n'est permis que si la règle le déclare **et** que le flag `deadlines.holiday_extension.<RULE_CODE>` est activé après approbation (REQ-M0-065). Les fins de semaine suivent la même politique.
- **Rappels** : valeurs par défaut J-5, J-2 et J0 à 08:00 HE (`01_architecture.md` §5). Une règle courte (moins de 5 jours) remplace la série par des rappels en heures (ex. H-24, H-4). Un rappel peut aussi être exprimé en **fraction du délai** (`{ atFraction: 0.5 }`, `0.75` ; demande M4-00) et viser une **liste d'astreinte** (`Recipient = { oncall: 'm4.oncall.rsd' }`, liste tenue dans un paramètre M0). Un rappel déjà envoyé n'est jamais renvoyé (idempotence par `offset_label`).
- **Escalade** : par défaut, niveau 1 à J-2 (propriétaire + responsable du module, ex. `pv_head`), niveau 2 à `due_at` (`pv_head` + `qa`), niveau 3 à J+1 (direction, paramètre `escalation.level3.recipients`).
- **Preuve de respect** : `markMet` exige `metEvidence` (`submission_ack`, `document_signed`, `entity_state`, `manual_with_document`). Une preuve `manual_with_document` exige une pièce justificative et une signature `approved`.
- **Recommencement** : `restart(deadlineId, newDay0, reason)` met l'échéance à `superseded` et crée l'enfant (`parent_deadline_id`) (REQ-M0-064).
- **Horloge** : l'horloge est injectable (`Clock`). Le travailleur planifié tourne chaque minute ; les tests utilisent `FakeClock`. Couverture ≥ 80 % exigée (`CLAUDE.md` §3).

### 6.2 Règles propres à M0

| RULE_CODE | Objet | Jour 0 | Délai | Rappels | Escalade | Preuve de respect | Statut |
|---|---|---|---|---|---|---|---|
| ~~`CORE_BACKUP_RESTORE_TEST`~~ | **Transférée à M7** : `M7_RESTORE_TEST` (90 j, valeur la plus courte retenue). M0 fournit la tâche de test automatisée et le rapport `TPL-CORE-RESTORE-TEST` | — | — | — | — | — | intégration (04 §6) |
| ~~`CORE_ACCESS_REVIEW`~~ | **Transférée à M7** : `M7_ACCESS_REVIEW` (90 j, plus court que 180 j). M0 fournit le rapport d'accès (REQ-M0-012) | — | — | — | — | — | intégration (04 §6) |
| ~~`CORE_AUDIT_TRAIL_REVIEW`~~ | **Transférée à M7** : `M7_AUDIT_TRAIL_REVIEW` (30 j risque élevé, 90 j autres). M0 fournit les vues et les échantillons (REQ-M0-024) | — | — | — | — | — | intégration (04 §6) |
| ~~`CORE_SYSTEM_PERIODIC_EVALUATION`~~ | **Transférée à M7** : `M7_PERIODIC_REVIEW`. M0 fournit les rapports d'entrée (REQ-M0-006) | — | — | — | — | — | intégration (04 §6) |
| `CORE_ARCHIVE_READABILITY_CHECK` | Vérification de la lisibilité des archives | Dernière vérification ou changement majeur | 365 jours civils, ou 30 jours après un changement majeur | J-10, J0 | `qa` | Rapport signé | **à confirmer** (REQ-M0-046) |
| `CORE_DOC_PERIODIC_REVIEW` | Revue périodique d'un document (ex. SOP ; remplace `M7_SOP_REVIEW`, M7 paramètre la politique du type `sop`) | `effective_at` de la version en vigueur | `DocumentTypePolicy.periodic_review_months` (24 mois proposés pour les SOP) | J-30, J-10, J0 | propriétaire → `qa` | Nouvelle version signée ou attestation « revu sans changement » signée | **à confirmer** |
| `CORE_SIGNATURE_STEP` | Étape de signature en attente (délai interne) | Création de l'étape | 3 jours civils (paramètre) | J-1, J0 | signataire → propriétaire du document | Signature apposée | interne |
| `CORE_INSPECTOR_ACCESS_EXPIRY` | Fin d'accès d'un compte inspecteur | Date d'ouverture | `access_expires_at` (`explicit`) | J-2, J0 | `qa` | Désactivation automatique | interne |
| `CORE_DISPOSAL_REVIEW` | Examen des documents admissibles à la destruction | Date d'admissibilité | 90 jours civils | J-10, J0 | propriétaire → `qa` | `DisposalRequest` exécutée ou rejetée | interne |
| `CORE_IMPORT_REVIEW` | Revue des items d'import à confirmer | Fin de l'ingestion du lot | 30 jours civils (paramètre) | J-5, J0 | responsable du lot → `qa` | Lot `completed` | interne |

---

## 7. API

### 7.1 Contrats TypeScript des services transverses (`packages/contracts`, version 0.1.0)

> Ces interfaces sont **le contrat du jour 1**. Le lot M0-03 les publie (jalon C0) ; les lots M0-07 et M0-08 livrent les simulacres en mémoire (`@biovigil/testing`, jalon C1). Les autres modules codent contre elles immédiatement ; les implémentations réelles (lots de la vague 1) respectent les mêmes signatures et réussissent la même suite de tests de contrat (`packages/testing/contract-tests`).

#### 7.1.1 Types communs — `packages/contracts/src/common.ts`
```ts
export type UUID = string & { readonly __brand: 'UUID' };
export type ModuleCode = 'm0' | 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'm7';
export type Locale = 'fr' | 'en';
export type IsoDate = string;      // 'YYYY-MM-DD' (date locale America/Toronto)
export type IsoInstant = string;   // ISO 8601 UTC
export type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };

export interface EntityRef { module: ModuleCode; type: string; id: UUID }   // ex. {module:'m1', type:'icsr_case', id}

export interface Actor {
  kind: 'user' | 'service' | 'system';
  id: UUID;
  onBehalfOf?: UUID;          // compte de service agissant pour un utilisateur
  sessionId?: string;
  roles: string[];
  permissions: ReadonlySet<string>;
}

/** Client de transaction Prisma (type opaque côté contrats). */
export interface TxClient { readonly __tx: unique symbol }

export interface RequestContext {
  actor: Actor;
  locale: Locale;
  correlationId: string;
  tx?: TxClient;              // obligatoire pour les écritures auditées (voir AuditService)
}

export interface PageRequest { cursor?: string; limit?: number /* ≤ 200 */ }
export interface Page<T> { items: T[]; nextCursor?: string; total?: number }

export type BiovigilErrorCode =
  | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT' | 'VALIDATION' | 'REASON_REQUIRED'
  | 'INVALID_STATE' | 'REAUTH_REQUIRED' | 'REAUTH_FAILED' | 'HASH_MISMATCH'
  | 'LOCKED' | 'RETENTION_HOLD' | 'TRANSFER_NOT_AUTHORIZED' | 'RULE_UNKNOWN';
export class BiovigilError extends Error {
  constructor(public code: BiovigilErrorCode, public i18nKey: string, public details?: Record<string, JsonValue>) { super(code); }
}  // le message ne contient jamais de PII
```

#### 7.1.2 Manifeste de module — `packages/contracts/src/manifest.ts`
```ts
/** Chaque module exporte un manifeste ; M0 l'enregistre au démarrage (API, worker, web). */
export interface BiovigilModuleManifest {
  module: ModuleCode;
  contractsVersion: string;                       // semver de @biovigil/contracts attendu (plage ^)
  permissions: PermissionDef[];
  entityTypes: EntityTypeDef[];
  deadlineRules: DeadlineRuleDef[];
  events: EventDef[];                             // schémas Zod des événements publiés
  mergeFieldProviders?: MergeFieldProvider[];
  retentionClasses?: RetentionClassDef[];
  notificationTemplates?: NotificationTemplateDef[];
  taskTypes?: TaskTypeDef[];
  dashboardWidgets?: DashboardWidgetDef[];        // composants dans apps/web (clé de composant)
  navigation?: NavEntryDef[];
  policies?: PolicyDef[];                         // règles ABAC
  criticalFields?: CriticalFieldDef[];            // champs soumis à double vérification (REQ-M0-035)
}

export interface PermissionDef { code: string /* 'm1.case.submit' */; labelKey: string; defaultRoles: string[] }

export interface EntityTypeDef {
  module: ModuleCode; type: string;
  labelKey: string;
  regulated: boolean;                             // true ⇒ motif obligatoire sur update/soft_delete ; jamais de suppression physique
  piiPaths: string[];                             // JSONPath des champs PII (chiffrés, masqués, exclus de l'index)
  retentionClass: string;                         // code RetentionClass
  urlPath: (id: UUID) => string;                  // lien profond dans apps/web
  searchable: boolean;
}

export interface CriticalFieldDef { entityType: string; path: string; verification: 'second_person' | 'validated_rule'; ruleId?: string }
```

#### 7.1.3 Autorisation — `packages/contracts/src/authz.ts` (implémentation `packages/identity`)
```ts
export interface AuthzService {
  can(ctx: RequestContext, permission: string, resource?: { entity?: EntityRef; attributes?: Record<string, JsonValue> }): Promise<boolean>;
  assert(ctx: RequestContext, permission: string, resource?: { entity?: EntityRef; attributes?: Record<string, JsonValue> }): Promise<void>; // FORBIDDEN
  listAuthorizedUsers(asOf?: IsoInstant): Promise<AuthorizedUserRow[]>;     // REQ-M0-012
}
export interface PolicyDef {
  permission: string;
  /** Peut seulement restreindre : retourne false pour refuser. */
  evaluate(input: { actor: Actor; entity?: EntityRef; attributes?: Record<string, JsonValue> }): boolean | Promise<boolean>;
  descriptionKey: string;
}
export interface AuthorizedUserRow { userId: UUID; displayName: string; email: string; roles: { code: string; validFrom: IsoInstant; validTo?: IsoInstant; approvedBy?: UUID }[]; status: string; lastLoginAt?: IsoInstant }
// NestJS : @RequirePermission('m1.case.submit') + PermissionGuard ; next.js : <Can permission="…">
```

#### 7.1.4 Audit — `packages/contracts/src/audit.ts` (implémentation `packages/audit`)
```ts
export type AuditAction =
  | 'create' | 'update' | 'soft_delete' | 'restore' | 'status_change' | 'sign' | 'signature_invalidated'
  | 'export' | 'submit' | 'view_pii' | 'grant' | 'revoke' | 'config_change' | 'dispose'
  | 'import' | 'link' | 'unlink' | 'legal_hold' | 'login' | 'reauth' | 'verify_second_person';

export interface AuditRecordInput {
  action: AuditAction;
  entity: EntityRef;
  before?: JsonValue | null;       // état complet ou partiel ; PII chiffrées automatiquement selon EntityTypeDef.piiPaths
  after?: JsonValue | null;
  reason?: string;                 // OBLIGATOIRE si entity regulated && action ∈ {update, soft_delete, restore, dispose}
  approvedBy?: UUID;
  metadata?: Record<string, JsonValue>;  // sans PII (validé)
}
export interface AuditEventRef { id: UUID; seq: bigint; hash: string; at: IsoInstant }

export interface AuditService {
  /** Doit être appelé DANS la transaction de l'écriture métier (ctx.tx obligatoire) ; sinon erreur. */
  record(ctx: RequestContext & { tx: TxClient }, input: AuditRecordInput): Promise<AuditEventRef>;
  query(ctx: RequestContext, filter: AuditQuery, page: PageRequest): Promise<Page<AuditEventView>>;
  history(ctx: RequestContext, entity: EntityRef): Promise<AuditEventView[]>;   // reconstitution (REQ-M0-021)
  verifyChain(range?: { fromSeq?: bigint; toSeq?: bigint }): Promise<ChainVerificationResult>;
  exportForInspection(ctx: RequestContext, filter: AuditQuery, format: 'pdf' | 'csv' | 'jsonl'): Promise<{ exportId: UUID }>;
}
export interface AuditQuery { entity?: EntityRef; module?: ModuleCode; actorId?: UUID; actions?: AuditAction[]; from?: IsoInstant; to?: IsoInstant }
export interface AuditEventView {
  id: UUID; seq: string; at: IsoInstant; actor: { id: UUID; displayName: string; kind: Actor['kind'] };
  action: AuditAction; entity: EntityRef; changes: { path: string; before: JsonValue | '«masqué»'; after: JsonValue | '«masqué»' }[];
  reason?: string; approvedBy?: UUID; hash: string; prevHash: string;
}
export interface ChainVerificationResult { ok: boolean; checkedFrom: string; checkedTo: string; firstBrokenSeq?: string; anchorsMatched: number }
```
**Algorithme du chaînage** : `hash = SHA-256( prev_hash ‖ JCS({seq, at, actorType, actorId, onBehalfOfId, action, module, entityType, entityId, before, after, changedPaths, reason, approvedBy, correlationId}) )`, où JCS est la canonicalisation JSON RFC 8785 et les PII sont chiffrées **avant** le hachage. L'insertion se fait sous `pg_advisory_xact_lock(<clé audit>)` pour sérialiser `seq`/`prev_hash`. Le premier `prev_hash` vaut 64 zéros. Un ancrage `AuditAnchor` est écrit toutes les heures dans le bucket WORM (`audit-anchors/`), avec un jeton RFC 3161 en option (**à confirmer**).

#### 7.1.5 Signatures électroniques — `packages/contracts/src/esign.ts` (implémentation `packages/esign`)
```ts
export type SignatureMeaning = 'authored' | 'reviewed' | 'approved' | 'submitted';
export type SignatureTarget =
  | { kind: 'document_version'; documentVersionId: UUID }
  | { kind: 'entity_snapshot'; entity: EntityRef; snapshot: JsonValue };   // M0 canonicalise, chiffre les PII, hache

export interface SignatureChallenge { challengeId: UUID; targetHash: string; meaning: SignatureMeaning; statement: { fr: string; en: string }; expiresAt: IsoInstant; reauthUrl: string }

export interface EsignService {
  /** Étape 1 : prépare le défi (hachage figé de la cible) et l'URL de réauthentification OIDC (prompt=login + MFA). */
  createChallenge(ctx: RequestContext, input: { target: SignatureTarget; meaning: SignatureMeaning; stepId?: UUID }): Promise<SignatureChallenge>;
  /** Étape 2 : consomme le défi après retour de l'IdP ; vérifie nonce, auth_time ≤ 120 s, MFA, identité, hachage inchangé. */
  sign(ctx: RequestContext, input: { challengeId: UUID; idToken: string; reason?: string }): Promise<SignatureView>;
  verify(signatureId: UUID): Promise<{ valid: boolean; hashMatches: boolean; auditChainOk: boolean; signer: string; signedAt: IsoInstant }>;
  listForTarget(target: { documentVersionId?: UUID; snapshotId?: UUID }): Promise<SignatureView[]>;
  /** Invalide les signatures d'une version encore in_review (rejet ou modification) ; interdit après l'état signed. */
  invalidateForVersion(ctx: RequestContext & { tx: TxClient }, documentVersionId: UUID, reason: string): Promise<number>;
}
export interface SignatureView { id: UUID; signerUserId: UUID; signerPrintedName: string; signerTitle?: string; meaning: SignatureMeaning; statement: { fr: string; en: string }; signedAt: IsoInstant; signedHash: string; reason?: string; invalidatedAt?: IsoInstant }
```
> **Décision d'intégration (04 §1, DC-M0-ESIGN)** : `01_architecture.md` §5 est corrigé. BioVigil ne détient aucun mot de passe (SSO) : la preuve d'identité est un **jeton OIDC frais** obtenu par réauthentification (`prompt=login` + MFA). Q-03 (claim MFA d'Entra ID) reste ouverte.
>
> **Convention pour les modules** : un endpoint de module qui exige une signature reçoit `esign: EsignProof` et appelle `esign.sign` dans sa transaction. Le défi est créé par un endpoint du module (`POST …/sign-challenge`, qui calcule l'instantané canonique côté serveur et appelle `createChallenge`), jamais par le navigateur avec un instantané fourni par le client. Les champs `{password|mfa}`, `{mfa}`, `esignToken` et `signatureChallengeId` des specs de modules désignent tous `EsignProof`.
>
> ```ts
> export interface EsignProof { challengeId: UUID; idToken: string }   // packages/contracts/src/esign.ts
> ```

#### 7.1.6 Échéances — `packages/contracts/src/deadlines.ts` (implémentation `packages/deadlines`)
```ts
export type DeadlineComputation =
  | { kind: 'calendar_days'; days: number }
  | { kind: 'hours'; hours: number }
  | { kind: 'months'; months: number }
  | { kind: 'business_days'; days: number }                      // DC-M2-02, M4-00 : civils tant que le flag n'est pas activé
  | { kind: 'offset_before'; amount: number; unit: 'calendar_days' | 'months' }   // « au moins N avant » la date cible (day0)
  | { kind: 'anchor'; anchor: 'day_of_next_month' | 'fixed_annual'; day: number; month?: number }
  | { kind: 'explicit' };                                         // échéance fixée par l'autorité (dueAt) : « fixedDueAt » de DC-M2-02

export interface DeadlineRuleDef {
  code: string;                          // ex. 'M1_HC_SERIOUS_DOMESTIC_ADR_15D' (déclaré par M1)
  version: number;
  module: ModuleCode;
  titleKey: string;                      // i18n
  legalBasis: string;                    // ex. 'RAD C.01.017'
  day0DefinitionKey: string;             // texte i18n de la définition du jour 0
  computation: DeadlineComputation;
  holidayPolicy: 'none' | 'extend_to_next_business_day';   // défaut 'none' ; extension soumise au flag
  holidayCalendars?: ('CA_FED' | 'QC' | 'ON')[];
  reminders?: (({ offset: string /* 'P-5D' | 'PT-4H' | 'P0D' */ } | { atFraction: number /* 0.5, 0.75 */ }) & { to: Recipient[] })[];  // défaut J-5, J-2, J0
  escalation?: { at: string /* 'P-2D' | 'P0D' | 'P1D' */; to: Recipient[] }[];
  evidenceKinds: ('submission_ack' | 'document_signed' | 'entity_state' | 'manual_with_document')[];
  taskType?: string;                     // tâche créée automatiquement
}
export type Recipient = { role: string } | { owner: true } | { userId: UUID } | { oncall: string /* clé de paramètre, ex. 'm4.oncall.rsd' */ };

export interface ScheduleInput {
  rule: string; entity: EntityRef; day0: IsoDate; day0At?: IsoInstant; dueAt?: IsoInstant /* explicit */;
  day0Evidence?: { documentId?: UUID; note?: string }; owner?: { userId?: UUID; role?: string };
}
export interface DeadlineView { id: UUID; rule: string; ruleVersion: number; entity: EntityRef; day0: IsoDate; dueAt: IsoInstant; status: 'open' | 'met' | 'missed' | 'waived' | 'superseded'; metAt?: IsoInstant; lateByMinutes?: number; escalationLevel: number; parentDeadlineId?: UUID }

export interface DeadlineService {
  /** Fonction pure, sans effet de bord : utilisée aussi pour l'aperçu à l'écran. */
  compute(rule: DeadlineRuleDef, input: Pick<ScheduleInput, 'day0' | 'day0At' | 'dueAt'>, calendar?: HolidayProvider): { dueAt: IsoInstant; reminders: { label: string; at: IsoInstant }[] };
  schedule(ctx: RequestContext & { tx: TxClient }, input: ScheduleInput): Promise<DeadlineView>;   // idempotent : (rule, entity, day0)
  markMet(ctx: RequestContext & { tx: TxClient }, id: UUID, evidence: { kind: DeadlineRuleDef['evidenceKinds'][number]; ref: string; documentId?: UUID }): Promise<DeadlineView>;
  waive(ctx: RequestContext & { tx: TxClient }, id: UUID, justification: string, signatureId: UUID): Promise<DeadlineView>;
  restart(ctx: RequestContext & { tx: TxClient }, id: UUID, newDay0: IsoDate, reason: string): Promise<DeadlineView>;
  listForEntity(entity: EntityRef): Promise<DeadlineView[]>;
  query(ctx: RequestContext, filter: { status?: DeadlineView['status'][]; dueBefore?: IsoInstant; module?: ModuleCode; ownerUserId?: UUID }, page: PageRequest): Promise<Page<DeadlineView>>;
}
export interface HolidayProvider { isHoliday(date: IsoDate, calendars: ('CA_FED' | 'QC' | 'ON')[]): boolean; nextBusinessDay(date: IsoDate, calendars: ('CA_FED' | 'QC' | 'ON')[]): IsoDate }
export interface Clock { now(): Date }
```

#### 7.1.7 Documents — `packages/contracts/src/documents.ts` (implémentation `packages/documents`)
```ts
export type DocumentType = 'template' | 'sop' | 'policy' | 'form' | 'report' | 'correspondence' | 'evidence' | 'publication'
  | 'agreement' | 'submission_package' | 'validation_record' | 'certificate' | 'legacy' | 'other';
export type VersionStatus = 'draft' | 'in_review' | 'approved' | 'signed' | 'submitted' | 'superseded' | 'obsolete';
export type Confidentiality = 'internal' | 'confidential' | 'restricted_pii';

export interface CreateDocumentInput {
  type: DocumentType; title: string; module: ModuleCode; language: 'fr' | 'en' | 'bilingual';
  confidentiality?: Confidentiality; classificationCode: string; links?: { entity: EntityRef; role?: 'subject' | 'evidence' | 'reference' }[];
  source: { kind: 'template'; templateDocumentId: UUID; mergeContext?: EntityRef[] }
        | { kind: 'blank' }
        | { kind: 'upload'; fileId: UUID }                   // binaire (DOCX/PDF reçu) : contentFormat = binary
        | { kind: 'generated'; tiptapJson: JsonValue };      // ex. rapport généré par un module
  signaturePlanOverride?: { order: number; meaning: SignatureMeaning; assigneeUserId?: UUID; assigneeRole?: string }[];
}
export interface DocumentView { id: UUID; number: string; type: DocumentType; title: string; module: ModuleCode; language: string; confidentiality: Confidentiality; classificationCode: string; retentionClass: string; retentionUntil?: IsoInstant; legalHold: boolean; lifecycle: 'active' | 'pending_disposal' | 'disposed'; currentVersion: VersionView; effectiveVersion?: VersionView; links: { entity: EntityRef; role: string }[] }
export interface VersionView { id: UUID; version: string; status: VersionStatus; hashSha256?: string; lockedAt?: IsoInstant; renditions: { format: string; language: string; fileId: UUID; sha256: string; conformance?: string }[]; signatures: SignatureView[]; steps: { order: number; meaning: SignatureMeaning; assignee?: string; status: string }[] }

export interface DocumentService {
  create(ctx: RequestContext, input: CreateDocumentInput): Promise<DocumentView>;
  get(ctx: RequestContext, id: UUID): Promise<DocumentView>;
  listForEntity(ctx: RequestContext, entity: EntityRef, filter?: { types?: DocumentType[]; status?: VersionStatus[] }): Promise<DocumentView[]>;
  updateContent(ctx: RequestContext, versionId: UUID, input: { tiptapJson: JsonValue; revision: number }): Promise<{ revision: number }>; // CONFLICT si revision périmée
  newVersion(ctx: RequestContext, documentId: UUID, input: { kind: 'minor' | 'major'; changeReason: string }): Promise<VersionView>;
  submitForReview(ctx: RequestContext, versionId: UUID): Promise<VersionView>;  // gel + merge snapshot + hachage + étapes
  reject(ctx: RequestContext, versionId: UUID, reason: string): Promise<VersionView>;
  /** Appelé par EsignService après chaque signature ; passe à approved/signed lorsque le plan est complet. */
  onSignatureApplied(ctx: RequestContext & { tx: TxClient }, versionId: UUID, signatureId: UUID): Promise<VersionView>;
  markSubmitted(ctx: RequestContext, versionId: UUID, submissionId: UUID, signatureId: UUID): Promise<VersionView>;   // M6
  retire(ctx: RequestContext, versionId: UUID, reason: string, signatureId: UUID): Promise<VersionView>;
  link(ctx: RequestContext, documentId: UUID, entity: EntityRef, role?: string): Promise<void>;
  unlink(ctx: RequestContext, documentId: UUID, entity: EntityRef, reason: string): Promise<void>;
  setLegalHold(ctx: RequestContext, scope: { documentIds?: UUID[]; entity?: EntityRef }, reason: string): Promise<{ holdId: UUID }>;
  releaseLegalHold(ctx: RequestContext, holdId: UUID, reason: string): Promise<void>;
  compare(ctx: RequestContext, fromVersionId: UUID, toVersionId: UUID): Promise<VersionDiff>;
}
export interface VersionDiff { blocks: { op: 'equal' | 'insert' | 'delete' | 'modify'; path: string; before?: string; after?: string }[]; mergeFieldChanges: { key: string; before?: string; after?: string }[] }

export interface MergeFieldProvider {
  namespace: string;                                  // 'product', 'presentation', 'icsr', 'recall'…
  fields: { key: string /* 'product.brand_name' */; labelKey: string; type: 'text' | 'date' | 'number' | 'list'; pii: boolean }[];
  resolve(ctx: RequestContext, entity: EntityRef, keys: string[], locale: Locale): Promise<Record<string, { value: string | null; sourceRef: EntityRef; asOf: IsoInstant }>>;
}

export interface ExportService {
  renderDocx(ctx: RequestContext, versionId: UUID, opts?: { language?: Locale }): Promise<{ fileId: UUID; sha256: string }>;
  renderPdfA(ctx: RequestContext, versionId: UUID, opts?: { language?: Locale; includeSignaturePage?: boolean /* défaut true si signée */; includeAuditSummary?: boolean }): Promise<{ fileId: UUID; sha256: string; conformance: string }>;
  buildPackage(ctx: RequestContext, input: { name: string; items: { versionId: UUID; format: 'pdfa' | 'docx' | 'original' | 'xml'; pathInZip?: string }[]; destination?: { organizationId: UUID } }): Promise<{ fileId: UUID; sha256: string; manifest: PackageManifest }>;
}
export interface PackageManifest { packageId: UUID; createdAt: IsoInstant; createdBy: UUID; items: { path: string; documentNumber: string; version: string; sha256: string; status: VersionStatus }[] }

export interface ImportService {
  createBatch(ctx: RequestContext, input: { sourceDescription: string; procedureDocumentId?: UUID }): Promise<{ batchId: UUID; number: string }>;
  addFiles(ctx: RequestContext, batchId: UUID, fileIds: UUID[]): Promise<{ itemIds: UUID[] }>;
  confirmItem(ctx: RequestContext, itemId: UUID, input: { type: DocumentType; title: string; language: 'fr' | 'en' | 'bilingual'; classificationCode: string; links: { entity: EntityRef; role?: string }[]; originalStatus: 'signed' | 'superseded' | 'draft'; confidentiality: Confidentiality }): Promise<{ documentId: UUID }>;
  excludeItem(ctx: RequestContext, itemId: UUID, reason: string): Promise<void>;
  closeBatch(ctx: RequestContext, batchId: UUID): Promise<{ transferRecordDocumentId: UUID }>;  // PV de transfert à signer
}
```

#### 7.1.8 Tâches — `packages/contracts/src/tasks.ts` (implémentation `packages/tasks`)
```ts
export interface TaskTypeDef { code: string /* 'm1.case.triage' */; module: ModuleCode; titleKey: string; defaultRole?: string; requiresOutcome: boolean }
export interface CreateTaskInput { type: string; entity: EntityRef; titleParams?: Record<string, string | number> /* sans PII */; assigneeUserId?: UUID; assigneeRole?: string; dueAt?: IsoInstant; deadlineId?: UUID; priority?: 'low' | 'normal' | 'high' | 'critical' }
export interface TaskView { id: UUID; number: string; type: string; module: ModuleCode; title: string; entity: EntityRef; assigneeUserId?: UUID; assigneeRole?: string; dueAt?: IsoInstant; status: 'open' | 'in_progress' | 'blocked' | 'done' | 'cancelled'; priority: string; deadline?: { id: UUID; dueAt: IsoInstant; status: string } }
export interface TaskService {
  create(ctx: RequestContext & { tx?: TxClient }, input: CreateTaskInput): Promise<TaskView>;
  assign(ctx: RequestContext, id: UUID, to: { userId?: UUID; role?: string }, reason?: string): Promise<TaskView>;
  claim(ctx: RequestContext, id: UUID): Promise<TaskView>;
  block(ctx: RequestContext, id: UUID, reason: string): Promise<TaskView>;
  complete(ctx: RequestContext & { tx?: TxClient }, id: UUID, outcome?: string): Promise<TaskView>;
  cancel(ctx: RequestContext, id: UUID, reason: string): Promise<TaskView>;
  myQueue(ctx: RequestContext, filter?: { includeRoleQueues?: boolean; status?: TaskView['status'][] }, page?: PageRequest): Promise<Page<TaskView>>;
  overdue(ctx: RequestContext, filter?: { module?: ModuleCode }): Promise<TaskView[]>;
  /** Double vérification (REQ-M0-035) : crée une tâche de vérification par une seconde personne. */
  requestSecondPersonCheck(ctx: RequestContext, input: { entity: EntityRef; fieldPath: string; valueHash: string }): Promise<TaskView>;
}
```

#### 7.1.9 Recherche — `packages/contracts/src/search.ts` (implémentation `packages/search`)
```ts
export interface SearchIndexInput {
  source: EntityRef; title: string; body: string;            // body : texte sans PII (les piiPaths sont retirés par M0)
  language: 'fr' | 'en' | 'bilingual' | 'other';
  productIds?: UUID[]; dins?: string[]; docType?: string; status?: string;
  confidentiality: Confidentiality; requiredPermission: string; occurredAt?: IsoInstant; urlPath: string;
}
export interface SearchQuery {
  q?: string;                                    // syntaxe websearch_to_tsquery ; guillemets, OR, -exclusion
  language?: 'fr' | 'en' | 'auto';
  modules?: ModuleCode[]; types?: string[]; productIds?: UUID[]; dins?: string[]; status?: string[];
  from?: IsoInstant; to?: IsoInstant; sort?: 'relevance' | 'date_desc' | 'date_asc';
}
export interface SearchHit { source: EntityRef; title: string; snippet: string /* ts_headline */; score: number; docType?: string; status?: string; occurredAt?: IsoInstant; urlPath: string }
export interface SearchService {
  index(ctx: RequestContext & { tx?: TxClient }, input: SearchIndexInput): Promise<void>;     // upsert idempotent
  remove(ctx: RequestContext & { tx?: TxClient }, source: EntityRef): Promise<void>;
  search(ctx: RequestContext, query: SearchQuery, page: PageRequest): Promise<Page<SearchHit> & { facets: Record<string, { value: string; count: number }[]> }>;
  saveSearch(ctx: RequestContext, name: string, query: SearchQuery, shared?: boolean): Promise<{ id: UUID }>;
  listSavedSearches(ctx: RequestContext): Promise<{ id: UUID; name: string; query: SearchQuery; shared: boolean }[]>;
}
```

#### 7.1.10 Notifications — `packages/contracts/src/notifications.ts` (implémentation `packages/notifications`)
```ts
import { z } from 'zod';
/** Les paramètres de gabarit n'acceptent que des types sûrs : aucune chaîne libre. */
export const SafeParam = z.union([
  z.object({ kind: z.literal('ref'), value: z.string().regex(/^BIO-[A-Z]+-\d{4}-\d{4,6}$/) }),
  z.object({ kind: z.literal('date'), value: z.string().datetime() }),
  z.object({ kind: z.literal('count'), value: z.number().int().nonnegative() }),
  z.object({ kind: z.literal('enum'), value: z.string().regex(/^[a-z0-9_.]+$/) }),   // clé i18n
]);
export interface NotificationTemplateDef { code: string; module: ModuleCode; channels: ('in_app' | 'email')[]; params: Record<string, 'ref' | 'date' | 'count' | 'enum'>; subjectKey: string; bodyKey: string }
export interface NotificationService {
  notify(ctx: RequestContext & { tx?: TxClient }, input: { template: string; to: Recipient[]; params: Record<string, z.infer<typeof SafeParam>>; entity?: EntityRef }): Promise<{ notificationIds: UUID[] }>;
  markRead(ctx: RequestContext, ids: UUID[]): Promise<void>;
  inbox(ctx: RequestContext, page: PageRequest): Promise<Page<{ id: UUID; template: string; rendered: string; entity?: EntityRef; createdAt: IsoInstant; readAt?: IsoInstant }>>;
}
```

#### 7.1.11 Événements — `packages/contracts/src/events/index.ts` (implémentation `packages/events`)
```ts
export interface EventEnvelope<TName extends string = string, TPayload = unknown> {
  id: UUID; name: TName; schemaVersion: number; occurredAt: IsoInstant;
  actor?: { kind: Actor['kind']; id: UUID }; correlationId: string; payload: TPayload;   // payload : aucune PII (validé par Zod)
}
export interface EventDef<TPayload = unknown> { name: string; schemaVersion: number; payload: z.ZodType<TPayload>; owner: ModuleCode }
export interface EventBus {
  /** Écrit dans l'outbox, dans la transaction métier ; la publication suit le commit (au moins une fois). */
  publish<T>(ctx: RequestContext & { tx: TxClient }, def: EventDef<T>, payload: T): Promise<{ eventId: UUID }>;
  /** Consommateur nommé ; idempotence garantie par ProcessedEvent(consumer, eventId). */
  subscribe<T>(consumer: string, def: EventDef<T>, handler: (evt: EventEnvelope<string, T>, ctx: RequestContext & { tx: TxClient }) => Promise<void>, opts?: { retries?: number; backoffMs?: number }): void;
}
```

#### 7.1.12 Référentiels, paramètres, stockage, sécurité
```ts
export interface ReferentialService {      // packages/contracts/src/referentials.ts
  getProduct(id: UUID): Promise<ProductView>; findPresentationByDin(din: string): Promise<PresentationView | null>;
  listProducts(filter?: { status?: string[]; rsdSchedule?: string[] }): Promise<ProductView[]>;
  getOrganization(id: UUID): Promise<OrganizationView>; listPersonsByRole(role: 'rp' | 'qp' | 'aqp' | 'pv_head' | 'pv_head_alternate' | 'qa_head' | 'privacy_officer', asOf?: IsoDate): Promise<PersonView[]>;
  upsert<T extends 'product' | 'presentation' | 'substance' | 'organization' | 'partner' | 'person' | 'authorization'>(ctx: RequestContext, kind: T, data: unknown /* schéma Zod par kind */, reason?: string): Promise<{ id: UUID }>;
}
export interface SettingsService {          // packages/contracts/src/settings.ts
  get<K extends keyof SettingsRegistry>(key: K): Promise<SettingsRegistry[K]>;
  flag(key: string): Promise<boolean>;     // retourne prudentDefault si la clé est absente
  proposeChange(ctx: RequestContext, target: { kind: 'setting' | 'flag' | 'role' | 'retention_class' | 'holiday' | 'template_policy'; key: string }, proposed: JsonValue, reason: string): Promise<{ changeRequestId: UUID }>;
}
export interface SettingsRegistry { 'session.idle_timeout_minutes': number; 'esign.challenge_ttl_seconds': number; 'esign.max_auth_age_seconds': number; 'privacy.officer': { personId: UUID; publicContact: string }; 'escalation.level3.recipients': UUID[]; 'deadlines.default_reminders': string[] }
export interface ObjectStore {              // packages/contracts/src/storage.ts
  put(ctx: RequestContext, input: { bytes: Uint8Array | ReadableStream; mime: string; filename: string; worm?: { retainUntil: IsoInstant }; encryptionScope?: EntityRef }): Promise<{ fileId: UUID; sha256: string }>;
  get(ctx: RequestContext, fileId: UUID): Promise<{ stream: ReadableStream; mime: string; sha256: string }>;
  signedDownloadUrl(ctx: RequestContext, fileId: UUID, ttlSeconds?: number /* ≤ 300 */): Promise<string>;  // l'accès est audité (export)
}
export interface PiiCrypto {                // packages/contracts/src/security.ts
  encrypt(scope: EntityRef, plaintext: string): Promise<Uint8Array>;
  decrypt(ctx: RequestContext, scope: EntityRef, ciphertext: Uint8Array, purpose: 'display_unmasked' | 'export' | 'e2b_generation'): Promise<string>;   // audit view_pii
  mask(value: string, kind: 'name' | 'initials' | 'dob' | 'contact'): string;
  blindIndex(value: string, field: string): string;    // HMAC-SHA-256 normalisé
  shred(ctx: RequestContext, scope: EntityRef, disposalId: UUID): Promise<void>;
}
export interface SearchRecordService {      // packages/contracts/src/search-records.ts — DC-M3-03 (04 §1)
  create(ctx: RequestContext & { tx: TxClient }, input: { source: SearchRecordSource; sourceModule: ModuleCode; query: string; runAt: IsoInstant; resultsCount: number; reviewerId?: UUID; evidenceDocumentId?: UUID; detailRef?: EntityRef }): Promise<{ id: UUID }>;   // ajout seulement ; audité
  list(ctx: RequestContext, filter: { source?: SearchRecordSource[]; sourceModule?: ModuleCode; from?: IsoInstant; to?: IsoInstant }, page: PageRequest): Promise<Page<{ id: UUID; source: SearchRecordSource; query: string; runAt: IsoInstant; resultsCount: number; evidenceDocumentId?: UUID }>>;
}
export interface TransferGuard {            // Loi 25, art. 17
  assertAllowed(ctx: RequestContext, input: { organizationId: UUID; containsPii: boolean; purpose: string }): Promise<{ authorizationId?: UUID }>;  // TRANSFER_NOT_AUTHORIZED
}
```

#### 7.1.13 Simulacres (`packages/testing`)
`createInMemoryCore({ clock?: FakeClock, actor?: Partial<Actor> })` retourne `{ audit, esign, documents, exports, imports, deadlines, tasks, search, notifications, events, authz, referentials, settings, storage, pii, transferGuard }`. Ce sont des implémentations en mémoire **qui respectent les mêmes invariants** : motif obligatoire, chaîne d'audit vérifiable, transitions d'état, calcul exact des échéances (même code pur que `packages/deadlines/compute`), refus des paramètres PII dans les notifications. S'y ajoutent les gestionnaires MSW de l'API REST M0 pour `apps/web`, un module Nest `CoreTestingModule.forRoot()` et des données synthétiques (`seed:synthetic`) : 10 produits Biomed, DIN fictifs `99xxxxxx`, aucune personne réelle.

### 7.2 Endpoints REST (`/api/v1/m0/...`, schémas Zod dans `packages/contracts/src/api/m0/*`, OpenAPI généré)

Les permissions sont celles du §4. Toute écriture exige `X-Correlation-Id` (généré s'il est absent) et, pour une entité réglementée, un champ `reason` quand c'est requis.

| Méthode | Chemin | Permission | Entrée | Sortie | Événements |
|---|---|---|---|---|---|
| GET | `/auth/login` · `/auth/callback` · `POST /auth/logout` | public / session | OIDC code + PKCE | cookie de session (HttpOnly, SameSite=Strict) | `core.user.logged_in` |
| GET | `/me` | session | — | utilisateur, rôles, permissions, langue, flags côté client | — |
| PATCH | `/me` | session | `{locale}` | utilisateur | — |
| POST | `/me/esign-declaration` | session | `{declarationVersion}` (après réauthentification) | `{acceptedAt}` | `core.user.esign_declaration_accepted` |
| GET/POST | `/users` · `/users/{id}` | `core.user.manage` | invitation `{email, displayName, isServiceAccount?, accessExpiresAt?}` | utilisateur | `core.user.provisioned` |
| POST | `/users/{id}/suspend` · `/deactivate` | `core.user.manage` | `{reason}` | utilisateur | `core.user.deactivated` |
| POST | `/role-assignments` | `core.role.assign` | `{userId, roleCode, scope?, validTo?, trainingEvidenceDocumentId?, reason}` | assignation (en attente si le rôle est privilégié) | `core.user.role_requested` |
| POST | `/role-assignments/{id}/approve` · `/revoke` | `core.role.approve` / `core.role.assign` | `{reason}` | assignation | `core.user.role_granted` / `core.user.role_revoked` |
| GET | `/access-report` | `core.access.report` | `?asOf=&format=pdf\|csv` | rapport (fichier) | `core.export.generated` |
| GET | `/audit-events` | `core.audit.read` | filtres `AuditQuery` + pagination | `Page<AuditEventView>` | — |
| GET | `/audit-events/entity/{module}/{type}/{id}` | `core.audit.read` + politique | — | historique | — |
| POST | `/audit-events/exports` | `core.audit.export` | `{filter, format}` | `{exportId}` (asynchrone) | `core.export.generated` |
| POST | `/audit-chain/verify` | `core.audit.verify_chain` | `{fromSeq?, toSeq?}` | `ChainVerificationResult` | `core.audit.chain_verified` / `core.audit.chain_verification_failed` |
| GET | `/auth-events` | `core.audit.read` | filtres | journal des connexions | — |
| POST | `/pii/unmask` | `core.pii.unmask` | `{entity, paths[], reasonCode, reasonText?}` | `{values, expiresAt}` | — (audit `view_pii`) |
| POST | `/files` | session + permission du contexte | multipart (≤ 200 Mo, **à confirmer**) | `{fileId, sha256}` | — |
| GET | `/files/{id}/download-url` | permission du document parent | — | URL signée ≤ 300 s | — (audit `export`) |
| POST | `/documents` | `core.document.create` | `CreateDocumentInput` | `DocumentView` | `core.document.created` |
| GET | `/documents/{id}` · `/documents?entity=&type=&status=` | `core.document.read` | — | `DocumentView` / page | — |
| PUT | `/document-versions/{id}/content` | `core.document.edit` | `{tiptapJson, revision}` | `{revision}` | — (audit par point de sauvegarde) |
| POST | `/documents/{id}/versions` | `core.document.edit` | `{kind, changeReason}` | `VersionView` | `core.document_version.created` |
| POST | `/document-versions/{id}/submit-for-review` | rédacteur | — | `VersionView` | `core.document_version.status_changed` |
| POST | `/document-versions/{id}/reject` | réviseur assigné | `{reason}` | `VersionView` | `core.document_version.status_changed` |
| POST | `/document-versions/{id}/retire` | `core.document.retire` | `{reason, signatureId}` | `VersionView` | `core.document_version.status_changed` |
| POST | `/document-versions/{id}/mark-submitted` | compte de service M6 | `{submissionId, signatureId}` | `VersionView` | `core.document_version.status_changed` |
| GET | `/document-versions/compare?from=&to=` | `core.document.read` | — | `VersionDiff` | — |
| POST/DELETE | `/documents/{id}/links` | `core.document.edit` | `{entity, role}` / `{entity, reason}` | — | `core.document.linked` |
| GET/POST/PATCH | `/document-versions/{id}/comments` | `core.document.read` / `edit` | `{threadId?, anchorId?, body}` | commentaire | — |
| POST | `/document-versions/{id}/exports` | `core.document.export` | `{format: docx\|pdfa, language?}` | `{fileId, sha256}` | `core.export.generated` |
| POST | `/packages` | `core.document.export` | `{name, items[], destination?}` | `{fileId, manifest}` | `core.export.generated` (+ contrôle `TransferGuard`) |
| GET/POST | `/templates` · `/merge-fields?namespace=` | `core.template.manage` / lecture | — | gabarits, champs disponibles | — |
| POST | `/esign/challenges` | permission de signature selon la signification | `{target, meaning, stepId?}` | `SignatureChallenge` | — |
| POST | `/esign/signatures` | idem | `{challengeId, idToken, reason?}` | `SignatureView` | `core.signature.applied` |
| GET | `/esign/signatures/{id}/verify` | `core.document.read` | — | résultat de vérification | — |
| POST | `/legal-holds` · `/legal-holds/{id}/release` | `core.legal_hold.manage` | `{scope, reason}` | gel | `core.document.legal_hold_changed` |
| GET/POST | `/disposals` · `/disposals/{id}/approve` · `/execute` | `core.disposal.*` | `{documentIds, justification}` / `{signatureId}` | demande | `core.retention.disposal_executed` |
| POST | `/imports` · `/imports/{id}/files` · `/imports/{id}/close` | `core.import.run` | voir `ImportService` | lot, items | `core.import.batch_completed` |
| GET/POST | `/import-items/{id}` · `/confirm` · `/exclude` | `core.import.review` | `confirmItem` | item / document | `core.import.item_confirmed` |
| GET | `/search` | `core.search.use` | `SearchQuery` (query string) | `Page<SearchHit>` + facettes | — |
| GET/POST/DELETE | `/saved-searches` | `core.search.use` | `{name, query, shared}` | recherche sauvegardée | — |
| GET | `/deadlines` · `/deadlines/{id}` | `core.deadline.read` | filtres | `DeadlineView` | — |
| POST | `/deadlines/{id}/waive` | `core.deadline.waive` | `{justification, signatureId}` | `DeadlineView` | `core.deadline.waived` |
| GET | `/deadline-rules` · `POST /deadline-rules/preview` | lecture | `{rule, day0, day0At?}` | définition, calcul d'aperçu | — |
| GET/POST | `/holidays` | `core.holiday.manage` | `{calendar, date, nameFr, nameEn, sourceUrl}` (par `ConfigChangeRequest`) | liste | — |
| GET | `/tasks/my` · `/tasks/overdue` · `/tasks/{id}` | session | filtres | `Page<TaskView>` | — |
| POST | `/tasks/{id}/claim` · `/assign` · `/block` · `/complete` · `/cancel` | assigné / `core.task.assign` | `{outcome?, reason?, to?}` | `TaskView` | `core.task.assigned` / `core.task.completed` |
| GET/POST | `/notifications` · `/notifications/read` | session | `{ids}` | boîte de réception | — |
| GET/PUT | `/notification-preferences` | session | préférences | — | — |
| GET | `/dashboard` | session | — | widgets autorisés + compteurs | — |
| GET/POST/PATCH | `/referentials/{kind}` · `/referentials/{kind}/{id}` | `core.referential.read` / `write` | schéma Zod par `kind` + `reason` | entité | `core.referential.updated`, `core.presentation.din_status_changed`, `core.person.regulatory_role_changed` |
| GET/POST | `/config-changes` · `/config-changes/{id}/approve` · `/reject` | `core.settings.*` / `core.flags.*` | `{target, proposed, reason}` | demande | `core.config.changed` |
| GET | `/settings` · `/feature-flags` | admin + lecture des flags côté client | — | valeurs | — |
| GET | `/system/info` | `core.system.info` | — | inventaire (versions applicatives et composants, migrations, hachage de configuration, dernier test de restauration) | — |
| GET/POST | `/inspection-sessions` · `/{id}/items` · `/{id}/close` | `core.inspection.manage` | `{authority, inspectorUserIds, startsAt, endsAt}` | session | `core.inspection.opened` |
| GET/POST | `/transfer-authorizations` | `core.transfer_authorization.manage` | `{organizationId, destinationCountry, efvpDocumentId, agreementDocumentId, validTo}` | autorisation | — |
| GET | `/search-records` | `core.search.use` | filtres (`source`, `sourceModule`, période) | `Page<SearchRecord>` (création : service `SearchRecordService`, pas d'endpoint public d'écriture) | — |
| GET | `/privacy-notice` | public (authentifié) | — | titre et coordonnées du responsable (REQ-M0-053) | — |
| GET | `/health/live` · `/health/ready` | interne | — | état | — |

---

## 8. Événements

### 8.1 Publiés par M0 (`packages/contracts/src/events/core.ts`, `schemaVersion` 1, aucune PII dans les charges utiles)

| Nom | Charge utile | Consommateurs typiques |
|---|---|---|
| `core.user.provisioned` | `{userId, isServiceAccount}` | M7 (registre des accès) |
| `core.user.logged_in` | `{userId, sessionId, mfa: boolean}` | observabilité |
| `core.user.role_requested` / `core.user.role_granted` / `core.user.role_revoked` | `{assignmentId, userId, roleCode, scope?, approvedBy?}` | M7 ; M4 (le départ d'un RQ peut déclencher un avis RSD) |
| `core.user.deactivated` | `{userId, reason}` | tous (réaffectation) |
| `core.user.esign_declaration_accepted` | `{userId, declarationVersion}` | M7 |
| `core.document.created` | `{documentId, number, type, module, links: EntityRef[]}` | M-propriétaire |
| `core.document_version.created` | `{documentId, versionId, version}` | — |
| `core.document_version.status_changed` | `{documentId, versionId, documentType, module, from, to, hashSha256?}` | M1, M2, M4, M6 (un document signé est prêt pour la soumission) ; M7 (`documentType = sop`, `to = signed` : attributions de formation) |
| `core.document.linked` | `{documentId, entity, role}` | modules propriétaires de l'entité |
| `core.document.legal_hold_changed` | `{holdId, documentIds, placed: boolean}` | M7 |
| `core.signature.applied` | `{signatureId, target: {kind, id}, meaning, signerUserId, signedAt, signedHash}` | M1, M2, M4, M6 |
| `core.signature.invalidated` | `{documentVersionId, count, reason}` | — |
| `core.export.generated` | `{exportId, kind: 'docx'\|'pdfa'\|'zip'\|'audit'\|'access_report', fileSha256, destinationOrganizationId?}` | M7 (registre des communications) |
| `core.deadline.scheduled` | `{deadlineId, rule, entity, dueAt}` | module propriétaire |
| `core.deadline.reminder_sent` | `{deadlineId, offsetLabel}` | — |
| `core.deadline.escalated` | `{deadlineId, level}` | M7 |
| `core.deadline.met` / `core.deadline.missed` / `core.deadline.waived` / `core.deadline.superseded` | `{deadlineId, rule, entity, dueAt, metAt?, lateByMinutes?}` | M7 (indicateurs de conformité), module propriétaire |
| `core.task.assigned` / `core.task.completed` | `{taskId, type, entity, assigneeUserId?, assigneeRole?}` | — |
| `core.import.item_confirmed` | `{itemId, documentId, links}` | M5 (exploitation de l'historique), M3 |
| `core.import.batch_completed` | `{batchId, counts, transferRecordDocumentId}` | M7 |
| `core.retention.disposal_executed` | `{disposalId, documentIds, certificateDocumentId}` | M7 |
| `core.referential.updated` | `{kind, id, changedPaths}` | M5, M4, M1 |
| `core.presentation.din_status_changed` | `{presentationId, din, from, to}` | M5, M4 (pénuries, droit de vendre) |
| `core.person.regulatory_role_changed` | `{personId, role, change: 'designated'\|'ended', effectiveDate}` | M4/M5 (avis RSD : 5 jours si départ du RQ ou d'un RQS, 10 jours pour le RP : règles déclarées par ces modules) |
| `core.config.changed` | `{changeRequestId, targetKind, targetKey}` | M7 (maîtrise des changements) |
| `core.audit.chain_verified` / `core.audit.chain_verification_failed` | `{fromSeq, toSeq, firstBrokenSeq?}` | M7 (incident critique, REQ-M0-051) |
| `core.security.privacy_incident_suspected` | `{signal: 'mass_unmask'\|'mass_export'\|'failed_logins'\|'off_hours_access', userId?, count, windowMinutes}` | M7 (registre Loi 25) |
| `core.system.incident_detected` | `{component, severity, correlationId}` | M7 |
| `core.inspection.opened` / `core.inspection.closed` | `{sessionId, authority}` | M7 |
| `core.contracts.released` | `{version, changelogUrl, breaking: boolean}` | tous les agents (CI) |

### 8.2 Consommés par M0

| Nom (propriétaire) | Usage dans M0 | Statut |
|---|---|---|
| `submission.transmission.sent` (M6) | Confirmer `submitted` si M6 n'a pas appelé `markSubmitted` (réconciliation) | aligné (04 §3) |
| `submission.receipt.confirmed` (M6) | Contrôle croisé : alerte si une échéance liée (`Submission.deadlineId`) reste `open` 1 h après l'accusé. **Le module propriétaire de l'échéance appelle `markMet`** (règle unique, 04 §1 INT-03) ; M0 ne marque jamais une échéance d'un autre module | aligné (04 §3) |
| `<module>.*.deleted` (tous) | Retirer l'entrée d'index (`search.remove`) | convention |
| `validation.release.approved` (M7) | Mettre à jour l'inventaire (`/system/info`) avec la version validée | aligné (04 §3) |

---

## 9. Écrans

Tous les écrans sont en FR par défaut (EN au choix), affichent l'heure de l'Est avec un fuseau explicite (« HE ») et respectent WCAG 2.1 AA. Les PII sont masquées par défaut, avec une bascule « Afficher » qui demande un motif.

| # | Écran (route `apps/web`) | Contenu | Actions |
|---|---|---|---|
| E1 | Connexion / déconnexion / expiration (`/login`, `/session-expired`) | Bouton SSO, avis d'usage, lien vers l'avis de confidentialité | Se connecter |
| E2 | **Accueil** (`/`) | Widgets : mes tâches (en retard, aujourd'hui, 7 jours) ; échéances (J-5, en retard) ; documents à réviser ou signer ; notifications ; documents récents ; widgets des modules (déclarés dans les manifestes) | Ouvrir, prendre une tâche, signer |
| E3 | File de travail (`/tasks`) | Onglets : « Mes tâches », files par rôle, « En retard » ; filtres module, priorité, échéance | Prendre, réaffecter, bloquer, terminer |
| E4 | Échéances (`/deadlines`) | Calendrier et liste ; état ; jour 0 et sa preuve ; historique des rappels et escalades ; règle (version, base légale) | Voir l'entité, dispenser (motif + signature) |
| E5 | Bibliothèque documentaire (`/documents`) | Arborescence du plan de classement, facettes (type, statut, produit, DIN, langue, module), liste | Créer, importer, exporter, mettre un gel juridique |
| E6 | Fiche document (`/documents/[id]`) | Métadonnées, versions (statuts), signatures, liens, conservation, audit du document | Nouvelle version, comparer, exporter, retirer |
| E7 | **Éditeur** (`/documents/[id]/edit`) | TipTap : barre d'outils, champs fusionnés (insertion et aperçu des valeurs), mode suivi des modifications, commentaires en marge, présence des co-éditeurs, indicateur de sauvegarde | Accepter ou refuser les suggestions, commenter, soumettre en revue |
| E8 | Comparaison de versions (`/documents/[id]/compare`) | Vue côte à côte et vue unifiée, changements de champs fusionnés | Exporter la comparaison en PDF |
| E9 | Signature (modale) | Signification FR/EN, hachage abrégé, document affiché, déclaration ; redirection vers la réauthentification | Signer, refuser (motif) |
| E10 | Gabarits (`/admin/templates`) | Liste, éditeur de gabarit, champs disponibles par espace de noms, plan de signatures par type | Créer, versionner (le cycle de vie d'un gabarit est celui d'un document) |
| E11 | Import antérieur (`/imports`, `/imports/[id]`) | Lots, progression, items (statut, OCR, langue, PII suspectée, doublon), suggestions de rattachement | Confirmer, corriger, exclure, clore le lot (PV de transfert) |
| E12 | **Recherche** (`/search`) | Barre globale (⌘K), résultats avec extraits surlignés, facettes, tri ; recherches sauvegardées | Sauvegarder, partager, ouvrir |
| E13 | Référentiels (`/referentials/...`) | Produits (teneurs, DIN, statuts), substances (classement RSD, symbole), organisations et partenaires (ententes), personnes (désignations RP/RQ/RQS, historique), autorisations (échéances) | Créer, modifier (motif), voir l'historique |
| E14 | **Piste d'audit / espace inspecteur** (`/audit`, `/inspection/[id]`) | Recherche multicritère, chronologie par entité (avant/après), vérification de la chaîne (état et dernier ancrage), journal des connexions ; pour une session d'inspection, la liste des éléments remis | Exporter en PDF/CSV, vérifier la chaîne, ajouter un élément remis |
| E15 | Utilisateurs et rôles (`/admin/users`) | Utilisateurs, statuts, rôles et validité, demandes en attente d'approbation, liste des utilisateurs autorisés | Inviter, demander, approuver, révoquer un rôle, désactiver |
| E16 | Paramètres et flags (`/admin/config`) | Valeurs, valeur prudente par défaut, demandes de changement | Proposer, approuver |
| E17 | Conservation et destruction (`/admin/retention`) | Classes de conservation, documents admissibles, gels juridiques, demandes de destruction, certificats | Proposer, approuver, exécuter |
| E18 | Système (`/admin/system`) | Inventaire des composants, version validée, état des sauvegardes, dernier test de restauration, file d'événements, tâches planifiées | Lancer une vérification de chaîne, exporter l'inventaire |
| E19 | Notifications (`/notifications`) et préférences | Boîte de réception, résumé quotidien | Marquer comme lu, régler |
| E20 | Confidentialité (`/privacy`) | Responsable de la protection des RP (titre, coordonnées), politique, autorisations de transfert (vue AQ) | — |

**Indicateurs de l'accueil, côté AQ** : échéances en retard par module, taux de respect sur 30 et 90 jours, signatures en attente depuis plus de 3 jours, état de la dernière vérification de chaîne, jours écoulés depuis le dernier test de restauration, items d'import en attente.

---

## 10. Documents, gabarits et exports

### 10.1 Gabarits fournis par M0 (FR et EN, type `template`, signés avant usage)
| Code | Gabarit | Signatures requises |
|---|---|---|
| `TPL-CORE-SOP` | Procédure normalisée (SOP) : identifiant unique, objet, portée, responsabilités, procédure, références, **historique des révisions** (numéro, date, motif, auteur) (REQ-M0-033) | `authored`, `reviewed` (AQ), `approved` (responsable du domaine) |
| `TPL-CORE-MEMO` | Note interne / correspondance générique | `authored` (+ `approved` si elle est externe) |
| `TPL-CORE-LETTER` | Lettre à une autorité (en-tête Biomed, nom tel qu'il figure sur la licence) | `authored`, `approved` |
| `TPL-CORE-SIGPAGE` | Page de signatures (ajoutée au PDF/A) | — (générée) |
| `TPL-CORE-AUDIT-REPORT` | Rapport d'extraction de la piste d'audit (filtres, période, vérification de chaîne, hachage du fichier) | `authored` (système) + `reviewed` en inspection |
| `TPL-CORE-ACCESS-REPORT` | Liste des utilisateurs autorisés et de leurs rôles à une date (REQ-M0-012) | `reviewed`, `approved` |
| `TPL-CORE-TRANSFER-RECORD` | Procès-verbal de transfert (import, conversion) : source, procédure, opérateur, comptes, hachages, anomalies, exclusions (REQ-M0-039) | `authored`, `reviewed` (AQ) |
| `TPL-CORE-DISPOSAL-CERT` | Certificat de destruction : documents, classes, bases légales, approbations, méthode (suppression + effacement cryptographique) | `approved` ×2 |
| `TPL-CORE-RESTORE-TEST` | Rapport de test de restauration (RPO/RTO mesurés, vérification de la chaîne après restauration) | `authored`, `reviewed` (AQ) |
| `TPL-CORE-AUDIT-REVIEW` | Rapport de revue périodique de la piste d'audit (échantillon, constats) | `reviewed`, `approved` |

### 10.2 Champs fusionnés fournis par M0 (espaces de noms)
- `org.*` : `legal_name`, `name_on_rsd_licence`, `neq`, `del_number`, `address.full`.
- `product.*` : `brand_name`, `substances` (DCI FR/EN selon la langue du document), `dosage_form`, `route`, `rsd_schedule_label`, `rsd_symbol`, `sterile`, `storage_condition`.
- `presentation.*` : `strength`, `din`, `din_status_label`, `market_date`.
- `authorization.*` : `type_label`, `number`, `issued_at`, `expires_at`.
- `person.*` (par rôle réglementaire : `person.rp`, `person.qp`, `person.pv_head`, `person.privacy_officer`) : `full_name`, `title`.
- `doc.*` : `number`, `version`, `title`, `effective_at`, `signatures_table`.
- `sys.*` : `today` (date locale HE), `user.display_name`.
- Règles : un champ `pii: true` n'est permis que dans un document `restricted_pii`. Les valeurs sont **figées** à la soumission en revue (`merge_snapshot`, avec source et horodatage). Un champ non résolu bloque la soumission.

### 10.3 Éditeur (TipTap / ProseMirror)
- Extensions : StarterKit, tableaux, listes, en-têtes et pieds de page de section, sauts de page, nœud `mergeField {key, fallback}`, marques `insertion` et `deletion` (suivi des modifications avec auteur et horodatage), marque `commentAnchor`, collaboration Yjs (serveur Hocuspocus dans `apps/api`, authentification par jeton de session, persistance `yjs_state` et instantané JSON toutes les 30 s). Les fonctions officielles « Comments » et « Track changes » de TipTap peuvent relever d'une offre payante : **à confirmer** (licence) ; l'alternative est une extension maison (lot M0-31).
- Comparaison de versions : différence structurelle par blocs (identifiants de nœuds) + différence au mot (`diff-match-patch`) ; les changements de champs fusionnés sont listés à part.
- Collage depuis Word : nettoyage des styles. Les images sont téléversées (`/files`) et jamais intégrées en base64.

### 10.4 Exports
- **DOCX** : conversion ProseMirror JSON → `docx` (bibliothèque `docx`) avec les styles Biomed (`packages/documents/styles/biomed.docx.json`), les champs fusionnés résolus et un en-tête « numéro, version, statut ». Une version non signée porte un filigrane « BROUILLON — NON APPROUVÉ » / « DRAFT — NOT APPROVED ».
- **PDF/A** : DOCX → PDF/A par Gotenberg (route LibreOffice, paramètre `pdfa`), profil **PDF/A-2b** proposé (**à confirmer** selon les exigences de Santé Canada et de M6 ; PDF/A-1b possible). La page de signatures est ajoutée, puis la conformité est validée (veraPDF, **à confirmer**) et le rapport est enregistré dans `conformance_report`. Métadonnées XMP : numéro, version, hachage du contenu, langue.
- **Page de signatures (manifestation)** : pour chaque signature, nom imprimé, titre, signification (texte FR ou EN selon la langue du document), date et heure (HE + décalage UTC), identifiant de signature, et en bas de page le hachage SHA-256 de la version. Le PDF n'est pas une signature en soi ; le lien probant est l'enregistrement `Signature` + le hachage (REQ-M0-027). Un scellement PAdES par certificat d'organisation est une option (flag `esign.pades_seal`, désactivé ; **à confirmer**, Q-08).
- **Paquets ZIP** : `manifest.json` (`PackageManifest`) + `SHA256SUMS.txt` + fichiers ; nom normalisé `BIO-PKG-AAAA-NNNNNN_<titre>.zip`. Si un élément contient des PII et que la destination est hors Québec, `TransferGuard` intervient (REQ-M0-058).
- **Copies imprimées** : tout écran de dossier et toute piste d'audit s'impriment en PDF lisible avec les métadonnées (REQ-M0-047).

### 10.5 Import de la documentation antérieure
- **Formats** : PDF, DOCX, XLSX, PPTX, TXT/MD, EML, MSG, images (TIFF, PNG, JPG), ZIP (décompressé dans un répertoire isolé, contrôle des bombes ZIP et des chemins).
- **Chaîne** : antivirus (ClamAV, **à confirmer**) → SHA-256 → doublon → stockage de l'original → Apache Tika (texte et métadonnées) → OCR Tesseract `fra+eng` si aucune couche texte (OCRmyPDF produit un PDF consultable **dérivé**, l'original est conservé) → détection de la langue → heuristiques PII (dates de naissance, numéros d'assurance maladie, adresses, motifs « patient ») → suggestions (DIN `\b\d{8}\b` comparés au référentiel, noms de produits, DCI, partenaires, dates) → revue humaine.
- **Premier lot (Biomed)** : documents de recherche existants listés dans `annexes/CONTEXTE_BIOMED.md` (révision, feuille de route, échéancier, trousse produits, vérification des sources). Classement `AR-LEGACY` ; confidentialité `confidential` ; rattachement aux 10 produits. Exécution au lot M0-54.

---

## 11. Intégrations externes

| Intégration | Destination / source | Protocole et fréquence | Format | Gestion d'erreur | Mode dégradé manuel |
|---|---|---|---|---|---|
| Microsoft Entra ID (Biomed) | `https://login.microsoftonline.com/<tenant>/v2.0` | OIDC, code d'autorisation + PKCE, à chaque connexion et chaque signature (`prompt=login`) | JWT (`id_token`) | IdP indisponible : connexion impossible ; bandeau d'état | Procédure de continuité M7 (formulaires papier, saisie différée avec mention « saisie a posteriori ») |
| Exigence MFA | Accès conditionnel Entra ID (contexte d'authentification) | À chaque connexion et chaque signature | claims `amr` / `acrs` | Absence de MFA : refus + `auth_events.mfa_missing` | — |
| Courriel sortant | Microsoft Graph `sendMail` ou SMTP authentifié (**à confirmer**, Q-06) | File BullMQ, 3 essais avec délai croissant | Gabarits sans PII | Échec : `Notification.status = failed`, alerte à l'admin ; la notification interne reste | Notifications internes seulement |
| Gotenberg | Service interne (conteneur) | HTTP, à la demande | DOCX → PDF/A | Délai 60 s, 2 essais ; échec : la version reste `approved` + tâche à `admin_system` | Rendu relancé manuellement |
| Apache Tika / Tesseract / ClamAV | Services internes | HTTP / CLI, file d'import | — | Item `failed` avec erreur ; relance possible | Saisie manuelle des métadonnées |
| Stockage objet | Compatible S3, région canadienne, versionnement + verrou d'objet (mode conformité) (**à confirmer** : fournisseur et région, Q-01) | SDK S3 | — | Écriture WORM échouée : la transition vers `signed` est annulée | — |
| Coffre de clés | Azure Key Vault / HSM géré, Canada (**à confirmer**) | À la demande (cache des clés de données en mémoire ≤ 5 min) | — | Indisponible : lectures PII refusées (dégradation sûre) | — |
| Horodatage | NTP (hôtes) ; horloge de PostgreSQL | Continu | — | Dérive > 1 s : alerte | — |
| Calendriers des jours fériés | Saisie administrée, avec la page officielle en référence (Canada.ca / gouvernement du Québec, **à confirmer**) | Annuelle (novembre) | — | — | — |

Aucune intégration avec Santé Canada dans M0 (BDPP : M5 ; CESG : M6).

---

## 12. Piste d'audit et validation

### 12.1 Ce qui est audité (par M0 ou via `audit.record` par les modules)
- **Toutes** les écritures des entités `regulated` (création, modification avec motif, suppression logique, restauration, changement d'état), les liens et retraits de liens.
- Les signatures et leurs invalidations, les défis échoués, l'acceptation de la déclaration de signature.
- Les exports (DOCX, PDF/A, ZIP, audit, rapport d'accès), les téléchargements par URL signée, les éléments remis à l'inspecteur.
- Les démasquages de PII (`view_pii` : champs, motif, durée).
- Les attributions, approbations et révocations de rôles ; la gestion des utilisateurs ; les comptes de service.
- Les changements de paramètres, de flags, de classes de conservation, de jours fériés et de gabarits (`config_change` avec avant/après et approbateur).
- Les imports (items confirmés ou exclus et leur motif), les gels juridiques, les destructions.
- Les connexions, déconnexions, expirations et échecs (`auth_events`, consultables avec l'audit).
- Les vérifications de chaîne et leurs résultats.

### 12.2 Contrôles de validation propres à M0 (CSV)
| Contrôle | Méthode | Fréquence | REQ |
|---|---|---|---|
| Intégrité de la chaîne d'audit | Tâche `audit-chain-verify` : recalcul complet des hachages + comparaison aux ancrages WORM ; un échec déclenche un incident critique | Quotidienne (02:00 HE) + à la demande | REQ-M0-020, REQ-M0-022 |
| Immuabilité technique | Test automatisé : `UPDATE`/`DELETE` sur `audit_events`, `signatures` et `auth_events` doit échouer avec le rôle applicatif | À chaque pipeline CI et en qualification opérationnelle (OQ) | REQ-M0-021, REQ-M0-022 |
| Lien signature-version | Test : toute modification après la signature doit être détectée (`HASH_MISMATCH`) ; aucune transition sans réauthentification | CI + OQ | REQ-M0-027, REQ-M0-030 |
| Fuite de PII | Tests : journaux, messages d'erreur, notifications, index de recherche et événements analysés avec des jeux synthétiques « canari » | CI | REQ-M0-060 |
| Calcul des échéances | Tests par propriétés (fast-check) + table de cas (changement d'heure, fin de mois, années bissextiles, jour 0 un vendredi, règles en heures) ; couverture ≥ 80 % | CI | REQ-M0-064 à REQ-M0-066 |
| Inventaire et configuration | `/system/info` exporté et signé à chaque mise en production ; hachage de la configuration comparé à la référence validée | Chaque déploiement | REQ-M0-003, REQ-M0-005 |
| Sauvegarde et restauration | Restauration complète dans un environnement isolé + vérification de la chaîne + comparaison des comptes | Trimestrielle | REQ-M0-044, REQ-M0-045 |
| Lisibilité des archives | Ouverture d'un échantillon de PDF/A anciens + revalidation veraPDF | Annuelle | REQ-M0-046 |
| Revue des accès | Rapport d'accès signé ; écarts traités | Semestrielle (à confirmer) | REQ-M0-012 |
| Traçabilité | Tout test d'acceptation porte `@REQ-M0-NNN` ; le script `tools/trace` échoue si un REQ n'a aucun test | CI | REQ-M0-002 |
| Catégorisation GAMP | BioVigil = application sur mesure (catégorie 5) ; composants (PostgreSQL, Redis, Gotenberg, Tika) = logiciels d'infrastructure ou configurés : rigueur maximale sur le code M0. **À confirmer** par M7 ; GAMP 5 (2e éd.) traite les catégories comme un continuum | Plan de validation | REQ-M0-001 |

---

## 13. Tests d'acceptation

Fichiers : `apps/api/tests/acceptance/m0/*.feature` et `apps/web/tests/acceptance/m0/*.feature` (Playwright). Données synthétiques seulement.

```gherkin
# language: fr
Fonctionnalité: Identité et contrôle d'accès

  @REQ-M0-009 @REQ-M0-013
  Scénario: Connexion SSO avec MFA obligatoire
    Étant donné un utilisateur actif "spec.pv@synthetique.test" dans Entra ID
    Quand il se connecte sans facteur MFA
    Alors l'accès est refusé
    Et un événement "mfa_missing" est enregistré dans le journal des connexions

  @REQ-M0-014
  Scénario: Fermeture de session après inactivité
    Étant donné une session active et un délai d'inactivité de 15 minutes
    Quand 15 minutes s'écoulent sans activité
    Alors la session est fermée
    Et la reprise exige une nouvelle authentification complète

  @REQ-M0-011 @REQ-M0-016
  Scénario: Attribution d'un rôle privilégié à deux personnes
    Étant donné que l'admin système demande le rôle "qa" pour un utilisateur
    Quand l'admin système tente d'approuver sa propre demande
    Alors l'action est refusée
    Quand un utilisateur "qa" approuve la demande avec un motif
    Alors le rôle est actif
    Et la piste d'audit contient la demande et l'approbation, avec leurs auteurs et horodatages

  @REQ-M0-016
  Scénario: L'administrateur système ne signe pas
    Étant donné un document "in_review" dont une étape de signature est assignée au rôle "admin_system"
    Quand l'admin système demande un défi de signature
    Alors la réponse est "FORBIDDEN"

  @REQ-M0-012
  Scénario: Liste des personnes autorisées à une date
    Quand l'AQ génère le rapport d'accès au "2027-01-31"
    Alors le PDF/A liste chaque utilisateur, ses rôles, leurs dates de validité et l'approbateur
    Et l'export est audité

Fonctionnalité: Piste d'audit

  @REQ-M0-018 @REQ-M0-019 @REQ-M0-021
  Scénario: Modification d'une entité réglementée sans motif
    Étant donné une présentation "Bio-Méthylphénidate ER 36 mg" de DIN "99000001"
    Quand un utilisateur AR modifie la date de commercialisation sans motif
    Alors la réponse est "REASON_REQUIRED"
    Quand il la modifie avec le motif "Correction selon l'avis de commercialisation"
    Alors un événement d'audit contient l'ancienne valeur, la nouvelle valeur, l'auteur, l'heure et le motif

  @REQ-M0-020 @REQ-M0-022
  Scénario: Détection d'une altération de la piste d'audit
    Étant donné 1 000 événements d'audit chaînés
    Quand un événement est modifié directement en base par le propriétaire du schéma (test de qualification)
    Alors la vérification de chaîne échoue et indique le premier numéro de séquence rompu
    Et l'événement "core.audit.chain_verification_failed" est publié

  @REQ-M0-023 @REQ-M0-047
  Scénario: Export de la piste d'audit pour un inspecteur
    Étant donné une session d'inspection ouverte pour un compte "read_only_auditor" valide 10 jours
    Quand l'inspecteur exporte l'historique d'un document en PDF
    Alors le PDF présente, en ordre chronologique, chaque changement de façon lisible
    Et l'export est ajouté aux éléments remis de la session d'inspection

  @REQ-M0-024
  Scénario: Revue mensuelle de la piste d'audit
    Étant donné la règle "CORE_AUDIT_TRAIL_REVIEW"
    Quand le 1er du mois arrive
    Alors une tâche de revue est créée pour l'AQ avec un échantillon aléatoire et des filtres ciblés

Fonctionnalité: Signatures électroniques

  @REQ-M0-026 @REQ-M0-029
  Scénario: Déclaration préalable obligatoire
    Étant donné un utilisateur qui n'a pas accepté la déclaration de signature
    Quand il tente de signer
    Alors il est invité à accepter la déclaration après réauthentification
    Et sans acceptation la signature est refusée

  @REQ-M0-027 @REQ-M0-028 @REQ-M0-031 @REQ-M0-032
  Scénario: Signature d'approbation avec réauthentification
    Étant donné une SOP "in_review" dont toutes les étapes "reviewed" sont signées
    Quand l'approbateur se réauthentifie avec MFA et signe "approved"
    Alors la signature contient son nom imprimé, la signification, la date, l'heure et le hachage de la version
    Et la version passe à "signed" après le rendu PDF/A
    Et la page de signatures du PDF montre le nom, la signification et la date et l'heure en HE

  @REQ-M0-030
  Scénario: Une modification invalide les signatures
    Étant donné un document "in_review" signé "reviewed" par un réviseur
    Quand l'auteur retire le document de la revue pour le modifier
    Alors la signature "reviewed" est marquée invalidée, avec un motif
    Et le document n'apparaît plus signé

  @REQ-M0-027
  Scénario: Une version signée est immuable
    Étant donné une version "signed"
    Quand un utilisateur tente de modifier son contenu
    Alors la réponse est "LOCKED"
    Et les fichiers rendus sont sous verrou WORM jusqu'à la fin de la conservation

Fonctionnalité: Gestion documentaire et éditeur

  @REQ-M0-033 @REQ-M0-025
  Scénario: Nouvelle révision d'une SOP
    Étant donné la SOP "BIO-SOP-PV-001" version 1.0 "signed"
    Quand un rédacteur crée la version 2.0 avec le motif "Ajout du suppléant"
    Alors l'historique des révisions affiche le numéro, la date, le motif et l'auteur
    Et après signature de la 2.0, la 1.0 passe à "superseded"

  @REQ-M0-034 @REQ-M0-037
  Scénario: Les champs fusionnés sont figés à la soumission
    Étant donné un document qui contient le champ "presentation.din"
    Quand le document est soumis en revue puis que le DIN change dans le référentiel
    Alors le document en revue affiche toujours la valeur figée, avec sa source et son horodatage

  @REQ-M0-017
  Scénario: Suivi des modifications attribuable
    Étant donné deux rédacteurs qui éditent le même brouillon
    Quand chacun propose une modification en mode suivi
    Alors chaque suggestion indique son auteur et son horodatage
    Et la soumission en revue est bloquée tant qu'une suggestion n'est pas résolue

  @REQ-M0-042 @REQ-M0-048
  Scénario: Destruction refusée avant l'échéance
    Étant donné un document de classe "PV_RECORDS_25Y" créé le "2027-03-01"
    Quand une demande de destruction le vise le "2040-01-01"
    Alors la demande est refusée pour cause de période de conservation non échue

  @REQ-M0-061 @REQ-M0-048
  Scénario: Destruction contrôlée avec effacement cryptographique
    Étant donné un document admissible, sans gel juridique
    Quand le propriétaire et l'AQ approuvent la destruction par signature
    Alors les fichiers sont supprimés et la clé de données est détruite
    Et une fiche résiduelle et un certificat de destruction signé subsistent
    Et les événements d'audit restent vérifiables, avec les PII illisibles

Fonctionnalité: Export

  @REQ-M0-047 @REQ-M0-031
  Scénario: Export PDF/A d'une version signée
    Quand un utilisateur exporte en PDF/A une version signée
    Alors le fichier passe la validation PDF/A
    Et il contient la page de signatures et le hachage de la version

  @REQ-M0-058
  Scénario: Paquet contenant des PII vers un partenaire hors Québec
    Étant donné une organisation partenaire située en Inde, sans autorisation de transfert
    Quand un utilisateur génère un paquet ZIP qui contient un document "restricted_pii" pour ce partenaire
    Alors la réponse est "TRANSFER_NOT_AUTHORIZED"
    Quand une autorisation de transfert valide (EFVP + entente) est enregistrée
    Alors le paquet est généré et l'export est audité avec la destination

Fonctionnalité: Import de la documentation antérieure

  @REQ-M0-038 @REQ-M0-039 @REQ-M0-050
  Scénario: Import d'un lot avec procès-verbal de transfert
    Étant donné un lot de 3 PDF, 1 DOCX et 1 courriel avec 2 pièces jointes
    Quand le lot est ingéré
    Alors chaque original est conservé intact avec son SHA-256
    Et le courriel produit 2 items enfants
    Quand tous les items sont confirmés ou exclus avec motif et que le lot est clos
    Alors un procès-verbal de transfert listant les comptes et les hachages est généré pour signature par l'AQ

  @REQ-M0-036
  Scénario: Doublon détecté à l'import
    Étant donné un fichier déjà importé
    Quand le même fichier est déposé dans un nouveau lot
    Alors l'item est marqué "duplicate" et lié à l'item d'origine

  @REQ-M0-060
  Scénario: PII suspectées dans un document antérieur
    Étant donné un PDF synthétique qui contient une date de naissance et la mention "patient"
    Quand il est importé
    Alors l'item est marqué "PII suspectées" et proposé avec la confidentialité "restricted_pii"
    Et son texte n'est pas indexé avant confirmation

Fonctionnalité: Recherche

  @REQ-M0-043
  Scénario: Recherche plein texte en français avec filtres
    Étant donné des documents indexés en français et en anglais sur 10 ans de données synthétiques
    Quand un utilisateur cherche "pharmacovigilance méthylphénidate" filtré par le DIN "99000001"
    Alors les résultats pertinents s'affichent en moins de 2 secondes, avec les extraits surlignés
    Et aucun résultat d'un document auquel il n'a pas accès n'apparaît

Fonctionnalité: Moteur d'échéances

  @REQ-M0-064 @REQ-M0-065
  Scénario: Calcul en jours civils sans report un jour férié
    Étant donné une règle de 15 jours civils avec la politique "none"
    Et un jour 0 au "2027-06-09"
    Alors l'échéance est le "2027-06-24" à 23:59:59 HE, même si le 24 juin est la Fête nationale du Québec

  @REQ-M0-065
  Scénario: Report activé par flag pour une règle qui le permet
    Étant donné une règle qui déclare "extend_to_next_business_day" et dont le flag est activé
    Et un jour 0 tel que l'échéance brute tombe un samedi
    Alors l'échéance est reportée au lundi suivant, s'il n'est pas férié

  @REQ-M0-064
  Scénario: Recommencement du délai
    Étant donné une échéance ouverte de 15 jours
    Quand le module appelle "restart" avec un nouveau jour 0 et un motif
    Alors l'échéance d'origine passe à "superseded"
    Et une nouvelle échéance liée est créée avec ses rappels

  @REQ-M0-066
  Scénario: Échéance fixée par l'autorité
    Étant donné une règle "explicit"
    Quand le module planifie l'échéance avec la date indiquée dans la lettre du ministre
    Alors l'échéance est cette date, et les rappels J-5, J-2 et J0 sont planifiés

  @REQ-M0-064
  Scénario: Rappels et escalade
    Étant donné une échéance ouverte
    Quand J-5, J-2 puis l'échéance arrivent sans preuve de respect
    Alors les rappels sont envoyés une seule fois chacun et enregistrés
    Et à l'échéance le statut passe à "missed" et l'escalade atteint le responsable PV et l'AQ

Fonctionnalité: Notifications et Loi 25

  @REQ-M0-060 @REQ-M0-063
  Scénario: Aucune PII dans les courriels
    Quand un module tente d'envoyer une notification avec un paramètre de texte libre
    Alors la validation du gabarit échoue
    Et le courriel envoyé ne contient que la référence BIO-…, la date d'échéance et un lien

  @REQ-M0-053
  Scénario: Affichage du responsable de la protection des renseignements personnels
    Quand un utilisateur ouvre la page Confidentialité
    Alors le titre et les coordonnées du responsable configuré s'affichent en FR et en EN

  @REQ-M0-062
  Scénario: Recherche des renseignements d'une personne
    Étant donné une demande d'accès enregistrée par le responsable de la protection des RP
    Quand il recherche une personne par index aveugle
    Alors la liste des enregistrements qui la concernent est produite, et la consultation est auditée

Fonctionnalité: Changements de configuration, sauvegarde et continuité

  @REQ-M0-005
  Scénario: Un flag change seulement après approbation
    Étant donné une demande de changement de flag proposée par l'admin système
    Quand l'AQ l'approuve avec un motif
    Alors la nouvelle valeur s'applique et l'audit contient l'avant, l'après, le demandeur et l'approbateur

  @REQ-M0-044 @REQ-M0-045
  Scénario: Test de restauration trimestriel
    Étant donné une sauvegarde de la veille
    Quand elle est restaurée dans l'environnement isolé
    Alors la vérification de chaîne réussit sur la base restaurée
    Et un rapport de test est généré, ce qui satisfait l'échéance "CORE_BACKUP_RESTORE_TEST"

  @REQ-M0-003
  Scénario: Inventaire du système
    Quand l'AQ consulte l'inventaire
    Alors la version applicative, les versions des composants, les migrations appliquées et le hachage de configuration s'affichent

  @REQ-M0-049
  Scénario: Mode dégradé documenté
    Étant donné que l'IdP est indisponible
    Alors la page de connexion affiche la procédure de continuité et le lien vers le formulaire papier

  @REQ-M0-046
  Scénario: Vérification annuelle de la lisibilité des archives
    Étant donné des PDF/A signés depuis plus de 12 mois
    Quand la tâche "CORE_ARCHIVE_READABILITY_CHECK" s'exécute
    Alors un échantillon est rouvert, revalidé PDF/A et comparé à son hachage
    Et un rapport est généré pour signature par l'AQ

  @REQ-M0-051
  Scénario: Incident technique transmis à la qualité
    Quand le rendu PDF/A échoue 3 fois de suite pour une même version
    Alors l'événement "core.system.incident_detected" est publié avec la gravité et l'identifiant de corrélation
    Et aucun détail PII ne figure dans l'événement

Fonctionnalité: Gouvernance, accès et intégrité (contrôles complémentaires)

  @REQ-M0-015
  Scénario: Journal des connexions échouées
    Quand un utilisateur échoue 3 fois sa connexion puis réussit
    Alors le journal contient 3 échecs et 1 succès, avec l'heure, et la durée de la session à sa fermeture

  @REQ-M0-008
  Scénario: Attribution d'un rôle conditionnée à la formation
    Étant donné que le flag "rbac.require_training_attestation" est activé
    Quand un gestionnaire demande le rôle "pv_specialist" sans attestation de formation
    Alors la demande est refusée avec le code "VALIDATION"

  @REQ-M0-010 @REQ-M0-060
  Scénario: PII chiffrées au repos
    Étant donné une entité synthétique dont un champ PII vaut "CANARI-PII-0001"
    Quand on lit directement la table en base
    Alors la valeur "CANARI-PII-0001" n'apparaît nulle part en clair

  @REQ-M0-035
  Scénario: Double vérification d'un champ critique
    Étant donné un champ déclaré critique avec la vérification "second_person"
    Quand un utilisateur saisit la valeur
    Alors une tâche de vérification est créée pour une autre personne
    Et l'auteur de la saisie ne peut pas la réaliser lui-même

  @REQ-M0-040 @REQ-M0-041
  Scénario: Identifiant et métadonnées conservés pendant le cycle de vie
    Étant donné un document importé puis converti en PDF/A
    Alors son numéro, son hachage d'origine, ses métadonnées d'import et son historique restent consultables depuis chaque version

  @REQ-M0-052
  Scénario: Classe de conservation RSD disponible
    Quand M4 enregistre un document de classe "RSD_RECORDS"
    Alors sa date de fin de conservation est d'au moins 2 ans après le déclencheur prévu par la classe

  @REQ-M0-054
  Scénario: Règles de conservation versionnées et approuvées
    Quand l'AQ modifie la durée d'une classe de conservation
    Alors une demande de changement est requise, une nouvelle version de la classe est créée
    Et les règles en vigueur s'exportent en PDF/A

  @REQ-M0-056
  Scénario: Signal d'incident de confidentialité potentiel
    Quand un utilisateur démasque des PII sur plus de 20 enregistrements en 10 minutes
    Alors l'événement "core.security.privacy_incident_suspected" est publié vers M7
    Et le responsable de la protection des RP est notifié sans PII

  @REQ-M0-057
  Scénario: Classe de conservation du registre des incidents
    Alors la classe "PRIVACY_INCIDENT_REGISTER" existe avec une durée minimale de 5 ans et la base « RIC art. 8 »

  @REQ-M0-002 @REQ-M0-001
  Scénario: Traçabilité des exigences
    Quand le script de traçabilité s'exécute en CI
    Alors chaque REQ-M0-NNN du §2 est référencé par au moins un scénario
    Et la CI échoue si un REQ n'est couvert par aucun test

  @REQ-M0-004 @REQ-M0-006 @REQ-M0-007 @REQ-M0-055 @REQ-M0-059
  Scénario: Preuves documentaires préalables à la mise en service (vérification par M7)
    Étant donné le dossier de qualification M0-58
    Alors il contient le rapport de validation, le calendrier d'évaluation périodique, l'entente d'hébergement signée, l'EFVP approuvée par le responsable de la protection des RP et l'inventaire des PII et des flux
    Et la mise en production est bloquée (flag "release.go_live_allowed") tant qu'une pièce manque
```

---

## 14. Lots de travail pour agents Claude Code

### 14.1 Organisation
- **Vague 0 — « contrats d'abord »** (lots marqués 🔑 *contrat*) : interfaces, schéma `core.prisma`, catalogue d'événements, simulacres, calcul pur des échéances, coquilles API et web. Deux jalons :
  - **C0** (≈ J4,5, après M0-59) : `@biovigil/contracts@0.1.0` publié (types + Zod) et `core.prisma` migré. Les agents M1 à M7 commencent à coder contre les interfaces.
  - **C1** (≈ J7) : `@biovigil/testing@0.1.0` (simulacres en mémoire + suite de tests de contrat + MSW). Les agents M1 à M7 exécutent leurs tests sans M0 réel.
- **Vague 1 — implémentations** : 7 flux **parallélisables** (A identité/RBAC, B audit/sécurité/plateforme, C documents/signatures/export, D éditeur, E import/recherche/référentiels, F échéances/tâches/notifications, G administration/exploitation). Dans un flux, les lots s'enchaînent selon « dépend de » ; deux flux ne partagent aucun fichier.
- **Vague 2 — intégration et qualification**.
- Colonne « // » : **P** = parallélisable dès que ses dépendances sont livrées (aucun fichier partagé) ; **S** = séquentiel (chemin critique) ; 🔑 = lot de contrat prioritaire.
- Chaque lot respecte la définition de « terminé » de `CLAUDE.md` §4. La branche est `feat/m0-<NN>-<slug>`.

### 14.2 Tableau des lots

| ID | // | Titre | Description courte | Dépend de | Fichiers possédés | Estim. (j-agent) | Critères de fin |
|---|---|---|---|---|---|---|---|
| **Vague 0 — contrats d'abord** |||||||
| M0-01 | 🔑 S | Monodépôt et CI | pnpm + Turborepo, tsconfig strict, `config-eslint`, Prettier, Vitest, Playwright, CI (lint, types, tests, couverture), Docker Compose de dev (PostgreSQL 16, Redis, MinIO, Gotenberg, Tika) | — | `/package.json`, `/turbo.json`, `/pnpm-workspace.yaml`, `packages/config-eslint/**`, `packages/config/**`, `.github/workflows/**`, `docker/dev/**` | 1 | CI verte sur un paquet vide ; `docker compose up` démarre tous les services |
| M0-02 | 🔑 S | Contrats : socle | `common.ts`, erreurs, pagination, `manifest.ts`, catalogue des permissions M0, `RequestContext`, changesets semver, génération OpenAPI (zod-to-openapi) | M0-01 | `packages/contracts/src/{common,manifest,authz,errors}.ts`, `packages/contracts/package.json`, `.changeset/**` | 1 | Paquet publié dans l'espace de travail ; documentation TSDoc ; aucune dépendance d'exécution autre que `zod` |
| M0-03 | 🔑 S | Contrats : interfaces des services | Interfaces §7.1.4 à §7.1.12 (audit, esign, deadlines, documents, export, import, tasks, search, notifications, referentials, settings, storage, PII, transfer guard) + schémas Zod des entrées et sorties REST M0 | M0-02 | `packages/contracts/src/{audit,esign,deadlines,documents,tasks,search,notifications,referentials,settings,storage,security}.ts`, `packages/contracts/src/api/m0/**` | 1,5 | `tsc` vert ; revue par au moins un agent consommateur (M1) ; version 0.1.0-rc.1 taguée (0.1.0 après M0-59, **jalon C0**) |
| M0-04 | 🔑 P | Schéma `core.prisma` v0 | Schéma §5.2 complet + migration 0001 + SQL brut (FTS, déclencheurs d'ajout seulement, REVOKE, CHECK du DIN, numérotation) + `seed:synthetic` | M0-01 | `packages/db/schema/core.prisma`, `packages/db/migrations/0001_core/**`, `packages/db/seed/synthetic/**` | 2 | `prisma validate` et `migrate deploy` verts ; test d'immuabilité (UPDATE/DELETE refusés) ; seed sans aucune donnée réelle (**jalon C0**) |
| M0-05 | 🔑 S | Catalogue d'événements | `events/index.ts` (enveloppe, `EventDef`, `EventBus`) + `events/core.ts` (tous les événements §8.1, Zod) + règle de lint « pas de PII dans les charges utiles » | M0-03 | `packages/contracts/src/events/**` | 0,5 | Schémas exportés ; test qui rejette une charge utile avec un champ hors schéma |
| M0-06 | 🔑 P | Calcul pur des échéances | `compute()` (jours civils, heures, mois, jours ouvrables, `offset_before`, ancrage, explicite ; jours fériés CA_FED/QC/ON ; rappels en fraction et astreinte : formes décidées au 04 §1), `Clock`, `FakeClock`, tests par propriétés | M0-03 | `packages/deadlines/src/compute/**`, `packages/deadlines/test/compute/**` | 2 | Couverture ≥ 90 % ; cas du §13 (24 juin, samedi, changement d'heure, 29 février) verts |
| M0-59 | 🔑 S | Contrats v0.1 : décisions d'intégration | Intègre au contrat v0.1 toutes les décisions de `04_registres_transverses.md` §1 : énumérations communes (A19), `EsignProof`, `SearchRecordService`, nouvelles formes de calcul d'échéance, rôles `employee`/`privacy_officer`/`executive_reader`, registre des préfixes d'événements (lint : un événement publié hors du préfixe de son module échoue en CI), registre des `RULE_CODE` (lint : préfixe `CORE_` ou `M<n>_`, unicité) | M0-03, M0-04 | `packages/contracts/src/{esign,search-records,deadlines}.ts` (ajouts), `packages/contracts/src/registry/{event-prefixes,rule-codes}.ts`, `tools/contracts/lint-registry.ts` | 1 | Lint vert sur les manifestes simulés des 8 modules ; version 0.1.0 taguée après ce lot (**jalon C0**) |
| M0-07 | 🔑 P | Simulacres A : plateforme | `createInMemoryCore` : audit (chaîne vérifiable), events, authz, storage, PII (chiffrement factice réversible), settings, referentials, transfer guard ; `CoreTestingModule` Nest | M0-03, M0-05 | `packages/testing/src/{core,audit,events,authz,storage,pii,settings,referentials}/**` | 1,5 | Suite de contrat `contract-tests/platform` verte sur les simulacres |
| M0-08 | 🔑 P | Simulacres B : métier | Simulacres documents (états), esign (réauthentification simulée), export (PDF factice), import, deadlines (utilise `compute`), tasks, search (filtre plein texte simple), notifications (SafeParam) + gestionnaires MSW | M0-03, M0-05, M0-06 | `packages/testing/src/{documents,esign,exports,imports,deadlines,tasks,search,notifications,msw}/**`, `packages/testing/contract-tests/**` | 1,5 | Suite de contrat `contract-tests/business` verte ; `@biovigil/testing@0.1.0` (**jalon C1**) |
| M0-09 | 🔑 P | Coquille API Nest | `CoreModule`, intergiciel `RequestContext`, `@RequirePermission` + garde, filtre d'erreurs (sans PII), chargement des manifestes, bouchon OIDC de dev | M0-03 | `apps/api/src/main.ts`, `apps/api/src/m0-core/{core.module,context,guards,errors,manifest-loader}/**`, `packages/identity/src/guard/**` | 1 | Un module factice enregistré par manifeste expose un endpoint protégé ; test 403/200 |
| M0-10 | 🔑 P | Coquille web, i18n et UI | Mise en page Next.js, registre de navigation et de widgets, `next-intl`, `packages/i18n` (messages FR/EN par module), règle ESLint « aucun texte en dur », composants de base `packages/ui` (shadcn), thème accessible | M0-01 | `apps/web/app/layout.tsx`, `apps/web/app/(core)/_shell/**`, `packages/ui/**`, `packages/i18n/**` | 2 | Navigation FR/EN ; axe-core sans violation sur la coquille ; la lint échoue sur un texte en dur |
| **Vague 1 — Flux A : identité et RBAC** |||||||
| M0-11 | P | Connexion OIDC Entra ID | Code + PKCE, callback, session (cookie HttpOnly, rotation), provisionnement au premier login, `auth_events`, désactivation | M0-04, M0-09 | `packages/identity/src/oidc/**`, `apps/api/src/m0-core/auth/**` | 2 | Tests d'intégration avec un IdP de test (mock OIDC) ; REQ-M0-009, 013, 015 |
| M0-12 | S | Inactivité, MFA, verrouillage | Expiration d'inactivité paramétrable, contrôle de la MFA (claim configurable), verrouillage après échecs, page « session expirée » | M0-11 | `packages/identity/src/session/**`, `apps/web/app/(core)/session-expired/**` | 1 | REQ-M0-014 ; test d'un jeton sans MFA refusé |
| M0-13 | P | RBAC et politiques | `AuthzService`, `PolicyRegistry`, rôles et assignations, double approbation des rôles privilégiés, séparation des tâches, `listAuthorizedUsers` | M0-04, M0-09 | `packages/identity/src/authz/**`, `apps/api/src/m0-core/roles/**` | 2 | Matrice §4.2 couverte par des tests paramétrés ; REQ-M0-011, 016 |
| M0-14 | S | UI utilisateurs et rôles + rapport d'accès | Écran E15, rapport d'accès CSV (PDF/A dès que M0-27 est livré) | M0-13, M0-10 | `apps/web/app/(core)/admin/users/**`, `apps/api/src/m0-core/access-report/**` | 1,5 | REQ-M0-012 ; e2e Playwright |
| M0-15 | P | Comptes de service | Identifiants clients OIDC, `onBehalfOf`, permissions techniques, rotation des secrets via `@biovigil/config` | M0-13 | `packages/identity/src/service-accounts/**` | 1 | Un compte de service ne peut pas signer `approved` (test) |
| **Flux B : audit, sécurité, plateforme** |||||||
| M0-16 | P | Paquet sécurité (PII) | Chiffrement en enveloppe AES-256-GCM, adaptateur de coffre de clés (+ KMS local), clés par enregistrement, masquage, index aveugle, extension Prisma, effacement cryptographique | M0-03, M0-04 | `packages/security/**` | 2 | Tests de chiffrement et déchiffrement, de rotation de KEK, d'effacement ; aucune PII en clair en base (test) ; REQ-M0-060, 061 |
| M0-17 | S | Audit : écriture chaînée | `audit.record` (transaction obligatoire, motif obligatoire selon le registre, JCS, verrou consultatif, chiffrement des PII avant hachage) | M0-04, M0-16 | `packages/audit/src/record/**` | 2 | REQ-M0-018 à 022 ; 10 000 écritures concurrentes = chaîne valide |
| M0-18 | P | Stockage objet | Adaptateur `ObjectStore` (compatible S3 ; versionnement, Object Lock, URL signées), `FileObject`, endpoint `/files` | M0-04 | `packages/documents/src/storage/**`, `apps/api/src/m0-core/files/**` | 1,5 | Test WORM : suppression refusée avant `retainUntil` (MinIO en mode conformité) |
| M0-19 | S | Audit : lecture, vérification, ancrage | `query`, `history`, `verifyChain`, tâche quotidienne, ancrage horaire WORM, `auth-events` API | M0-17, M0-18 | `packages/audit/src/{query,verify,anchor}/**`, `apps/worker/src/m0-core/audit/**`, `apps/api/src/m0-core/audit/**` | 1,5 | Altération simulée détectée ; REQ-M0-020, 022 |
| M0-20 | P | Bus d'événements | Outbox transactionnelle, répartiteur BullMQ, idempotence, file des messages en échec (DLQ), métriques | M0-04, M0-05 | `packages/events/**`, `apps/worker/src/m0-core/outbox/**` | 1,5 | Au moins une livraison ; aucun doublon traité (test) |
| M0-21 | P | Observabilité | OpenTelemetry (traces, métriques), pino avec masquage des chemins sensibles, corrélation, `/health`, tableaux de bord d'exploitation | M0-09 | `packages/config/src/telemetry/**`, `apps/api/src/m0-core/health/**` | 1,5 | Test « canari PII » : aucune valeur sensible dans les journaux ; REQ-M0-060 |
| M0-22 | S | UI audit et espace inspecteur | Écran E14, sessions d'inspection, exports CSV/JSONL (PDF dès que M0-27 est livré) | M0-19, M0-10 | `apps/web/app/(core)/audit/**`, `apps/web/app/(core)/inspection/**`, `apps/api/src/m0-core/inspection/**` | 2 | REQ-M0-023 ; e2e inspecteur en lecture seule |
| **Flux C : documents, signatures, export** |||||||
| M0-23 | P | Dépôt documentaire | `create`/`get`/`list`, numérotation, plan de classement, liens, `DocumentTypePolicy`, calcul de la conservation | M0-04, M0-17, M0-18 | `packages/documents/src/repository/**`, `apps/api/src/m0-core/documents/**` | 2,5 | REQ-M0-041, 042 ; audit de chaque écriture |
| M0-24 | S | Cycle de vie et plans de signature | Machine à états §3.2, étapes de signature, gel + `merge_snapshot` + hachage, supersede, retrait | M0-23 | `packages/documents/src/lifecycle/**` | 2 | Toutes les transitions du §3.2 testées (y compris les interdites) ; REQ-M0-030, 033 |
| M0-25 | P | Signatures électroniques | Défi, réauthentification OIDC (`prompt=login`), vérification des claims, `sign`, `verify`, `invalidateForVersion`, déclaration, `entity_snapshot` | M0-11, M0-17 | `packages/esign/**`, `apps/api/src/m0-core/esign/**` | 2,5 | REQ-M0-026 à 032 ; rejeu du défi refusé ; hachage modifié détecté |
| M0-26 | P | Rendu DOCX | ProseMirror JSON → DOCX (styles Biomed, tableaux, en-têtes, champs résolus, filigrane brouillon) | M0-03 | `packages/documents/src/render/docx/**` | 2,5 | Jeu de 20 documents de référence (instantanés) ; ouverture sans erreur dans Word/LibreOffice |
| M0-27 | S | PDF/A et page de signatures | Gotenberg, ajout de la page de signatures, validation de conformité, `DocumentRendition`, verrou WORM, passage `approved` → `signed` | M0-26, M0-18, M0-24, M0-25 | `packages/documents/src/render/pdf/**`, `apps/worker/src/m0-core/render/**` | 2 | REQ-M0-027, 031, 047 ; échec de rendu = version qui reste `approved` |
| M0-28 | S | Paquets ZIP et garde de transfert | `buildPackage`, manifeste, SHA256SUMS, `TransferGuard`, CRUD `DataTransferAuthorization` | M0-27, M0-16 | `packages/documents/src/package/**`, `apps/api/src/m0-core/transfer/**` | 1 | REQ-M0-058 (scénario du §13) |
| M0-29 | S | Conservation, gels et destruction | Gels juridiques, admissibilité, `DisposalRequest` (2 signatures), exécution (purge + effacement), certificat, écran E17 | M0-23, M0-16, M0-25, M0-27 | `packages/documents/src/retention/**`, `apps/web/app/(core)/admin/retention/**` | 2 | REQ-M0-048, 054, 061 (scénarios du §13) |
| **Flux D : éditeur** |||||||
| M0-30 | P | Éditeur TipTap de base | Composant éditeur, barre d'outils i18n, tableaux, nœud `mergeField`, registre `MergeFieldProvider`, fournisseurs M0 (§10.2), aperçu des valeurs | M0-10, M0-03 | `packages/documents/src/editor/core/**`, `packages/documents/src/merge/**` | 2,5 | Insertion et résolution des champs ; test d'accessibilité au clavier |
| M0-31 | S | Suivi des modifications et commentaires | Marques `insertion`/`deletion` (auteur, heure), accepter/refuser, ancres de commentaires, fils, API commentaires, blocage de la soumission si non résolu | M0-30, M0-23 | `packages/documents/src/editor/track-changes/**`, `packages/documents/src/editor/comments/**`, `apps/api/src/m0-core/comments/**` | 3 | REQ-M0-017, 025 ; scénario du §13 |
| M0-32 | P | Collaboration temps réel | Serveur Hocuspocus (auto-hébergé), authentification par session, persistance `yjs_state`, instantané JSON, présence | M0-30, M0-23 | `apps/api/src/m0-core/collab/**`, `packages/documents/src/editor/collab/**` | 2 | 2 clients simultanés convergent ; reconnexion sans perte |
| M0-33 | P | Comparaison de versions | `compare()` (blocs + mots + champs), écran E8, export PDF de la comparaison | M0-23, M0-30 | `packages/documents/src/diff/**`, `apps/web/app/(core)/documents/[id]/compare/**` | 1,5 | Jeu de paires de référence ; rendu côte à côte et unifié |
| M0-34 | S | Gabarits | Écran E10, gabarits M0 du §10.1 (FR/EN), plans de signature par type | M0-30, M0-24 | `apps/web/app/(core)/admin/templates/**`, `packages/documents/templates/core/**` | 2 | 10 gabarits signés dans l'environnement de démonstration ; REQ-M0-033 |
| M0-35 | S | Bibliothèque, fiche document, signature (UI) | Écrans E5, E6, E7 (intégration de l'éditeur) et E9 | M0-24, M0-25, M0-30, M0-10 | `apps/web/app/(core)/documents/**` (sauf `compare`) | 2,5 | e2e : créer → réviser → approuver → PDF/A |
| **Flux E : import, recherche, référentiels** |||||||
| M0-36 | P | Chaîne d'ingestion | Lots et items, SHA-256, doublons, ZIP sûr, Tika, antivirus, file BullMQ | M0-18, M0-20 | `packages/documents/src/import/ingest/**`, `apps/worker/src/m0-core/import/**` | 2 | REQ-M0-036, 038 ; bombe ZIP et traversée de chemin refusées |
| M0-37 | S | OCR et détection de la langue | Tesseract `fra+eng` / OCRmyPDF (rendu dérivé), score de confiance, langue | M0-36 | `packages/documents/src/import/ocr/**` | 1 | PDF numérisé synthétique → texte consultable ; original intact |
| M0-38 | P | Courriels | EML/MSG : en-têtes, corps, pièces jointes en items enfants | M0-36 | `packages/documents/src/import/email/**` | 1 | Scénario du §13 (courriel avec 2 pièces jointes) |
| M0-39 | S | Revue et rattachement + PV de transfert | Suggestions (DIN, produit, DCI, partenaire), heuristiques PII, écran E11, `confirmItem` → `Document`, `closeBatch` → PV | M0-36, M0-23, M0-42 | `packages/documents/src/import/review/**`, `apps/web/app/(core)/imports/**` | 2,5 | REQ-M0-039, 050 ; scénarios du §13 |
| M0-40 | P | Index de recherche | `SearchEntry`, configuration FTS FR/EN (`unaccent`), filtre ACL, `index`/`remove`, facettes | M0-04, M0-13 | `packages/search/src/index/**` | 2 | Requêtes FR avec accents et pluriels ; un document sans accès n'est jamais renvoyé |
| M0-41 | S | API et UI de recherche | `/search`, recherches sauvegardées, barre globale ⌘K, écran E12 | M0-40, M0-10 | `packages/search/src/api/**`, `apps/web/app/(core)/search/**`, `apps/api/src/m0-core/search/**` | 2 | e2e ; recherche sauvegardée partagée |
| M0-42 | P | Référentiels : API | CRUD des produits, teneurs (DIN), substances, organisations, partenaires (ententes), personnes (désignations), autorisations ; validations (DIN, NEQ) ; événements | M0-17, M0-20 | `apps/api/src/m0-core/referentials/**`, `packages/contracts/src/api/m0/referentials/**` | 2 | Audit avec motif ; `core.person.regulatory_role_changed` émis ; seed des 10 produits fictifs |
| M0-43 | S | Référentiels : UI | Écran E13 (listes, fiches, historique) | M0-42, M0-10 | `apps/web/app/(core)/referentials/**` | 2 | e2e ; WCAG AA |
| M0-44 | S | Indexation et performance | Indexation des documents et des imports, réindexation, jeu synthétique de 10 ans, test de charge | M0-40, M0-23 | `packages/search/src/indexers/**`, `tools/perf/search/**` | 1,5 | p95 < 2 s sur 10 ans de données synthétiques (`01_architecture.md` §7) |
| **Flux F : échéances, tâches, notifications, accueil** |||||||
| M0-45 | P | Service d'échéances | Persistance, `schedule`/`markMet`/`waive`/`restart`, travailleur planifié (chaque minute), rappels, escalade, jours fériés (CRUD par demande de changement), règles M0 du §6.2 | M0-06, M0-04, M0-20 | `packages/deadlines/src/{service,scheduler,holidays}/**`, `apps/worker/src/m0-core/deadlines/**`, `packages/contracts/src/deadlines/m0.ts` | 2,5 | REQ-M0-064 à 066 ; rappels idempotents ; couverture ≥ 80 % |
| M0-46 | P | Service de tâches | Tâches, files par rôle, double vérification, lien avec les échéances | M0-04, M0-13, M0-20 | `packages/tasks/**`, `apps/api/src/m0-core/tasks/**` | 1,5 | REQ-M0-035 ; états du §3.3 |
| M0-47 | P | Service de notifications | Interne + courriel (adaptateur Graph/SMTP), gabarits `SafeParam`, préférences, résumé quotidien | M0-04, M0-20 | `packages/notifications/**`, `apps/worker/src/m0-core/notifications/**` | 2 | REQ-M0-063 ; paramètre libre refusé ; courriel sans PII (test canari) |
| M0-48 | S | UI file de travail, échéances, notifications | Écrans E3, E4, E19 | M0-45, M0-46, M0-47, M0-10 | `apps/web/app/(core)/{tasks,deadlines,notifications}/**` | 2 | e2e prendre → terminer ; aperçu du calcul d'une échéance |
| M0-49 | S | Tableau de bord d'accueil | Écran E2, registre des widgets des manifestes, indicateurs AQ | M0-48 | `apps/web/app/(core)/page.tsx`, `apps/web/app/(core)/_widgets/**` | 1,5 | Les widgets d'un module factice s'affichent selon ses permissions |
| **Flux G : administration et exploitation** |||||||
| M0-50 | P | Paramètres, flags, inventaire | `Setting`, `FeatureFlag` (valeur prudente), `ConfigChangeRequest` (deux personnes), `/system/info`, écrans E16 et E18 | M0-13, M0-17, M0-10 | `apps/api/src/m0-core/{config,system}/**`, `apps/web/app/(core)/admin/{config,system}/**` | 2 | REQ-M0-003, 005 |
| M0-51 | P | Processus des demandes de contrat | Gabarit `docs/contract-requests/_TEMPLATE.md`, synchronisation avec `ContractRequest`, CI de différence de contrats (OpenAPI + API publique TS) qui bloque un changement incompatible sans version majeure, publication semver + `core.contracts.released` | M0-02 | `docs/contract-requests/_TEMPLATE.md`, `tools/contracts/**`, `.github/workflows/contracts.yml` | 1 | Un changement incompatible simulé fait échouer la CI |
| M0-52 | P | Sauvegarde et restauration | PITR + sauvegarde quotidienne chiffrée (Canada, autre site), réplication de l'objet, manuel d'exploitation, tâche de test de restauration automatisée + rapport `TPL-CORE-RESTORE-TEST` | M0-04, M0-19 | `infra/backup/**`, `docs/runbooks/backup-restore.md`, `apps/worker/src/m0-core/restore-test/**` | 2 | Restauration réussie + chaîne vérifiée ; REQ-M0-044 à 046 |
| M0-53 | P | Confidentialité et signaux Loi 25 | Page E20, paramètre du responsable, détection (démasquages ou exports massifs, échecs, hors heures), recherche par index aveugle pour les demandes d'accès | M0-16, M0-17, M0-20 | `apps/api/src/m0-core/privacy/**`, `apps/web/app/(core)/privacy/**` | 1,5 | REQ-M0-053, 056, 062 |
| **Vague 2 — intégration et qualification** |||||||
| M0-54 | S | Import initial Biomed | Premier lot de la documentation antérieure (fichiers de `CONTEXTE_BIOMED.md`), rattachement aux 10 produits, PV de transfert | M0-39, M0-44 | `tools/import/biomed-legacy/**` | 1 | Lot `completed` ; PV signé par l'AQ (démo) ; documents trouvables par la recherche |
| M0-55 | S | Suite d'acceptation M0 | Définitions des étapes Gherkin du §13, étiquettes `@REQ`, script de traçabilité | lots de la vague 1 | `apps/api/tests/acceptance/m0/**`, `apps/web/tests/acceptance/m0/**`, `tools/trace/**` | 3 | 100 % des REQ M0 couverts ; matrice générée |
| M0-56 | P | Accessibilité et complétude EN | Audit WCAG 2.1 AA, clés i18n manquantes, formats de date fr-CA/en-CA | UI de la vague 1 | `apps/web/tests/a11y/**`, `packages/i18n/messages/**` (corrections seulement) | 1 | 0 violation sérieuse ; 0 clé manquante |
| M0-57 | P | Durcissement sécurité | En-têtes (CSP, HSTS), limites de débit, sous-ensemble ASVS niveau 2 (**à confirmer** M7), tests d'autorisation négatifs automatisés | lots de la vague 1 | `apps/api/src/m0-core/security/**`, `tests/security/**` | 1,5 | Rapport sans constat élevé ouvert |
| M0-58 | S | Dossier de preuves de qualification (OQ) pour M7 | Exécution et export des contrôles du §12.2, inventaire signé, rapport de test de restauration | M0-55, M0-52 | `docs/validation/m0-oq-evidence/**` | 1 | Dossier remis à M7, revu par l'AQ |

### 14.3 Synthèse, chemin critique et parallélisme
- **59 lots**, ≈ 102 jours-agent au total (somme exacte des estimations : 102).
- **Chemin critique de déblocage** : M0-01 (1) → M0-02 (1) → M0-03 (1,5) → M0-59 (1) → C0 (J4,5) ; M0-04 se fait en parallèle (J3). M0-05 (0,5) → M0-07 ∥ M0-08 (1,5, avec M0-06 en parallèle de M0-05) → **C1 ≈ J7**.
- **Ce que les autres agents peuvent faire dès C0** : déclarer leur manifeste (permissions, entités, règles d'échéance, événements, fournisseurs de champs fusionnés), écrire leur `<module>.prisma` avec des FK vers `core`, coder leurs services contre les interfaces. **Dès C1** : tests verts avec `createInMemoryCore()` et MSW, sans M0 réel.
- **Parallélisme en vague 1** : 7 flux indépendants (A à G) ; jusqu'à 7 agents simultanés. Les dépendances entre flux se limitent aux interfaces déjà publiées (ex. le flux C utilise `audit.record` réel de M0-17, mais peut démarrer M0-26 et M0-30 contre les simulacres).
- **Contrats figés pendant la vague 1** : toute modification de `packages/contracts` passe par M0-51 (demande de contrat + version semver). Les ajouts compatibles sont publiés en version mineure au plus deux fois par semaine.

---

## 15. Questions ouvertes

| # | Question | À qui | Valeur prudente en attendant |
|---|---|---|---|
| Q-01 | Fournisseur et région d'hébergement : Azure Canada East (Québec) ou Canada Central (Toronto) ? Stockage objet « compatible S3 » avec verrou d'objet sur Azure (Blob Storage n'est pas compatible S3 nativement ; immuabilité Azure ou MinIO/S3 canadien) ? | Biomed (TI), M7 | Adaptateur `ObjectStore` abstrait ; MinIO en mode conformité en dev ; région principale Canada Est (Québec) décidée (`01_architecture.md` §8) sous réserve de la disponibilité des services |
| Q-02 | L'hébergement ou le traitement par un fournisseur hors Québec (ex. Toronto) constitue-t-il une communication visée par l'art. 17 de la Loi 25 (EFVP et entente écrite) ? | Responsable de la protection des RP, conseiller juridique | Traiter comme visé : EFVP + entente avant mise en service (appliqué : `01_architecture.md` §8, prérequis P-07) |
| Q-03 | Entra ID : quel claim prouve la MFA lors de la réauthentification (`amr` selon la version du jeton, contexte d'authentification `acrs`) ? Comportement de `prompt=login` avec Windows Hello ou une session SSO ? Identifiant stable `oid` ou `sub` ? | Biomed (TI), test technique | Exiger un contexte d'authentification MFA + `auth_time` ≤ 120 s ; sinon refuser la signature |
| Q-04 | L'AQ retient-elle les exigences internes de signification, de manifestation et de réauthentification (REQ-M0-031, 032), qu'aucune source canadienne ouverte n'impose explicitement ? | AQ Biomed, M7 | Appliquées (plus prudent) |
| Q-05 | Valeurs : délai d'inactivité (15 min), seuil de verrouillage (5 échecs / 15 min), durée de démasquage (15 min), taille maximale des fichiers (200 Mo) | AQ, TI | Valeurs indiquées |
| Q-06 | Courriel : Microsoft Graph ou SMTP ? Les courriels (sans PII) transitent-ils hors Canada (résidence d'Exchange Online) ? | TI | Notifications internes seulement tant que ce n'est pas confirmé (flag `notifications.email_enabled = false`) |
| Q-07 | Profil PDF/A attendu par Santé Canada pour les dépôts (PDF/A-1b, 2b ? polices, signets, aucune sécurité) ? Exigences pour les documents non eCTD et eCTD | M6, Santé Canada | PDF/A-2b, polices incorporées, sans chiffrement |
| Q-08 | Faut-il un scellement cryptographique (PAdES) par certificat d'organisation pour renforcer la valeur probante (LCCJTI art. 40) ? | AQ, conseiller juridique | Désactivé ; lien probant = enregistrement `Signature` + hachage |
| Q-09 | Licence TipTap : les extensions « Comments », « Track changes » et « Collaboration » utilisées sont-elles libres ? TipTap Cloud est exclu (résidence des données) | Agent M0, Biomed (achats) | Hocuspocus auto-hébergé + extensions maison |
| Q-10 | Santé Canada admet-il le report au jour ouvrable suivant (LI art. 26) pour les délais PV de 15 jours et les autres délais réglementaires ? | M1, M4, Santé Canada | Aucun report (`holidayPolicy = 'none'`) |
| Q-11 | Fréquences : revue des accès (180 j), revue de la piste d'audit (30 j), évaluation périodique (365 j), lisibilité des archives (365 j), test de continuité (annuel), revue des SOP (24 mois) | M7, AQ | Valeurs indiquées |
| Q-12 | Classes de conservation autres que PV 25 ans : registres BPF (M4), RSD 2 ans (art. 87, à vérifier dans le texte), registre des incidents de confidentialité ≥ 5 ans, ententes, dossiers de formation | M4, M7 | Document non classé = conservation indéterminée (aucune destruction possible) |
| Q-13 | Édition de GUI-0102 : la page d'aperçu indique une publication et une entrée en vigueur au 22 mai 2026 (remplace la version de 2013), mais les métadonnées mentionnent 2011. Quelle édition fait foi ? | M7 | Appliquer la page en vigueur consultée le 2026-11-28 |
| Q-14 | Conditions d'accès d'un inspecteur de Santé Canada aux PII (démasquage sur place ou export) | AQ, `pv_head` | Démasquage seulement sur demande écrite approuvée par `pv_head`, audité |
| Q-15 | ~~`CLAUDE.md` renvoie à `00_LISEZMOI.md` et à `03_plan_agents.md`, absents du guide~~ **Résolu** (2026-11-28) : fichiers créés | — | — |
| Q-16 | ~~Écart de contrat `password\|mfa`~~ **Résolu** : décision DC-M0-ESIGN (04 §1), `01_architecture.md` §5 corrigé | — | — |
| Q-17 | Échanges PV avec Rusan Pharma (Inde) : l'entente PV en place couvre-t-elle les exigences de l'art. 17 (EFVP, entente écrite) ? | Responsable de la protection des RP, `pv_head` | Paquets avec PII vers Rusan bloqués sans `DataTransferAuthorization` |
| Q-18 | Objectifs RPO/RTO (proposés : RPO ≤ 15 min par PITR, RTO ≤ 8 h ouvrables) | Biomed, M7 | Valeurs proposées |
| Q-19 | Délai légal de réponse aux demandes d'accès et de rectification (Loi 25) et articulation avec l'intégrité des dossiers PV (une rectification ajoute une correction, sans écraser) | M7, conseiller juridique | Correction auditée ; délai à confirmer |
| Q-20 | Fonctions Prisma (`uuid(7)`, schéma multi-fichiers, `postgresqlExtensions`) selon la version retenue. Le schéma du §5.2 n'a pas pu être passé dans `prisma validate` pendant la rédaction : le lot M0-04 doit le valider et le corriger | Agent M0 (lot M0-04) | Génération applicative UUID v7 si la fonction n'est pas disponible |
| Q-21 | Horodatage qualifié RFC 3161 : un fournisseur canadien est-il requis ou utile ? | AQ, TI | Désactivé ; ancrage WORM horaire seulement |
| Q-22 | Applicabilité formelle de l'Annexe 11 (BPF) et du PIC/S PI 041 à un système principalement BPV | AQ, M7 | Appliqués comme référentiel de rigueur |

---

## 16. Sources

Toutes consultées le **28 novembre 2026**.

| Réf. | Titre | URL |
|---|---|---|
| [A11] | Santé Canada — Annexe 11 aux lignes directrices sur les bonnes pratiques de fabrication : Systèmes informatisés (GUI-0050), publiée le 10 août 2021 | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/annexe-11-lignes-directrices-systemes-informatises-gui-0050.html |
| [BPV-A] | Santé Canada — Lignes directrices sur les bonnes pratiques de pharmacovigilance (BPV) (GUI-0102), aperçu (dates d'édition) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102.html |
| [BPV-R] | Santé Canada — GUI-0102 : Règlement (interprétation de C.01.016 à C.01.020, tenue des dossiers, systèmes électroniques, jour 0) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/reglement.html |
| [BPV-R-en] | Health Canada — GVP Guidelines (GUI-0102): The regulations (version anglaise, contre-vérification) | https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/good-manufacturing-practices/guidance-documents/pharmacovigilance-guidelines-0102/regulations.html |
| [BPV-S] | Santé Canada — GUI-0102 : Système de pharmacovigilance (procédures écrites, personnel, ententes, validation, plan de continuité) | https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/conformite-application-loi/bonnes-pratiques-fabrication/documents-orientation/lignes-directrices-pharmacovigilance-0102/systeme-pharmacovigilance.html |
| [RAD] | Règlement sur les aliments et drogues (C.R.C., ch. 870), art. C.01.016 à C.01.020 | https://laws-lois.justice.gc.ca/fra/reglements/C.R.C.,_ch._870/page-48.html |
| [P39] | Loi sur la protection des renseignements personnels dans le secteur privé (RLRQ, c. P-39.1), art. 3.1-3.8, 9.1, 10, 17, 18.3, 23, 27, 28 | https://www.legisquebec.gouv.qc.ca/fr/document/lc/P-39.1 |
| [RIC] | Règlement sur les incidents de confidentialité (RLRQ, c. A-2.1, r. 3.1), art. 1, 3-8 | https://www.legisquebec.gouv.qc.ca/fr/document/cr/A-2.1,%20r.%203.1 |
| [TI] | Loi concernant le cadre juridique des technologies de l'information (RLRQ, c. C-1.1), art. 5, 6, 12, 17-21, 39, 40, 46-47 | https://www.legisquebec.gouv.qc.ca/fr/document/lc/C-1.1 |
| [PICS] | PIC/S PI 041-1, Good Practices for Data Management and Integrity in Regulated GMP/GDP Environments (adopté le 1er juin 2021, en vigueur le 1er juillet 2021), §2.3, 7.4-7.7, 9.4-9.10 | https://picscheme.org/docview/4234 |
| [GAMP] | ISPE, « What You Need to Know About the GAMP® 5 Guide, 2nd Edition », Pharmaceutical Engineering, janv.-févr. 2023 (le guide lui-même est payant et n'a pas été ouvert) | https://ispe.org/pharmaceutical-engineering/january-february-2023/what-you-need-know-about-gampr-5-guide-2nd-edition |
| [LI] | Loi d'interprétation (L.R.C. 1985, ch. I-21), art. 26 et 27 | https://laws-lois.justice.gc.ca/fra/lois/i-21/page-2.html |
| [RSD] | Règlement sur les substances désignées (DORS/2025-242), art. 87 — **non ouvert pendant cette rédaction** ; repris de `/home/claude/revision.md` (B-24) | https://laws-lois.justice.gc.ca/fra/reglements/DORS-2025-242/page-8.html |
| [INT] | Documents internes : `CLAUDE.md`, `01_architecture.md`, `02_modele_donnees_commun.md`, `annexes/GABARIT_SPEC_MODULE.md`, `annexes/CONTEXTE_BIOMED.md` | `/home/claude/pv_guide/` |
