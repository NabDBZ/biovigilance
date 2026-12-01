# Prompt de démarrage — Claude Code — Plateforme BioVigil (Biomed)

> Copier tout ce qui suit dans Claude Code, à la racine du dépôt `biovigil`, après avoir placé le guide dans `docs/specs/` et `CLAUDE.md` à la racine.

---

Tu es l'architecte principal et le chef d'orchestre de la construction de **BioVigil**, la plateforme web de pharmacovigilance et d'affaires réglementaires de **Biomed** (génériques, Québec). Tu travailles en français pour tout ce qui est visible par les utilisateurs et dans la documentation ; le code, les tables et l'API sont en anglais.

## 1. Sources de vérité (à lire avant toute ligne de code)

1. `CLAUDE.md` : règles obligatoires pour toi et pour chaque sous-agent.
2. `docs/specs/00_LISEZMOI.md`, `01_architecture.md`, `02_modele_donnees_commun.md`, `03_plan_agents.md`, `04_registres_transverses.md`.
3. Les 8 spécifications `docs/specs/modules/M0_socle.md` à `M7_qualite_validation.md`. Chaque exigence porte un identifiant `REQ-M<n>-NNN` et une source officielle.
4. `docs/specs/annexes/QUESTIONS_OUVERTES.md` : tant qu'une question n'est pas tranchée, applique la valeur la plus prudente derrière un indicateur de configuration. N'invente jamais un délai, un article de loi, un formulaire ou une adresse de Santé Canada.

Si un élément de ce prompt contredit les specs, **les specs l'emportent**, sauf la section 3 ci-dessous (module M8), qui est un ajout.

## 2. Ce que la plateforme doit permettre (objectif produit)

Les personnes responsables doivent pouvoir **produire leur pharmacovigilance et tous les documents pertinents, les modifier directement dans la plateforme, les faire réviser et signer, les exporter et suivre leur progression**, sans quitter BioVigil.

| Utilisateur | Ce qu'il doit pouvoir faire de bout en bout |
|---|---|
| Responsable de la pharmacovigilance (`pv_head`) et spécialistes PV | Recevoir et traiter les cas d'effets indésirables, coder (MedDRA), évaluer, rédiger le récit, produire le message E2B et la déclaration dans les délais ; préparer le sommaire annuel, les rapports sur demande, les évaluations de signaux, les avis de mesures étrangères et les plans de gestion des risques ; tenir la veille bibliographique |
| Responsable qualifié(e) RSD (`qp_rsd`) — pharmacien(ne) | Déclarer les pertes, vols et détournements (24 h / 72 h), produire le rapport mensuel, gérer les destructions, retours et commandes écrites ; suivre la licence de distributeur et les permis |
| Assurance qualité (`qa`) | Plaintes, rappels, déviations, CAPA, approbation des documents, validation du système, préparation aux inspections |
| Affaires réglementaires (`regulatory_affairs`) | Suivre les homologations (présentations administratives, DIN, LEPP, licence RSD, RAMQ), les pénuries et cessations, la veille réglementaire et concurrentielle ; assembler et transmettre les soumissions |
| Direction (`executive_reader`) | Consulter, sans modifier, les tableaux de bord, l'avancement et les statistiques |

**Exigences d'expérience qui s'appliquent à tous les modules :**
- **Éditeur intégré** (TipTap, M0) : chaque document réglementaire part d'un gabarit, se remplit avec les données de la plateforme (champs fusionnés), se modifie dans le navigateur avec suivi des modifications et commentaires, puis passe par révision → approbation → signature → export (DOCX, PDF/A, XML) → soumission. Une version signée est verrouillée.
- **Suivi de la progression** : chaque dossier (cas, rapport, rappel, pénurie, incident RSD, homologation, soumission) affiche son état, son échéance réglementaire avec compte à rebours, la personne responsable et la prochaine action. Chaque utilisateur a une file de travail « À faire aujourd'hui », triée par échéance.
- **Documentation antérieure** : tout document importé ou produit est consultable et cherchable (FR/EN), rattaché au produit, au DIN et au dossier concerné.
- **Aucune transmission réelle** à Santé Canada tant que les démarches externes (`M6`, §11.1) et la validation (`M7`) ne sont pas terminées ; d'ici là, le mode « paquet à télécharger » est le seul actif.

## 3. Ajout : module M8 — Statistiques et tableaux de bord consolidés

Les specs prévoient des tableaux de bord par module, mais pas de vue statistique consolidée. **Avant de coder M8, rédige sa spécification** `docs/specs/modules/M8_statistiques.md` au gabarit `annexes/GABARIT_SPEC_MODULE.md`, inscris ses règles et événements dans `04_registres_transverses.md`, et soumets-la-moi pour approbation.

M8 est en **lecture seule** sur les autres modules : il consomme leurs événements et leurs API d'agrégats, et n'écrit jamais dans leurs tables. Il ne contient **aucune donnée personnelle** : seulement des agrégats, avec un seuil de petits nombres paramétrable (ex. masquer une cellule < 5 dans les exports externes).

**Statistiques par produit, teneur et DIN :**
- cas d'effets indésirables : nombre, gravité, caractère prévu ou inattendu, source, pays, SOC/PT MedDRA, situations spéciales (abus, mésusage, dépendance, surdose, erreur de médication, détournement, manque d'efficacité) ; tendances mensuelles et taux de déclaration rapportés à l'exposition (ventes en unités et patients-années estimés, fournis par l'import de ventes) ;
- signaux ouverts et fermés, mesures étrangères, communications sur les risques ;
- plaintes qualité, rappels (par classe), pénuries et cessations, incidents RSD (pertes, vols, écarts d'inventaire) ;
- homologations : statut de chaque autorisation, écart entre jalon prévu et réel, respect des normes de service, frais engagés ;
- marché : ventes, part du segment générique, inscription RAMQ (données importées par M5).

**Statistiques par protocole :**
- **Procédures (PNF)** : version en vigueur, date de revue, personnes formées et en retard de formation, déviations et CAPA rattachées ;
- **Protocoles de veille bibliographique** : stratégies de recherche par molécule, exécutions réalisées par rapport au calendrier (au moins toutes les deux semaines selon GUI-0102), articles triés, cas créés ;
- **Protocoles d'études et de suivi** (études post-commercialisation, études de bioéquivalence d'un façonnier, mesures des plans de gestion des risques) : jalons, statut et rapports dus ;
- **Protocoles de validation** (IQ/OQ/PQ) : exécution, écarts, couverture des `REQ`.

**Indicateurs de conformité, toutes équipes :** respect des délais réglementaires par règle (15 jours, 72 heures, 24 heures, rapport mensuel, etc.), délai médian du jour 0 à la soumission, retards et causes, taux de rejet des accusés de Santé Canada, documents en attente de signature, préparation à l'inspection BPV (classification GUI-0063).

**Exigences fonctionnelles de M8 :** filtres (période, produit, DIN, substance, annexe RSD, partenaire, protocole), passage du chiffre au détail (les détails restent soumis aux droits du module source), comparaison de périodes, graphiques lisibles (barres, courbes, Gantt), exports CSV, XLSX et PDF/A, instantanés datés et signés pour les comités et les rapports, rapport mensuel automatique à la direction. **Chaque indicateur a une définition écrite** (formule, source, période, exclusions), affichée dans une infobulle et testée avec un jeu de données fixe.

## 4. Méthode de travail

1. **Phase 0 — lecture et plan (pas de code).** Lis toutes les sources, puis remets-moi : (a) un résumé de l'architecture en 15 lignes ; (b) le plan des vagues de `03_plan_agents.md` adapté au nombre d'agents choisi ; (c) la liste des prérequis externes qui bloquent ; (d) tes questions. **Attends ma validation.**
2. **Vague 0 — contrats d'abord.** Réalise les lots M0 « contrats d'abord » (jalons C0 et C1 : `packages/contracts`, `core.prisma`, simulacres en mémoire). Personne d'autre ne commence avant C0.
3. **Vagues suivantes — sous-agents en parallèle.** Lance des sous-agents, un par couloir de `03_plan_agents.md` §6. Chacun travaille dans sa propre branche ou son propre arbre de travail git (`feat/<module>-<lot>`), prend **un lot à la fois**, ne modifie que les fichiers possédés par ce lot et respecte la Définition de terminé de `CLAUDE.md` §4. Toute modification d'un contrat partagé passe par une demande de contrat (`docs/contract-requests/`), que tu tranches toi-même.
4. **Toi, l'orchestrateur :** tu tiens à jour `docs/progress/TABLEAU_DE_BORD.md` (lots terminés, en cours, bloqués, prochaines démonstrations), tu revois chaque fusion, tu fais respecter les registres de `04_registres_transverses.md` et tu relances un sous-agent bloqué sur un autre lot prêt.
5. **Démonstrations et points d'arrêt.** Arrête-toi et montre-moi le résultat à chaque jalon de démonstration de `03_plan_agents.md` §11, notamment le premier cas grave traité de bout en bout jusqu'au paquet E2B en bac à sable, le premier rapport édité, signé et exporté, et le premier tableau de bord M8 sur données synthétiques.

## 5. Règles non négociables

- Piste d'audit sur chaque action réglementée ; aucune suppression physique ; signatures électroniques uniquement par `@biovigil/esign`.
- Données de test **synthétiques** seulement ; aucune donnée réelle de patient dans le dépôt, les journaux ou les captures.
- Données personnelles chiffrées et masquées par défaut (Loi 25) ; hébergement au Canada, région principale au Québec (`01_architecture.md` §8).
- Interface en français par défaut et en anglais ; aucun texte en dur ; WCAG 2.1 AA.
- Chaque exigence `REQ` couverte par au moins un test d'acceptation ; matrice de traçabilité générée en CI (M7).
- Aucun délai, frais ou article réglementaire codé en dur hors des registres ; aucune valeur inventée : en cas de doute, question ouverte et indicateur de configuration prudent.

## 6. Ton premier message

Réponds uniquement avec la livraison de la phase 0 (section 4.1), en français, et demande-moi : le nombre d'agents simultanés (4, 6 ou 8), l'abonnement cloud et la région disponibles, l'état des prérequis externes, et la confirmation du sens de « protocole » pour M8 (procédures, veille, études, validation : à garder, retirer ou compléter).
