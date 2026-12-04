# Guide utilisateur de BioVigil

_Livret pas à pas, pour une personne qui n'est pas à l'aise avec l'informatique. Version de
l'application : `1.0.0-rc.1`. English version: [User Guide](../en/USER_GUIDE.md)._

> **À lire d'abord.** Toutes les captures de ce livret montrent des **données synthétiques** (comptes
> « Utilisateur fictif », produits `Bio-…`, DIN fictifs). L'application de démonstration n'envoie
> **rien** à Santé Canada : les envois vont vers un simulateur. Certaines fonctions (PubMed, courriel,
> canaux réels) sont volontairement désactivées en développement.

## Table des matières

1. [Se connecter](#1-se-connecter)
2. [Découvrir l'écran](#2-découvrir-lécran)
3. [Mes tâches et mes échéances](#3-mes-tâches-et-mes-échéances)
4. [Les documents : créer, rédiger, faire réviser, signer](#4-les-documents--créer-rédiger-faire-réviser-signer)
5. [Cas individuels d'effets indésirables (M1)](#5-cas-individuels-deffets-indésirables-m1)
6. [Rapports périodiques et signaux (M2)](#6-rapports-périodiques-et-signaux-m2)
   - [6.5 Assistant de rédaction IA du rapport annuel (RSA)](#65-assistant-de-rédaction-ia-du-rapport-annuel-rsa)
7. [Veille bibliographique (M3)](#7-veille-bibliographique-m3)
8. [Rappels, pénuries et substances désignées (M4)](#8-rappels-pénuries-et-substances-désignées-m4)
9. [Homologations (M5)](#9-homologations-m5)
10. [Soumissions (M6)](#10-soumissions-m6)
11. [Qualité et conformité (M7)](#11-qualité-et-conformité-m7)
12. [Statistiques (M8)](#12-statistiques-m8)
13. [Confidentialité](#13-confidentialité)
14. [Piste d'audit et espace inspecteur](#14-piste-daudit-et-espace-inspecteur)
15. [Administration](#15-administration)
16. [Glossaire](#16-glossaire)
17. [Questions fréquentes](#17-questions-fréquentes)

---

## 1. Se connecter

BioVigil n'a **pas de mot de passe propre**. Vous vous connectez avec votre compte d'entreprise
(Microsoft Entra ID, avec double authentification). En démonstration, un faux fournisseur
d'identité vous laisse choisir un compte fictif.

1. Ouvrez l'adresse de BioVigil (en démonstration : `http://localhost:3000/fr`). Vous voyez l'accueil
   sans session : en haut à droite, le bouton **Se connecter**.

   ![Accueil avant la connexion](../captures/fr/01-accueil-deconnecte.png)

2. Cliquez sur **Se connecter**. Vous êtes envoyé chez le fournisseur d'identité de l'entreprise.
   En démonstration, il liste des comptes fictifs, un par rôle : cliquez sur celui qui correspond à
   la tâche (par exemple `pv_specialist`). La double authentification (MFA) est simulée.

   ![Choix d'un compte fictif chez le fournisseur d'identité de développement](../captures/fr/02-choix-compte.png)

3. Vous revenez sur l'**accueil** de BioVigil, connecté.

   ![Accueil après la connexion](../captures/fr/03-accueil.png)

**Se déconnecter ou changer de compte** : menu utilisateur (en haut à droite) puis **Se déconnecter**.

**Réauthentification pour signer.** Pour signer un document, BioVigil vous renvoie chez le
fournisseur d'identité, où vous prouvez de nouveau qui vous êtes (connexion et MFA), puis vous ramène à
la page de signature. Sans cette étape, aucune signature n'est possible. Voir
[le chapitre 4](#4-les-documents--créer-rédiger-faire-réviser-signer).

**Session expirée.** Si l'écran « session expirée » apparaît, cliquez sur **Se reconnecter**.

---

## 2. Découvrir l'écran

L'écran a quatre zones : l'**en-tête** en haut, la **barre latérale** à gauche, le **fil d'Ariane**
au-dessus du contenu et la **zone de contenu**.

### 2.1 L'en-tête

![En-tête : recherche, langue, menu utilisateur](../captures/fr/04-en-tete.png)

De gauche à droite :

- **Logo BioVigil** : cliquez pour revenir à l'accueil.
- **Recherche (Ctrl+K)** : voir ci-dessous.
- **FR / EN** : change la langue de l'interface (français par défaut). Le choix s'applique à toute
  l'application ; vos données ne changent pas. Les documents réglementaires sortent dans la langue
  choisie pour chacun.
- **Menu utilisateur** : votre nom, vos rôles, **Mon profil**, **Préférences** et **Se déconnecter**.

**La recherche rapide.** Tapez `Ctrl+K` (ou cliquez dans la barre), puis quelques lettres : les
résultats s'affichent sous la barre. Pour une recherche complète (filtres, DIN, recherches
sauvegardées), utilisez l'entrée **Recherche** de la barre latérale (§3.4).

![Recherche globale](../captures/fr/05-recherche-globale.png)

**Le menu utilisateur.**

![Menu utilisateur ouvert](../captures/fr/06-menu-utilisateur.png)

Il indique **votre rôle** (par exemple « Spécialiste en pharmacovigilance ») : c'est lui qui décide de
ce que vous voyez. Le rôle de base « Employé(e) » est donné à tout le monde.

### 2.2 La barre latérale

La barre latérale verte est organisée en **trois groupes**. **Une entrée n'apparaît que si votre rôle y
donne accès** : c'est normal que votre voisin voie plus de choses que vous. Le bouton **Réduire le
menu** (en bas) la rétrécit ; sur téléphone, elle s'ouvre par le bouton de menu.

![Barre latérale d'une personne en pharmacovigilance](../captures/fr/08-barre-laterale.png)

#### Groupe « Mon travail »

| Entrée | À quoi elle sert | Qui y a accès |
| --- | --- | --- |
| **Accueil** | Tableau de bord personnel « Que dois-je faire maintenant ? » | Tous |
| **Mes tâches** | Vos tâches et celles de vos rôles, triées par échéance | Tous |
| **Échéances** | Toutes les échéances réglementaires calculées | Tous, sauf le responsable de la protection des renseignements personnels |
| **Documents** | Bibliothèque documentaire : créer, rédiger, réviser, signer | Responsable PV, spécialiste PV, évaluateur médical, personne qualifiée RSD, AQ, affaires réglementaires, inspecteur, administrateur système |
| **Recherche** | Recherche plein texte dans la documentation et les dossiers | Les mêmes rôles que Documents, sauf l'administrateur système |
| **Reprise de l'historique** | Import de la documentation antérieure (lots, revue humaine) | Responsable PV, personne qualifiée RSD, AQ, affaires réglementaires |
| **Listes de référence** | Produits, teneurs et DIN, substances, organisations, partenaires, personnes, autorisations | Rôles métier, administrateur système et lecture de direction |
| **Confidentialité** | Qui est le responsable de la protection des renseignements personnels et comment s'adresser à lui | Tous |

#### Groupe « Dossiers réglementaires » (un module par entrée)

| Entrée | Module | Qui y a accès |
| --- | --- | --- |
| **Cas individuels (ICSR)** | M1 | Responsable PV, spécialiste PV, évaluateur médical, AQ, affaires réglementaires, inspecteur |
| **Rapports et signaux** | M2 | Rôles métier (dont la personne qualifiée RSD et l'inspecteur) et administrateur système |
| **Veille bibliographique** | M3 | Responsable PV, spécialiste PV, évaluateur médical, AQ, inspecteur, administrateur système |
| **Rappels, pénuries et RSD** | M4 | Rôles métier (responsable PV, spécialiste PV, personne qualifiée RSD, AQ, affaires réglementaires, évaluateur médical, inspecteur) |
| **Homologations** | M5 | Rôles métier, administrateur système et lecture de direction |
| **Soumissions** | M6 | Tous les rôles métier, inspecteur et administrateur système |
| **Qualité et conformité** | M7 | Rôles métier, administrateur système et responsable de la protection des renseignements personnels |
| **Statistiques** | M8 | Rôles métier, lecture de direction, inspecteur et responsable de la protection des renseignements personnels |

#### Groupe « Contrôle et administration »

Ce groupe n'apparaît que pour les rôles qui y ont accès.

![Barre latérale d'une personne en assurance qualité, avec le groupe Contrôle et administration](../captures/fr/09-barre-laterale-qualite.png)

| Entrée | À quoi elle sert | Qui y a accès |
| --- | --- | --- |
| **Piste d'audit** | Chercher dans le journal infalsifiable, vérifier la chaîne, exporter | Responsable PV, AQ, inspecteur |
| **Espace inspecteur** | Ouvrir une session pour un inspecteur de Santé Canada (accès en lecture seule limité dans le temps) | Responsable PV, personne qualifiée RSD, AQ |
| **Utilisateurs et rôles** | Comptes, rôles, validité, rapport des personnes autorisées | Administrateur système |
| **Paramètres et indicateurs** | Paramètres et « flags » : proposition, approbation par une seconde personne | Administrateur système (propose) ; responsable PV, personne qualifiée RSD, AQ (approuvent) |
| **Gabarits** | Catalogue des gabarits de documents et leurs plans de signature | Responsable PV, personne qualifiée RSD, AQ, affaires réglementaires |
| **Conservation** | Règles de conservation, gels juridiques, demandes de destruction | Responsable PV, personne qualifiée RSD, AQ, affaires réglementaires |
| **Système** | Inventaire de l'installation : versions, migrations, empreinte de configuration | Administrateur système, AQ, inspecteur |

### 2.3 Le fil d'Ariane

Au-dessus du contenu, une ligne comme **Accueil › Documents › Détail** indique où vous êtes. Chaque
mot est cliquable pour remonter d'un niveau.

![Fil d'Ariane sur la fiche d'un document](../captures/fr/17-document-en-revue.png)

### 2.4 L'accueil : « Que dois-je faire maintenant ? »

![Accueil d'une personne qui a des signatures à faire](../captures/fr/24-accueil-a-signer.png)

1. **Quatre compteurs** : **En retard** (à traiter en premier), **Aujourd'hui** (à terminer avant ce
   soir), **Cette semaine** (7 prochains jours) et **Tâches du jour** (assignées à vous ou à votre
   équipe). Cliquez sur un compteur pour ouvrir la liste.
2. Le bouton **Ouvrir mes tâches** va à la file de travail.
3. **Par où commencer** : vos échéances ouvertes en trois colonnes (en retard, aujourd'hui, cette
   semaine), de la plus urgente à la moins urgente.
4. Plus bas : **À signer** (documents qui attendent votre signature), **notifications**, **documents
   récents** et, pour l'assurance qualité, les **indicateurs AQ**. Certains rôles voient aussi des
   **Accès rapides** (voir mes tâches, traiter un effet indésirable, réviser et signer, trouver un
   dossier).

Les heures s'affichent toujours en **heure de l'Est (HE)**.

---

## 3. Mes tâches et mes échéances

### 3.1 Mes tâches

1. Menu **Mes tâches**. L'écran « File de travail » a trois vues : **Mes tâches**, **Files de mes
   rôles** et **En retard**.
2. Filtrez par **Module** (Socle, M1 à M8) et par **Priorité** (basse à critique).
3. Ouvrez une tâche pour aller au dossier concerné.

![Mes tâches](../captures/fr/10-taches.png)

La vue **Files de mes rôles** montre ce qui attend l'ensemble des personnes ayant votre rôle (par
exemple, toutes les signatures d'AQ).

![Files de mes rôles](../captures/fr/25-taches-files-roles.png)

### 3.2 Les échéances

1. Menu **Échéances**.
2. Filtrez par **État** : ouverte, respectée, manquée, dispensée, remplacée.
3. Le tableau donne l'échéance (avec un compte à rebours comme « J-1 »), la **règle** qui l'a
   produite, l'entité, le **jour 0**, l'état et le **niveau d'escalade**.

![Échéances](../captures/fr/11-echeances.png)

> **Comment l'échéance est-elle calculée ?** Le « jour 0 » ne compte pas ; une échéance en jours se
> termine à la fin de la journée, heure de l'Est ; une échéance en heures se calcule à la minute. Les
> jours ouvrables sont comptés en jours civils tant que la règle n'a pas été approuvée (valeur
> prudente). Personne ne peut modifier l'échéance à la main : une dérogation passe par une signature
> du responsable PV ou de l'AQ.

### 3.3 Les notifications

L'écran **Notifications** (lien « Ouvrir la boîte de réception » du bloc Notifications de l'accueil) offre une boîte de réception interne, bouton **Tout
marquer comme lu** et **préférences** par type de notification (immédiate ou résumé quotidien). Le
courriel est désactivé en développement : les notifications restent dans BioVigil.

![Notifications](../captures/fr/12-notifications.png)

### 3.4 La recherche complète

1. Menu **Recherche**. Saisissez des termes : guillemets pour une expression exacte, `OR` pour une
   alternative, `-` pour exclure.
2. Affinez avec les **filtres** à gauche (type, état, module, langue) ou par **DIN** (8 chiffres).
3. **Enregistrez** une recherche utile (vous pouvez la partager avec vos collègues).

La recherche ignore les accents et ne montre que ce que votre rôle peut lire.

![Résultats de recherche](../captures/fr/23-recherche.png)

---

## 4. Les documents : créer, rédiger, faire réviser, signer

**Qui ?** Rôles qui voient **Documents** : voir le tableau du §2.2. Créer et rédiger : responsable PV
et spécialiste PV, entre autres. **Signer** : seulement la personne désignée à l'étape du plan de
signatures (pour une SOP : la **revue** par l'AQ, puis l'**approbation** par le responsable PV).

Un document passe par les états **Brouillon → En révision → Approuvé → Signé** (puis Soumis,
Remplacé ou Obsolète). Une version signée est **verrouillée** : pour la changer, on crée une nouvelle
version.

### 4.1 Créer un document

1. Menu **Documents**. La bibliothèque liste les documents avec leur numéro (par exemple
   `BIO-SOP-PV-006`), titre, type, état, version et langue. Filtrez par type, état, langue, produit
   ou DIN.

   ![Bibliothèque documentaire](../captures/fr/13-documents-liste.png)

2. Cliquez sur **Nouveau document**.
3. Choisissez le **point de départ** : _À partir d'un gabarit_ (SOP, note interne, lettre à une
   autorité…) ou _Document vide_.
4. Renseignez le **titre**, le **type**, la **langue**, la **confidentialité**, le produit (facultatif)
   et le **code du plan de classement** (par exemple `PV-03-02` pour une SOP de pharmacovigilance : il
   détermine la durée de conservation).
5. Vérifiez le **plan de signatures** (étape 1 : _Revue_ par _Assurance qualité_, puis étape 2 :
   _Approbation_ par _Responsable de la pharmacovigilance_).
6. Enregistrez : le document est créé à l'état **Brouillon**.

![Nouveau document](../captures/fr/14-document-nouveau.png)

### 4.2 Rédiger

1. Depuis la fiche, cliquez sur **Modifier le brouillon**. L'éditeur s'ouvre.
2. Écrivez dans la zone de texte. La barre d'outils donne le gras, l'italique, les titres, les listes,
   les tableaux et les **champs fusionnés** (valeurs tirées automatiquement du dossier).
3. Cliquez sur **Enregistrer** : « Enregistré (révision N) » confirme la sauvegarde. Chaque
   enregistrement est une révision conservée.
4. Le **mode suivi** permet de proposer des modifications ; la section **Suggestions** les liste.

![Éditeur de documents](../captures/fr/15-editeur.png)

### 4.3 Soumettre en revue

1. Dans l'éditeur, cliquez sur **Soumettre en revue**.
2. Une fenêtre rappelle que **le contenu sera figé** et montre les étapes de signature à venir.
   Vérifiez-les, puis cliquez sur **Confirmer la soumission**.
3. Le document passe à **En révision**. Une échéance de **3 jours civils** est créée pour chaque
   étape de signature, et une tâche apparaît chez la personne désignée.

![Soumettre en revue](../captures/fr/16-soumettre-en-revue.png)

La fiche du document montre le **suivi de la progression**, les **métadonnées**, les **versions**
(avec leur hachage SHA-256) et le **plan de signature**.

![Fiche d'un document en révision](../captures/fr/17-document-en-revue.png)

### 4.4 Signer électroniquement

La personne désignée (ici l'AQ) reçoit une tâche et voit le document sous **À signer** à l'accueil.

1. Ouvrez la fiche du document, puis cliquez sur **Signer : Revue** (le texte du bouton reprend la
   signification de la signature).
2. La page **Signature électronique** montre ce que vous signez : la **signification**, l'**énoncé**,
   votre **nom imprimé**, le document et la version, et le **hachage SHA-256** qui lie la signature de
   façon indissociable à cette version. Lisez-le.

   ![Page de signature](../captures/fr/19-signature-reauth.png)

3. Cliquez sur **Se réauthentifier et signer**. Vous êtes redirigé chez le fournisseur d'identité
   pour vous reconnecter (connexion et MFA).

   ![Réauthentification chez le fournisseur d'identité](../captures/fr/20-reauth-fournisseur.png)

4. Vous revenez sur BioVigil : « Signature « Revue » apposée. », avec votre nom, la date et l'heure
   et le hachage signé.

   ![Signature apposée](../captures/fr/21-signature-apposee.png)

   > **Défaut connu.** Dans cette version, la page de retour de la réauthentification s'affiche
   > toujours en français, même si vous avez commencé en anglais. La signature est bien appliquée.

5. La personne suivante (ici le responsable PV) signe l'**approbation** de la même manière.
   **Une personne ne peut pas signer deux fois la même version.** Pour **refuser** de signer,
   utilisez « Refuser de signer » en bas de la page de signature et indiquez le motif : le document
   revient à Brouillon et ses signatures sont invalidées.

### 4.5 La version signée et le PDF/A

Après la dernière signature, la version devient **Approuvé**, puis un rendu **PDF/A** (format
d'archivage) est produit et la version passe à **Signé**. Elle est **verrouillée** et conservée dans un
stockage à écriture unique (WORM) avec son PDF/A.

![Document signé](../captures/fr/22-document-signe.png)

- **Afficher le contenu** ouvre la version signée.
- La fiche affiche le message « Version signée et verrouillée… elle ne peut plus être modifiée. Pour la
  changer, créez une nouvelle version. »
- Le tableau **Signatures** liste chaque signataire, la signification, la date et le hachage signé.

---

## 5. Cas individuels d'effets indésirables (M1)

**À quoi ça sert.** Recevoir, valider, trier, coder, évaluer et transmettre chaque déclaration d'effet
indésirable (ICSR) lié à un produit Biomed.
**Qui ?** Responsable PV, spécialiste PV, évaluateur médical, AQ, affaires réglementaires et
inspecteur (lecture) ; **tout employé** peut déclarer un effet indésirable.
**Menu** : **Cas individuels (ICSR)**. La barre d'onglets du module : **Réception**, **Cas**,
**Accusés**, **Littérature**, **Doublons**, **Imports**, **Concédants**, **Exports**, **Tableau de bord**,
**Paramètres**, **Mode dégradé**.

### 5.1 Réception d'une déclaration

> Règle d'or : **déclarez sans délai**, sans chercher à évaluer. L'horloge réglementaire démarre à la
> **date et l'heure de connaissance** (le « jour 0 »), quand Biomed ou son partenaire apprend l'effet.

1. Onglet **Réception** (ou bouton **Enregistrer une déclaration**).
2. Renseignez la **date et l'heure de connaissance**.
3. Remplissez les **quatre critères minimaux** : **déclarant identifiable** (nom ou fonction,
   qualification), **patient identifiable** (initiales, âge, sexe), **produit suspect** et **effet
   indésirable**.
4. Cliquez sur **Transmettre à la pharmacovigilance**. Vous recevez un numéro (par exemple
   `BIO-ICSR-2026-000002`).

![Formulaire de réception](../captures/fr/32-reception.png)

Les renseignements sur le patient sont des **renseignements personnels** : ils sont chiffrés,
**masqués par défaut** à l'écran et jamais écrits dans les journaux.

### 5.2 La liste des cas

Onglet **Cas** : chaque ligne donne le numéro, l'**état**, la **gravité**, l'**échéance** (compte à
rebours), le responsable et la **prochaine action**.

![Liste des cas](../captures/fr/30-cas-liste.png)

### 5.3 Évaluer un cas

Cliquez sur **Ouvrir**. Le haut de la fiche montre la progression en sept étapes : **Saisie → Codage →
Triage → Revue médicale → Approbation → Envoi → Accusé**, la **prochaine action** et l'**échéance**.

![Fiche d'un cas](../captures/fr/31-cas-detail.png)

Dans les onglets de la fiche :

1. **Général** : numéro, jour 0, version MedDRA, déclarant, patient (masqué), produits, effets.
   Complétez la saisie (**Compléter la saisie**).
2. **Codage MedDRA** : choisissez les termes MedDRA (fictifs en développement) puis **Coder avec
   MedDRA**.
3. **Triage** : la gravité est **toujours** indiquée par le déclarant ou l'évaluation, jamais
   déduite. **Confirmer le triage** programme les échéances de déclaration (par exemple 15 jours pour
   un effet grave).

   ![Onglet Triage](../captures/fr/37-cas-onglet-triage.png)

4. **Récit** et **Causalité** : rédigez le récit et évaluez le lien de causalité.
5. **Revue et signature** : l'évaluateur médical **signe la revue**, puis le responsable PV **signe
   l'approbation** (réauthentification, comme au §4.4).

   ![Onglet Revue et signature](../captures/fr/38-cas-onglet-revue.png)

### 5.4 Échéance et transmission en bac à sable

1. Onglet **Envoi E2B** : **Générer le message E2B** produit le message ICH E2B(R3), validé contre le
   schéma (XSD de test du bac à sable) et les règles métier.

   ![Onglet Envoi E2B](../captures/fr/39-cas-onglet-e2b.png)

2. Le cas passe à **À soumettre** puis, par M6 (§10), à **Soumis**. En développement, la transmission
   va vers un **simulateur local** (« bac à sable ») : rien n'est envoyé à Santé Canada.
3. L'onglet **Accusés** (menu du module) suit les accusés de réception : **Accusé reçu** ferme la
   boucle ; **Soumission rejetée** demande de corriger et de soumettre de nouveau.

### 5.5 Autres écrans de M1

| Onglet | À quoi il sert |
| --- | --- |
| **Accusés** | Suivi des accusés de réception des messages E2B |
| **Littérature** | Cas transmis par la veille bibliographique (M3) ; jour 0 = date où l'article est connu |
| **Doublons** | Candidats doublons détectés par score, sans afficher de renseignement personnel ; une fusion exige deux personnes dont un évaluateur médical |
| **Imports** | Import d'un fichier E2B (R2 ou R3) ou d'un formulaire CIOMS I reçu d'un partenaire |
| **Concédants** | Ententes, échanges de cas et réconciliation avec les partenaires ; aucun cas hors Québec sans autorisation de transfert |
| **Exports** | Listes linéaires (CSV ou PDF/A) pour le sommaire annuel : numéros de cas et codes MedDRA seulement ; export audité |
| **Tableau de bord** | Respect des 15 jours par groupe, retards par cause, volume par canal |
| **Paramètres** | Indicateurs de configuration, en lecture seule |
| **Mode dégradé** | Procédure papier (CIOMS I) quand BioVigil est indisponible ; la date réelle de réception est conservée |

![Tableau de bord de conformité de M1](../captures/fr/33-cas-tableau-de-bord.png)

![Exports](../captures/fr/34-cas-exports.png)

![Mode dégradé](../captures/fr/35-cas-mode-degrade.png)

![Concédants et partenaires](../captures/fr/36-cas-concedants.png)

---

## 6. Rapports périodiques et signaux (M2)

**À quoi ça sert.** Planifier et rédiger les **rapports de synthèse annuels (RSA)** et les **RSSP**,
gérer les demandes de Santé Canada, détecter et valider les **signaux**, suivre les **plans de gestion
des risques** (PGR), les communications sur les risques et les **mesures étrangères**.
**Qui ?** Rôles métier et administrateur système. Rédaction et compilation : spécialiste PV ; revue :
évaluateur médical et PSQ ; approbation : responsable PV.
**Menu** : **Rapports et signaux**.

### 6.1 Le tableau de bord

1. Menu **Rapports et signaux**.
2. **Compteurs** : rapports ouverts, demandes de Santé Canada, signaux ouverts, mesures étrangères
   (72 h), avis de changement important, engagements de PGR en retard, communications en cours,
   échéances dépassées.
3. **Dossiers ouverts** : par exemple un signal avec sa **prochaine action** (« Validation du signal »)
   et son compte à rebours.
4. **Indicateurs de la période** : RSA finalisés dans les délais, délai médian avant l'avis de mesure
   étrangère, signaux validés dans les délais, etc.

![Tableau de bord de M2](../captures/fr/40-m2-tableau-de-bord.png)

### 6.2 Un rapport, étape par étape

États d'un rapport : **Planifié → Données gelées → Compilé → En rédaction → En revue → Final →
Soumission en attente → Soumis → Accusé reçu**.

1. Les cas, la littérature et les données d'exposition sont **compilés** automatiquement (les
   données gelées fixent le périmètre).
2. Le spécialiste PV **rédige** le rapport dans l’éditeur (chapitre 4), au besoin à partir d’un brouillon de l’assistant IA (§6.5).
3. L'évaluateur médical et le PSQ **signent la revue**, le responsable PV **signe l'approbation**
   (chapitre 4.4). Après le rendu PDF/A, le rapport est **Final**.
4. Un RSA n'est déposé à Santé Canada que **sur demande** ; le dépôt passe par M6 (§10).

### 6.3 Signaux

Un signal naît **Détecté**, passe **En validation** (le PSQ vérifie s'il est déjà connu), puis
**Validé** ou **Non validé**, et est **évalué** avant des actions. Un avis de mesure étrangère a une
échéance de **72 heures**.

### 6.4 Veille des autorités étrangères et paquet d'inspection

- **Veille étrangère** : liste des 22 autorités de la liste de Santé Canada (13 saisies dans cette version), méthode (revue manuelle),
  dernière exécution et prochaine échéance. Dans cette version, la revue est manuelle avec preuve.
- **Paquet d'inspection** : rassemble ce qu'un inspecteur demande sur les rapports et signaux
  (accessible à l'AQ).

![Veille des autorités étrangères](../captures/fr/41-m2-veille-etrangere.png)

![Paquet d'inspection](../captures/fr/42-m2-paquet-inspection.png)

### 6.5 Assistant de rédaction IA du rapport annuel (RSA)

**À quoi ça sert.** L'assistant prépare un **premier brouillon** de certaines sections d'un RSA au
format de Santé Canada, à partir des **seules sources que vous cochez** : la monographie du produit,
les résumés d'articles retenus par la veille bibliographique (M3), les avis de Santé Canada et les
chiffres de la **compilation** du rapport. Chaque phrase proposée renvoie à un **extrait exact**
d'une source, que vous pouvez ouvrir. Rien n'est écrit dans le rapport sans votre accord : le
brouillon arrive sous forme de **suggestions** à accepter ou refuser.

**Qui ?**

| Action | Rôles |
| --- | --- |
| Préparer un brouillon, régénérer une section | Spécialiste PV, évaluateur médical, responsable PV |
| Relire (« En relecture », « Relue »), ouvrir les citations | Spécialiste PV, évaluateur médical, responsable PV |
| Faire la QA (« QA faite ») | AQ, évaluateur médical, responsable PV — **jamais la personne qui a relu** |
| Consulter le panneau | Les rôles ci-dessus |

**Menu** : **Rapports et signaux**, puis le rapport (RSA au format `hc_asr`). Le panneau **Rédaction
avec l'assistant** n'apparaît que si l'assistant est **activé** par l'AQ (indicateur
`m2.ai.asr_drafting.enabled`, désactivé par défaut). Le rapport doit être **compilé** ou **en
rédaction**.

> **Démonstration.** Les captures montrent le RSA fictif `BIO-ASR-2026-9001` du produit fictif
> « Velquorastat », créé par `pnpm dev:all`. L'assistant y est activé **localement** avec un
> fournisseur factice : **aucun modèle de langage n'est appelé**. Le vrai modèle, auto-hébergé, ne
> sera branché qu'après sa qualification (voir `docs/validation/ia/`).

![Panneau de l'assistant sur la fiche du rapport](../captures/fr/130-ia-assistant.png)

#### Étape 1 — Préparer un brouillon

1. Ouvrez le rapport. Dans **Rédaction avec l'assistant**, cliquez sur **Préparer un brouillon avec
   l'assistant**.
2. Une fenêtre **Vérifier les sources que l'assistant va lire** s'ouvre (étape 2).

#### Étape 2 — Choisir les sources

1. La liste montre chaque source proposée et son type (monographie, résumé d'article, avis de Santé
   Canada).
2. **Décochez** toute source qui ne doit pas servir (par exemple un avis de rappel sans lien avec
   l'innocuité). Le compteur indique combien de sources seront lues.
3. Cliquez sur **Lancer la rédaction**. Seuls les extraits des sources cochées sont envoyés ; aucune
   donnée de patient, aucun cas individuel ni aucun nom de personne n'est envoyé.

![Choix des sources : l'avis de rappel est décoché](../captures/fr/131-ia-choix-sources.png)

#### Étape 3 — Suivre la progression

1. L'état passe de **En attente de démarrage** à **Rédaction en cours**, puis à **Brouillon prêt :
   relisez les suggestions dans l'éditeur**. Vous pouvez quitter la page : une tâche de relecture
   vous est créée quand le brouillon est prêt.
2. Chaque section est **rédigée**, ou marquée **à rédiger manuellement** (sources insuffisantes, ou
   trop de phrases rejetées par la vérification automatique), avec le motif.

![Rédaction en cours](../captures/fr/132-ia-progression.png)

![Brouillon prêt : sections au statut « Brouillon IA »](../captures/fr/133-ia-brouillon-pret.png)

#### Étape 4 — Relire et accepter les suggestions

1. Choisissez une section dans **Sections rédigées par l'assistant**. Le parcours d'une section est :
   **Brouillon IA → En relecture → Relue → QA faite**.
2. Le panneau de la section indique le nombre de **suggestions** à traiter et de **citations
   ouvertes**, la liste des **sources citées** et la **liste de contrôle QA**.
3. Cliquez sur **Ouvrir l'éditeur**. Le panneau **Suggestions** montre chaque proposition de
   l'« Assistant IA » : **Accepter** ou **Refuser**. Corrigez librement le texte accepté.
4. Les mentions **[À JUSTIFIER]** signalent une donnée absente : complétez-les ou justifiez-les.

![Section 6.5 : suggestions, sources citées et liste de contrôle](../captures/fr/134-ia-section.png)

![Éditeur : suggestions de l'assistant à accepter ou refuser](../captures/fr/137-ia-editeur-suggestions.png)

#### Étape 5 — Ouvrir une citation dans la visionneuse

1. Dans **Sources citées**, cliquez sur une citation, par exemple **[MP §Special Populations]**
   (MP = monographie de produit).
2. La visionneuse affiche la source **à la bonne page** et **surligne l'extrait**. En haut : le
   **fil de section** (ex. « PART I › WARNINGS AND PRECAUTIONS › Special Populations, p. 6 ») et
   l'**intégrité** :
   - **Extrait vérifié** : l'extrait est identique à la source enregistrée au moment de la rédaction ;
   - **Source modifiée depuis la rédaction** : le passage ne correspond plus à celui qui a été cité ;
     relisez la phrase et sa source avant de l’accepter.
3. Chaque ouverture est enregistrée : la QA vérifie que **toutes** les citations ont été ouvertes
   par la personne qui relit.

![Visionneuse : page de la monographie, extrait surligné, intégrité](../captures/fr/135-ia-visionneuse.png)

#### Étape 6 — Régénérer une section (au besoin)

1. Dans la section, cliquez sur **Régénérer cette section**.
2. Écrivez une **consigne** courte (« plus court », « préciser l'article 2 »). N'écrivez **aucune
   donnée de patient**.
3. Cliquez sur **Régénérer**. Les nouvelles suggestions remplacent les précédentes et la section
   **revient à « Brouillon IA »** : la relecture et la QA sont à refaire.

![Régénérer une section avec une consigne](../captures/fr/136-ia-regenerer.png)

#### Étape 7 — Marquer « Relue »

1. Quand toutes les suggestions de la section sont acceptées ou refusées, cliquez sur **Commencer la
   relecture** (facultatif), puis **Marquer comme relue**.
2. Le bouton est refusé tant qu'une suggestion reste dans la section.

![Section relue](../captures/fr/138-ia-relue.png)

#### Étape 8 — Faire la QA (« QA faite »)

1. Une **autre personne** (AQ, évaluateur médical ou responsable PV) ouvre la section relue. La
   personne qui a relu ne peut pas faire la QA de la même section.
2. La **liste de contrôle** comporte des points **vérifiés automatiquement** (chiffres identiques à
   l'instantané de compilation, toutes les citations ouvertes, plus aucune mention « [À JUSTIFIER] »)
   et des points **à vérifier** (cohérence avec la monographie, langue et terminologie). Les points
   automatiques doivent être **réussis** ; cochez chaque point après vérification.
3. Cliquez sur **Marquer « QA faite »**. Si le texte de la section change ensuite, la QA est à refaire.

![Liste de contrôle QA cochée par l'AQ](../captures/fr/139-ia-liste-qa.png)

#### Étape 9 — Mettre en revue

1. L'encadré **Mise en revue** liste ce qui reste à faire (« terminer la QA de la section 6.5 »,
   « accepter ou refuser toutes les suggestions dans l'éditeur »).
2. Quand toutes les sections sont en **QA faite**, l'encadré indique que le rapport **peut être mis
   en revue**. Le rapport passe alors au circuit de revue habituel (§6.2).

![Barrière levée : le rapport peut être mis en revue](../captures/fr/140-ia-barriere-levee.png)

#### Étape 10 — Signatures

1. Les signatures **rédigé**, **revu** et **approuvé** se font comme pour tout rapport (§4.4) : ce
   sont **des personnes** qui signent.
2. Chaque signature d'un rapport rédigé avec l'assistant porte la mention **« Rédaction assistée par
   IA : oui, modèle …, consignes … »** au manifeste de signature : elle est enregistrée avec la
   signature, de façon indissociable.
3. **Où la voir.** La mention reste **dans BioVigil** : l'encadré **Mention aux signatures** de la
   fiche du rapport l'affiche à l'avance (capture ci-dessous), et la **piste d'audit** (§14.1) la
   conserve avec chaque événement de signature.
4. **Elle n'est pas dans le rapport final.** Le rapport vérifié, corrigé et validé remis à Santé
   Canada (DOCX et PDF/A, page de signatures comprise) ne contient **ni** cette mention, **ni** le
   nom « Assistant IA », **ni** le modèle ou la version des consignes (décision du 2026-12-04). La
   page de signatures du PDF/A affiche, pour chaque signataire, le nom, la signification, la date et
   l'identifiant de signature, comme pour tout document.

![Mention aux signatures](../captures/fr/141-ia-mention-signatures.png)

> **Version actuelle.** La fiche d'un rapport M2 n'a pas encore de bouton de signature : la mise en
> revue et les signatures avec la mention passent par le circuit de signature du rapport (API), en
> attendant l'écran (écart E1 de `docs/validation/ia/ecarts-ia.md`).

#### Ce que l'assistant ne fait jamais

- Il ne **signe** jamais et ne fait jamais avancer une section ou le rapport à votre place.
- Il n'écrit **aucun chiffre** qui ne vient pas de la compilation du rapport : une phrase avec un
  nombre, une date ou une dose absents des sources est **rejetée** avant de vous être proposée.
- Il ne cite **jamais** sans extrait exact : une citation qui ne se retrouve pas mot pour mot dans la
  source est rejetée.
- Il ne lit **ni cas individuels, ni données de patient, ni noms de personnes**, et rien en dehors
  des sources cochées. Un extrait qui ressemble à une donnée de patient est refusé avant tout envoi.
- Il ne suit **aucune instruction** écrite dans une source : les sources sont traitées comme des
  données.
- Il ne modifie pas le document directement : tout arrive en **suggestions**.
- Dans le rapport final, seules les citations d'**articles** apparaissent, numérotées « (1) », avec
  l'annexe 7 (bibliographie) ; les renvois à la monographie, aux avis et aux données compilées
  servent à la relecture et ne sont pas imprimés.

#### Questions fréquentes sur l'assistant

**Je ne vois pas le panneau « Rédaction avec l'assistant ».** L'assistant est désactivé (valeur par
défaut), le rapport n'est pas un RSA au format Santé Canada, ou votre rôle ne le permet pas.

**Une section est « à rédiger manuellement ».** Les sources ne suffisaient pas, ou trop de phrases ont
été rejetées par la vérification (plus de 20 %). Rédigez-la dans l'éditeur comme d'habitude.

**Pourquoi la QA refuse « Les chiffres sont identiques à l'instantané » ?** Un nombre de la section ne
figure ni dans la compilation ni dans un extrait cité. Corrigez le nombre ou citez la source.

**Je ne peux pas faire la QA d'une section que j'ai relue.** C'est voulu (séparation des tâches).
Demandez à une autre personne autorisée.

**La visionneuse affiche « Source modifiée depuis la rédaction ».** La source a changé depuis la rédaction. Ne vous fiez
pas à la citation : vérifiez le texte, ou régénérez la section.

**Mes données partent-elles chez un fournisseur d'IA ?** Le modèle prévu est **auto-hébergé** au
Canada par Biomed ; aucun fournisseur externe n'est appelé. En démonstration, aucun modèle n'est
appelé du tout.

**Que se passe-t-il si l'assistant est coupé ?** L'AQ peut le désactiver à tout moment
(interrupteur) ; le rapport se rédige alors entièrement à la main, sans perte.

---

## 7. Veille bibliographique (M3)

**À quoi ça sert.** Tenir, **par molécule**, des stratégies de recherche approuvées, les exécuter
selon un calendrier sans trou de couverture, trier les notices en **deux niveaux** et créer un cas dans
M1 quand un article décrit un effet indésirable.
**Qui ?** Responsable PV, spécialiste PV, évaluateur médical, AQ, inspecteur (lecture), administrateur
système (sources).
**Menu** : **Veille bibliographique**, onglets **Tableau de bord**, **Stratégies**, **Exécutions**,
**Tri de niveau 1**, **Cas créés**, **Synthèse de période**.

![Tableau de bord de la veille](../captures/fr/50-m3-tableau-de-bord.png)

1. **Tableau de bord** : calendrier de couverture (exécutions réalisées, écarts, prochaine attendue) et
   dossiers suivis (stratégies, sources locales à revoir).
2. **Stratégies** : une ligne par substance et version, avec l'état (Brouillon, En revue, Approuvée,
   Active, Retirée), la fréquence et la **complétude des termes** (catégories de termes manquantes).
   Ouvrez une stratégie pour compléter ses termes puis la **Soumettre** : le PSQ l'approuve.

   ![Stratégies](../captures/fr/51-m3-strategies.png)

   ![Détail d'une stratégie](../captures/fr/52-m3-strategie.png)

3. **Exécutions** : calendrier des exécutions attendues et réalisées, avec la **trace de recherche**
   (preuve conservée même sans résultat). PubMed est **désactivé** en développement : l'import est
   manuel (assistant en 4 étapes).

   ![Exécutions](../captures/fr/53-m3-executions.png)

4. **Tri de niveau 1** (titre et résumé) : pour chaque notice, raccourcis clavier **N** non
   pertinent, **A** agrégé, **C** cas potentiel, **F** texte intégral. Le niveau 2 (texte intégral)
   suit pour les cas potentiels.

   ![Tri de niveau 1](../captures/fr/54-m3-tri-niveau-1.png)

5. **Cas créés** : cas valides transmis à M1 (jour 0 = jour où l'article répondant aux critères est
   connu).
6. **Synthèse de période** : synthèses de la littérature transmises à M2 pour les RSA.

![Synthèse de période](../captures/fr/55-m3-synthese-periode.png)

---

## 8. Rappels, pénuries et substances désignées (M4)

**À quoi ça sert.** Gérer, avec preuve des délais : les **plaintes qualité** et l'enquête avec le
concédant, l'**évaluation des risques sanitaires (ERS)**, les **rappels**, les **pénuries** et les
**incidents de substances désignées** (RSD : pertes, vols, destructions, rapport mensuel).
**Qui ?** Responsable PV, spécialiste PV, personne qualifiée RSD, AQ, affaires réglementaires,
évaluateur médical et inspecteur. Les écrans de prévision, « DIN sans vente », imports et paramètres
demandent des permissions plus restreintes (message « Accès refusé » sinon).
**Menu** : **Rappels, pénuries et RSD**.

### 8.1 Le tableau de bord de conformité

Indicateurs (échéances manquées, échéances dans 24 h, rappels, pénuries, plaintes et incidents
ouverts…), boutons d'action (**Nouvelle plainte**, **Nouvelle ERS**, **Nouvel incident RSD**,
**Prévision des pénuries**, **DIN sans vente**, **Inventaire physique**, **Registres RSD**,
**Imports**, **Paramètres**) et **file de travail** triée par échéance.

![Tableau de bord de M4](../captures/fr/60-m4-tableau-de-bord.png)

### 8.2 Plaintes qualité

1. **Nouvelle plainte** : décrivez la plainte.

   ![Nouvelle plainte](../captures/fr/64-m4-nouvelle-plainte.png)

2. La plainte est **Reçue**, puis **Triée** (échéance : 1 jour ouvrable), **En enquête**,
   **Réponse du concédant**, éventuellement **En ERS** et **CAPA**, puis **Close**. L'écran propose la
   prochaine action : « Trier la plainte », « Aviser le concédant », « Définir la CAPA »…

   ![Plaintes qualité](../captures/fr/61-m4-plaintes.png)

### 8.3 Évaluation des risques sanitaires (ERS) et rappels

1. **Nouvelle ERS** : évaluation du risque pour la santé ; le responsable PV et l'évaluateur médical
   **signent la revue**, l'AQ **signe l'approbation**.

   ![Nouvelle ERS](../captures/fr/65-m4-nouvelle-ers.png)

2. Un rappel suit les états **Décidé → Santé Canada avisé → Prêt au lancement → En cours →
   Terminé → Rapport final transmis**. Les avis ont des délais courts (24 h et 72 h pour un rappel de
   type I). Les **destinataires** et les **retours** sont suivis jusqu'à la clôture.

### 8.4 Pénuries

Une pénurie est **Signalée**, puis **Confirmée**, puis **affichée** sur le site des pénuries de
Santé Canada (« Afficher sur le site des pénuries », échéance de 5 jours pour une pénurie non prévue).

![Pénuries](../captures/fr/62-m4-penuries.png)

La **Prévision des pénuries** (accès restreint) montre la couverture en semaines et la rupture
projetée sur 26 semaines.

![Prévision des pénuries](../captures/fr/66-m4-prevision.png)

### 8.5 Substances désignées (RSD)

**Qui ?** Personne qualifiée RSD (rédige, signe, transmet), AQ, responsable PV.

1. **Nouvel incident RSD** : indiquez la licence RSD, le **moment de connaissance** (jour 0), les
   circonstances (**sans renseignement de patient**), la substance et la quantité.

   ![Nouvel incident RSD](../captures/fr/67-m4-nouvel-incident-rsd.png)

2. BioVigil crée les échéances : **déclaration à la police en 24 h** et **au ministre en 72 h**. Les
   actions proposées : « Qualifier l'incident », « Déclarer à la police », « Consigner la perte
   explicable », « Déclarer au ministre ».
3. **Registres RSD** : registres et rapport mensuel ; les **destructions** exigent des témoins
   désignés.

   ![Registres RSD](../captures/fr/68-m4-registres-rsd.png)

   ![Incidents de substances désignées](../captures/fr/63-m4-rsd.png)

---

## 9. Homologations (M5)

**À quoi ça sert.** Suivre les **autorisations** de Biomed (DIN, présentations administratives,
licence RSD, LEPP, RAMQ), leurs **jalons** et normes de service, les **concédants**, et surveiller la
réglementation et la concurrence.
**Qui ?** Rôles métier, administrateur système et lecture de direction. Les affaires réglementaires
rédigent et approuvent ; l'AQ signe la revue d'un changement critique.
**Menu** : **Homologations**. Onglets : **Homologations**, **Ligne du temps**, **Concédants**,
**Veille par molécule**, **Alertes**, **Veille réglementaire**, **Questions aux autorités**,
**Registre des recherches**, **Sources**, **Référentiel**, **Import initial**, **Indicateurs et
rapport**.

![Tableau des homologations](../captures/fr/70-m5-homologations.png)

1. **Tableau des homologations** : choisissez un **scénario** (A à D), lisez les **indicateurs clés**
   (écart du chemin critique, en attente à Santé Canada, normes dépassées, alertes) et les **prochains
   jalons**.
2. Cliquez sur une autorisation (par exemple « Demande de DIN (division 1) ») : état (Prévue, En
   préparation, Déposée, Examen préliminaire, En examen, Délivrée…), prochaine action, frais et délais.

   ![Fiche d'une autorisation](../captures/fr/75-m5-autorisation.png)

3. **Ligne du temps** : diagramme de Gantt (barre grise : référence ; barre colorée : prévision ou
   réel ; ambre si en retard ; ★ chemin critique) et tableau des mêmes dates.

   ![Ligne du temps](../captures/fr/71-m5-ligne-du-temps.png)

4. **Alertes** : boîte d'alertes triée par gravité ; l'alerte est **triée** avant la date indiquée.

   ![Alertes](../captures/fr/72-m5-alertes.png)

5. **Veille réglementaire** : changements réglementaires classés par score (portée, nature, urgence) ;
   un impact critique exige la revue signée de l'AQ.

   ![Veille réglementaire](../captures/fr/73-m5-veille-reglementaire.png)

6. **Indicateurs et rapport** : valeur actualisée nette (VAN, **non validée** : estimation) et
   **rapport mensuel** à la direction : « Générer le brouillon », puis signatures.

   ![Rapport mensuel](../captures/fr/74-m5-rapport-mensuel.png)

Les **sources** (BDPP, avis, etc.) sont toutes **désactivées** en développement : on saisit ou
téléverse à la main, et on enregistre chaque recherche dans le **Registre des recherches**.

---

## 10. Soumissions (M6)

**À quoi ça sert.** Préparer, valider, signer, transmettre et tracer tout envoi réglementaire (CESG
via AS2 ou paquet à téléverser, Canada Vigilance, courriel, portail, télécopieur, poste), avec preuve
d'envoi et accusés.
**Qui ?** Responsable PV, spécialiste PV, personne qualifiée RSD, AQ, affaires réglementaires,
évaluateur médical, inspecteur (lecture) et administrateur système (canaux, certificats). Signature
**« soumis »** : responsable PV (PV), affaires réglementaires, personne qualifiée RSD.
**Menu** : **Soumissions**. Onglets : **Suivi**, **Tableau de bord**, **Profil et contacts**,
**Dossiers**, **Démarches externes**, **Journal des transmissions**, **File d'attente**, **Pannes et
repli**, **Rapprochement**.

> **Règle cardinale.** Tant que les démarches externes de Biomed ne sont pas terminées, BioVigil ne
> fait **aucune soumission directe** : il produit un **paquet à télécharger** ou envoie vers un
> **simulateur**.

![Suivi des soumissions](../captures/fr/80-m6-suivi.png)

Étapes habituelles d'une soumission :

1. Un module (M1, M2, M4, M5, M7) crée la soumission : elle apparaît dans **Suivi** avec son état,
   son échéance et sa prochaine action.
2. **Assemblage** du paquet, puis **validation** (XSD, règles, eCTD) : les anomalies sont listées.
3. **Signature** « soumis » (réauthentification, chapitre 4.4). Une seule signature `submitted` par
   soumission.
4. **Transmission** : en **File d'attente** (une seule transaction par dossier à la fois), puis
   état **Envoyé, MDN attendu**, **Accusé de la passerelle**, **Réception de Santé Canada**,
   **Accepté** ou **Rejeté**. Un envoi **manuel** doit être **consigné** avec sa preuve.
5. L'**échéance** est marquée respectée par le module propriétaire quand l'accusé arrive.

| Écran | Rôle |
| --- | --- |
| **Dossiers** | Numéros de dossier attribués par Santé Canada, séquences, transaction en vol |
| **Démarches externes** | Liste de contrôle des préalables du mode direct, certificats AS2 et leur expiration |
| **Journal des transmissions** | Toutes les transmissions, filtrables par autorité, canal, état, période ; export CSV/PDF |
| **File d'attente** | Transmissions en file, en envoi ou en échec de transport |
| **Pannes et repli** | Déclarer une panne de canal ; le repli se lance depuis la transmission concernée |
| **Rapprochement** | Rapprochement quotidien : chaque envoi doit avoir ses accusés ; une anomalie crée une tâche, la revue est signée |
| **Tableau de bord** | Délai médian envoi → accusé, taux de rejet, accusés en retard, envois manuels sans preuve, certificats qui expirent |
| **Profil et contacts** | Numéro de compagnie et contacts de Biomed |

![File d'attente](../captures/fr/81-m6-file.png)

![Dossiers](../captures/fr/82-m6-dossiers.png)

![Journal des transmissions](../captures/fr/83-m6-transmissions.png)

![Démarches externes](../captures/fr/84-m6-demarches-externes.png)

![Pannes et repli](../captures/fr/85-m6-pannes.png)

![Rapprochement](../captures/fr/86-m6-rapprochement.png)

![Tableau de bord des soumissions](../captures/fr/87-m6-tableau-de-bord.png)

---

## 11. Qualité et conformité (M7)

**À quoi ça sert.** Démontrer et maintenir l'état validé de BioVigil et le système qualité de PV :
validation, changements, déviations, CAPA, PNF (SOP) et formation, fournisseurs, audits, inspections,
Loi 25, continuité.
**Qui ?** Rôles métier, administrateur système et responsable de la protection des renseignements
personnels. **Tout employé** peut déclarer un changement, une déviation ou un incident de
confidentialité. L'AQ approuve les déviations, les CAPA et le rapport de validation.
**Menu** : **Qualité et conformité**.

![Qualité et conformité](../captures/fr/90-m7-qualite.png)

La page liste les **dossiers ouverts** (type, état, échéance, responsable, prochaine action). Les
sections (barre sous le titre) :

| Section | Contenu |
| --- | --- |
| **Tous les dossiers** | Vue d'ensemble triée par échéance |
| **Validation et systèmes** | URS, spécifications, IQ/OQ/PQ, rapport de validation, inventaire |
| **Changements** | Demandes de changement ; approbation selon la criticité |
| **Déviations** | Écarts ; l'enquête a une échéance de 30 jours |
| **CAPA** | Actions correctives et préventives |
| **Bibliothèque de PNF** | Procédures normalisées de Biomed |
| **Formation** | Attestations « lu et compris » |
| **Fournisseurs et ententes** | Hébergeur, Microsoft, télécopie, partenaires |
| **Audits** | Audits internes et externes |
| **Inspections** | Préparation et suivi d'inspections |
| **Loi 25** | EFVP, incidents de confidentialité, registre, avis à la CAI |
| **Continuité** | Plans de continuité et essais |

![Validation et systèmes](../captures/fr/91-m7-validation.png)

![Changements](../captures/fr/92-m7-changes.png)

![Déviations](../captures/fr/93-m7-deviations.png)

![CAPA](../captures/fr/94-m7-capa.png)

![Bibliothèque de PNF](../captures/fr/95-m7-sops.png)

![Loi 25, vu par le responsable de la protection des renseignements personnels](../captures/fr/116-loi-25.png)

> **Avertissement.** Le dossier de validation, le rapport de validation et l'EFVP sont des
> **brouillons** dans cette version candidate : la mise en production reste **bloquée** par une
> barrière (voir le [README](../../../README.md#état-du-projet)).

---

## 12. Statistiques (M8)

**À quoi ça sert.** Consulter des tableaux de bord **consolidés, en lecture seule**, sans aucune
donnée personnelle : cas, signaux, plaintes, rappels, pénuries, homologations, marché.
**Qui ?** Rôles métier, lecture de direction, inspecteur et responsable de la protection des
renseignements personnels (pas l'administrateur système).
**Menu** : **Statistiques**. Onglets : **Produits, teneurs et DIN**, **Protocoles**, **Conformité**,
**Instantanés et rapports**, **Définitions**.

1. Choisissez la période (**Du / Au**), éventuellement une période de **comparaison**, la
   **granularité** (semaine, mois, trimestre, année) et un filtre (DIN, substance, règle d'échéance),
   puis **Appliquer**.
2. Chaque indicateur porte un code (`KPI-M8-…`), un graphique et un lien **Définition**. Une mention
   « Données arrêtées au… » donne l'heure du calcul. Les petits nombres (moins de 5) sont masqués
   dans les exports externes.

   ![Statistiques : cas d'effets indésirables](../captures/fr/100-m8-statistiques.png)

   ![Produits, teneurs et DIN](../captures/fr/103-m8-produits.png)

3. **Conformité** : respect des délais par règle, accusés, signatures en attente, préparation à
   l'inspection.

   ![Conformité](../captures/fr/101-m8-conformite.png)

4. **Instantanés et rapports** : valeurs **figées, signées et immuables** et rapport mensuel à la
   direction.

   ![Instantanés et rapports](../captures/fr/104-m8-instantanes.png)

5. **Définitions** : catalogue versionné (formule, source, période, exclusions). Une définition
   « proposée » n'est pas encore approuvée par l'AQ et ne peut pas être figée.

   ![Définitions des indicateurs](../captures/fr/102-m8-definitions.png)

---

## 13. Confidentialité

BioVigil applique la **Loi 25** du Québec : les renseignements personnels sont **chiffrés au repos,
masqués par défaut et conservés au Canada**. Pour voir une valeur masquée, il faut une permission et
un motif ; l'accès est audité.

1. Menu **Confidentialité** (tout le monde).
2. La page indique le **responsable de la protection des renseignements personnels** à qui adresser
   une demande d'accès ou de rectification. Tant que la personne n'est pas désignée, la page le dit
   (« n'est pas encore désigné dans BioVigil »).

![Page Confidentialité](../captures/fr/110-confidentialite.png)

Le responsable de la protection des renseignements personnels dispose en plus de la section **Loi 25**
du module M7 (EFVP, incidents, registre, avis à la CAI) et des **autorisations de transfert** : aucun
renseignement personnel ne quitte le Québec sans autorisation.

![Accueil du responsable de la protection des renseignements personnels](../captures/fr/115-accueil-confidentialite.png)

---

## 14. Piste d'audit et espace inspecteur

### 14.1 La piste d'audit

**Qui ?** Responsable PV, AQ, inspecteur. **Menu** : **Contrôle et administration › Piste d'audit**.

La piste d'audit enregistre, de façon **chaînée** (chaque événement contient le hachage du précédent),
toute création, modification, signature, export ou soumission. Elle est **en lecture seule**.

1. Cliquez sur **Vérifier la chaîne** : BioVigil recalcule les hachages et les compare aux ancrages.
   Le message attendu est « Chaîne intègre : événements N à M, K ancrage(s) concordant(s). »
2. Filtrez les **événements** : module, type d'entité, identifiant de l'entité ou de l'acteur,
   action, période (HE), puis **Rechercher**.
3. **Exporter en CSV** ou **en JSONL** ; l'export est lui-même audité.
4. La **revue fondée sur le risque** tire un échantillon reproductible d'événements.

![Piste d'audit](../captures/fr/111-piste-audit.png)

### 14.2 L'espace inspecteur

**Qui ?** Création de sessions : responsable PV, personne qualifiée RSD, AQ. Utilisation : l'inspecteur
(rôle « Inspecteur », compte nominatif limité dans le temps).

1. **Contrôle et administration › Espace inspecteur**.
2. **Ouvrir une session** : indiquez l'**autorité** (par exemple Santé Canada), les **comptes
   d'inspecteurs** (séparés par des virgules) et les dates de **début** et de **fin**.
3. L'inspecteur se connecte avec son compte : il voit l'application en **lecture seule**, sans
   renseignement personnel (sauf démasquage approuvé), avec la piste d'audit et les exports
   d'inspection.
4. À la fin, **clôturez** la session.

![Espace inspecteur](../captures/fr/112-espace-inspecteur.png)

![Accueil d'un inspecteur](../captures/fr/113-accueil-inspecteur.png)

![Piste d'audit vue par l'inspecteur](../captures/fr/114-piste-audit-lecture-seule.png)

---

## 15. Administration

### 15.1 Listes de référence (tous les rôles métier)

**Menu** : **Listes de référence**. Onglets : **Produits**, **Teneurs et DIN**, **Substances**,
**Organisations**, **Partenaires**, **Personnes**, **Autorisations**. Chaque fiche a un historique ;
toute modification exige un **motif** et est auditée.

![Listes de référence](../captures/fr/125-referentiels.png)

![Fiche d'un produit](../captures/fr/127-referentiel-fiche.png)

### 15.2 Utilisateurs et rôles (administrateur système)

**Menu** : **Utilisateurs et rôles**. Comptes, statut, rôles, dernière connexion, et **rapport des
personnes autorisées** (CSV). L'administrateur système gère les comptes mais **ne signe jamais** et ne
saisit aucun dossier métier.

![Utilisateurs et rôles](../captures/fr/126-admin-utilisateurs.png)

### 15.3 Paramètres et indicateurs

**Menu** : **Paramètres et indicateurs** (administrateur système propose ; responsable PV, personne
qualifiée RSD et AQ approuvent). Un **flag** (indicateur de configuration) sans approbation vaut sa
**valeur prudente**. Toute modification suit la maîtrise des changements : proposition motivée,
approbation par une **seconde personne**, piste d'audit.

![Paramètres et flags](../captures/fr/120-admin-parametres.png)

### 15.4 Gabarits

**Menu** : **Gabarits**. Le catalogue des gabarits de M0 (SOP, note interne, lettre à une autorité,
page de signatures, rapport d'extraction d'audit, etc.), en français et en anglais, avec leur plan
de signatures. **Créer** produit un brouillon à faire signer avant usage.

![Gabarits](../captures/fr/122-admin-gabarits.png)

### 15.5 Conservation et destruction

**Menu** : **Conservation**. Règles de conservation en vigueur (classes, durée, base légale, version,
approbation), **documents admissibles à la destruction**, **gels juridiques** et **demandes de
destruction** (deux signatures, dont l'AQ). Aucun enregistrement réglementé n'est supprimé
physiquement.

![Conservation](../captures/fr/123-admin-conservation.png)

### 15.6 Système

**Menu** : **Système**. Inventaire de l'installation : version de l'application, version validée,
version des contrats, région des données, empreinte de la configuration, composants, migrations
appliquées. Aucun secret n'y figure.

![Système](../captures/fr/121-admin-systeme.png)

### 15.7 Reprise de l'historique

**Menu** : **Reprise de l'historique** (responsable PV, personne qualifiée RSD, AQ, affaires
réglementaires). Importe la documentation antérieure par **lots** : originaux conservés intacts
(SHA-256), doublons, OCR, renseignements personnels suspectés, suggestions de rattachement, **revue
humaine** et procès-verbal de transfert.

![Reprise de l'historique](../captures/fr/124-reprise-historique.png)

---

## 16. Glossaire

| Terme | Signification |
| --- | --- |
| **AQ** | Assurance qualité |
| **Assistant IA (RSA)** | Fonction qui propose un brouillon de sections du RSA à partir des sources cochées ; ne signe jamais (§6.5) |
| **Barrière de mise en revue** | Contrôle qui empêche la mise en revue tant que chaque section rédigée par l'assistant n'est pas en « QA faite » (§6.5) |
| **Brouillon IA** | Premier statut d'une section rédigée par l'assistant, avant la relecture (§6.5) |
| **AS2** | Protocole d'échange sécurisé de fichiers, utilisé pour la passerelle CESG et Canada Vigilance |
| **BDPP** | Base de données sur les produits pharmaceutiques (Santé Canada) |
| **Bac à sable** | Environnement d'essai : les envois vont vers un simulateur, jamais vers Santé Canada |
| **CAI** | Commission d'accès à l'information du Québec |
| **CAPA** | Action corrective et préventive (_Corrective and Preventive Action_) |
| **CESG** | Passerelle électronique de la FDA utilisée pour les envois à Santé Canada |
| **CIOMS I** | Formulaire standard de déclaration d'un effet indésirable, utilisé en repli ou en import |
| **Concédant** | Titulaire d'une autorisation dont Biomed utilise la lettre d'autorisation pour obtenir un DIN |
| **Citation (assistant)** | Renvoi d'une phrase à un extrait exact d'une source, ouvrable dans la visionneuse (§6.5) |
| **CRPS** | Communication sur les risques relatifs aux produits de santé |
| **DIN** | Numéro d'identification de médicament |
| **E2B(R3)** | Norme ICH du message électronique d'un rapport d'effet indésirable |
| **Extrait vérifié** | L'extrait cité est identique à la source enregistrée lors de la rédaction (empreinte, §6.5) |
| **EFVP** | Évaluation des facteurs relatifs à la vie privée |
| **ERS** | Évaluation des risques sanitaires (_Health Hazard Assessment_) |
| **ICSR** | Rapport individuel d'innocuité (_Individual Case Safety Report_) : un cas d'effet indésirable |
| **Jour 0** | Jour où Biomed (ou son partenaire) a eu connaissance de l'événement ; point de départ des délais |
| **LEPP** | Licence d'établissement de produits pharmaceutiques |
| **Loi 25** | Loi québécoise sur la protection des renseignements personnels dans le secteur privé (modernisée) |
| **MDN** | Accusé de réception technique d'un message AS2 |
| **MedDRA** | Dictionnaire médical de codage des effets indésirables (fictif en développement) |
| **MFA** | Authentification multifacteur |
| **Mention aux signatures** | « Rédaction assistée par IA : oui, modèle …, consignes … », enregistrée avec chaque signature d'un RSA rédigé avec l'assistant ; visible dans BioVigil seulement, jamais dans le rapport remis (§6.5) |
| **PDF/A** | Format PDF d'archivage à long terme |
| **PGR** | Plan de gestion des risques |
| **PII** | Renseignements personnels (_Personally Identifiable Information_) |
| **PNF / SOP** | Procédure normalisée de fonctionnement |
| **QA faite** | Statut d'une section vérifiée par une autre personne que le relecteur, liste de contrôle complète (§6.5) |
| **PSQ** | Professionnel de la santé qualifié (_qualified healthcare professional_), désignation `qhp` |
| **PSUR / RPBR** | Rapport périodique d'évaluation du bénéfice-risque ; au Canada, le **RSA** en tient lieu pour Biomed |
| **Relue** | Statut d'une section dont toutes les suggestions ont été traitées par le relecteur (§6.5) |
| **RSA** | Rapport de synthèse annuel (art. C.01.018 du Règlement sur les aliments et drogues) |
| **RSD** | Règlement sur les substances désignées (DORS/2025-242) ; par extension, les incidents de ces substances |
| **RSSP** | Rapport de synthèse sur un problème précis de sécurité (art. C.01.019) |
| **Suggestion** | Modification proposée (par l'assistant ou une personne) à accepter ou refuser dans l'éditeur |
| **Signal** | Information suggérant un lien nouveau ou changé entre un produit et un effet |
| **Visionneuse** | Fenêtre qui affiche la source d'une citation à la bonne page, extrait surligné (§6.5) |
| **VAN** | Valeur actualisée nette (estimation, non validée) |
| **WORM** | Stockage à écriture unique, lecture multiple : une version signée ne peut plus être modifiée |

---

## 17. Questions fréquentes

**Je ne vois pas une entrée de menu qu'un collègue voit.** Les entrées dépendent de votre rôle
(§2.2). Si vous pensez en avoir besoin, demandez à l'administrateur système de revoir vos rôles.

**On me dit « Accès refusé » ou « Vous n'avez pas la permission requise ».** Votre rôle ne permet pas
cet écran ou cette action. L'API refuse même si l'interface affichait le lien.

**Je ne trouve pas le bouton Signer.** Seule la personne désignée à l'étape en cours le voit, et
seulement quand le document est **En révision**. Vérifiez « Plan de signature » sur la fiche.

**Pourquoi me redemande-t-on de me connecter pour signer ?** La signature électronique exige une
**réauthentification récente avec MFA** : c'est la preuve que c'est bien vous qui signez.

**Puis-je corriger un document signé ?** Non : il est verrouillé. Créez une nouvelle version, qui suivra
de nouveau le plan de signatures.

**Pourquoi ne puis-je pas changer une échéance ?** Elles sont calculées par un moteur unique à partir
du jour 0. Une dérogation exige une signature du responsable PV ou de l'AQ, avec motif.

**Quelle heure est affichée ?** Toujours l'heure de l'Est (America/Toronto). En base de données,
les heures sont en UTC.

**Les données du patient sont remplacées par des points ou des étoiles.** C'est voulu (masquage par
défaut, Loi 25). Le démasquage demande une permission, un motif, et il est audité.

**Mon envoi est-il parti chez Santé Canada ?** Non. Dans cette version, les envois vont vers un
simulateur ou produisent un paquet à télécharger. Aucune transmission réelle n'est possible avant la
validation et les démarches externes.

**La recherche ne trouve rien.** La recherche ignore les accents mais cherche des mots entiers ;
essayez un terme plus court ou une autre langue. Elle ne montre que ce que votre rôle peut lire.

**Où sont les données de démonstration ?** Elles sont marquées `SYNTHÉTIQUE`. Aucune donnée de patient
réel n'existe dans l'application de démonstration.

**Une page affiche « Une erreur est survenue ».** Rechargez la page. Si l'erreur persiste, notez
l'adresse de la page et votre rôle, puis avisez l'administrateur système. Un défaut connu : la page
**Soumissions › Profil et contacts** affiche cette erreur dans cette version tant que le profil de
l'entreprise n'est pas configuré.

**Comment régénérer les captures de ce livret ?** Lancez la pile (`pnpm dev:all`) puis
`node tools/dev/demo/guide-captures.cjs`. Pour le seul chapitre de l'assistant IA (§6.5), sur une
base de démonstration neuve : `GUIDE_ONLY=ia node tools/dev/demo/guide-captures.cjs` (active
l'assistant localement, avec le fournisseur factice).
