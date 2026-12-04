# Changelog — @biovigil/web

## Non publié — Visionneuse L6 : date de révision fournie par l'API

- Fil de section d'une monographie : date de révision lue dans `AiSourceDocument.revisedOn` ;
  l'analyse de la fin du titre reste le repli (sources sans `revisedOn`) ; une date identique en
  fin de titre en est retirée. Tests unitaires du modèle mis à jour.

## Non publié — IA-01 L7 : rédaction assistée et relecture dans l'espace de travail du rapport

- `m2/_components/ai-review/` : bouton « Préparer un brouillon avec l'assistant » (flag,
  permission, RSA HC compilé ou en rédaction), confirmation des sources (cases à cocher),
  avancement par section, liste des sections et statuts, liste de contrôle QA, « Régénérer cette
  section » avec consigne, barrière avant la mise en revue, bibliographie.
- Visionneuse et panneau Sources du lot L6 branchés dans `ReportWorkspace` (éditeur et panneau) ;
  chaque citation affichée est journalisée. Page de démonstration L6 protégée par le flag et
  `m2.ai_draft.read`.
- Tests : logique d'affichage, rendu jsdom avec axe (FR, EN), e2e Playwright (brouillon,
  suggestions, Relue puis QA faite par deux personnes, barrière levée).

## Non publié — IA-01 L6 : visionneuse de sources et panneau Sources

- `m2/_components/ai-sources/` : `AiSourcesPanel` (citations groupées Littérature, Monographie,
  Santé Canada, Données internes, avec comptes), `AiSourceViewer` (dialogue modal : PDF pdf.js
  `pdfjs-dist@6.5.438` à la page exacte, passage surligné par les décalages, navigation et zoom ;
  résumé PubMed avec mention NCBI ; avis de Santé Canada ; donnée interne), fil de section,
  contrôle d'intégrité (« Extrait vérifié » / « Source modifiée depuis la rédaction »),
  `useCitationOpener()` pour la marque `citation`.
- Démonstration isolée `/m2/ai/sources-demo` (données fictives « Velquorastat ») ; tests unitaires,
  axe (jsdom) et e2e Playwright (PDF fictif servi par une route simulée).

## Non publié — Refonte visuelle (phase 2) « L'Officine lumineuse »

- Accueil : widgets en cartes iconifiées (échéances en clair, documents à signer, notifications,
  documents récents, indicateurs AQ) ; `core.countdown` en langage clair (« Dans 3 jours »).
- Socle : Mes tâches, échéances (titre de règle en clair, code technique dans le détail),
  documents (bibliothèque, fiche avec étapes, création en sections, éditeur à barre d'outils
  iconifiée, signature en étapes), recherche, référentiels, reprise de l'historique, notifications,
  confidentialité, session expirée, piste d'audit, espace inspecteur, administration.
- M1 : réception, accusés, doublons, concédants, exports, imports, tableau de bord.
- M2 à M8 : gabarits communs (en-têtes, sous-navigation à onglets, erreurs, chargements, puces
  d'échéance, champs de 44 px) ; tableaux de bord M2 et M4.
- Logique, appels d'API, permissions et signatures inchangés.

## Non publié — Correctifs du guide (2026-12-01)

- Signature : contexte et intentions M1/M6 gardés aussi sous le `state` OIDC de `reauthUrl` ; le retour de l'IdP retrouve la langue active et le retour de module.
- Accueil déconnecté : `gateAllows` exige une session ouverte ; aucun widget (notifications) rendu ni appelé sans session.
- Fil d'Ariane : `resolveTrail` nomme les pages de liste des modules (M3, M4, M6, M7, M8) ; « Détail » réservé aux identifiants.
- M6 « Profil et contacts » : profil absent = état « non configuré » avec invitation pour `m6.profile.manage`.
- Libellés FR/EN des types de tâches des modules et des gabarits de notification.
- « Mes tâches » vide : renvoi vers « Files de mes rôles » quand des tâches de rôle attendent.

## Non publié — Refonte visuelle (phase 1) « L'Officine lumineuse »

- Polices auto-hébergées (`app/fonts.ts`, next/font/local, OFL) ; thème de `@biovigil/ui`.
- Coquille : en-tête de marque (pictogramme « goutte vigilante »), barre latérale sombre par tâches
  avec icônes, repliable (bureau) et en tiroir (mobile, Échap), recherche, langue FR/EN segmentée,
  menu utilisateur avec rôle en clair, fil d'Ariane (`_shell/shell-frame.tsx`,
  `shell-breadcrumb.tsx`, `nav-icons.tsx`). Permissions et routes inchangées.
- Accueil « Que dois-je faire maintenant ? » (`_home/home-overview.tsx`) : salutation, tuiles
  d'indicateurs, bloc « En retard / Aujourd'hui / Cette semaine », accès rapides ; grille des
  widgets conservée (`_widgets/widgets.tsx` non modifié).
- M1 : sous-navigation à onglets, liste des cas et poste de travail redessinés (puces d'état et
  d'échéance, avancement en étapes, bulles « ? »), état vide illustré.
- Tests : `shell.spec.ts` (tiroir mobile, menu replié, menu utilisateur ciblé par son nom),
  `design-captures.spec.ts` (captures à la demande).

## Non publié — M8-12 à M8-14 Écrans de statistiques

- Groupe `(stats)/stats` : E1 produits, E2 protocoles, E3 conformité (bandeau de filtres commun,
  infobulle « Définition », graphiques accessibles, petits nombres masqués, passage au détail
  réservé aux rôles autorisés), E4 instantanés et rapports (liste, état, empreinte, export),
  E5 définitions. Client typé par `@biovigil/contracts/m8`. Messages `m8` FR/EN.
- Entrée de navigation de la coquille : `/stats` (au lieu de `/statistics`).
- Tests Playwright FR/EN avec axe-core (`m8-stats.spec.ts`) ; captures D8 (`m8-screenshots.spec.ts`).

## Non publié — M6-26 Tableau de bord de M6

- `/submissions/dashboard` : indicateurs de la période (transmissions par autorité et par mois,
  délai médian envoi → ACK Receipt, taux de rejet de validation, accusés en retard, envois manuels
  sans preuve, certificats à moins de 60 jours, envois avant l'échéance amont, canaux en panne),
  export CSV du journal, éléments à suivre (état, échéance avec compte à rebours, responsable,
  prochaine action).
- Playwright `tests/e2e/m6-dashboard.spec.ts` : valeurs et axe-core en FR et en EN.

## Non publié — M6-25 Écrans de M6 : journal, détail, file, repli, rapprochement

- `/submissions/transmissions` (tableau filtrable : autorité, canal, état, période ; état,
  échéance avec compte à rebours, responsable, prochaine action ; export CSV et PDF audité),
  `/submissions/transmissions/[id]` (chronologie des accusés : mise en file → envoi → MDN → accusé
  de la FDA → ACK Receipt de Santé Canada ; accusés, preuves ; envoi assisté avec liste de contrôle
  et consignation de la preuve et du numéro de confirmation ; annulation et repli motivés, repli
  masqué après le MDN), `/submissions/queue`, `/submissions/outages` (déclaration, échéances
  menacées, clôture), `/submissions/reconciliation` (anomalies, revue signée).
- Playwright `tests/e2e/m6-transmissions.spec.ts` : axe-core sans violation en FR et en EN.

## Non publié — M6-24 Écrans de M6 : assembleur, validation, signature

- `/submissions/packages/[id]` : résumé (état, échéance avec compte à rebours, responsable,
  prochaine action ; heure limite 17 h HE et jour réputé estimé), fichiers (chemin 200 / nom 64,
  condensé, propriétés PDF), assemblage, validation, constats (acceptation d'un avertissement avec
  raison), signature `submitted` (défi, réauthentification) et mise en file / téléchargement.
- `/submissions/sign/callback` : retour de l'IdP (jeton frais puis signature du paquet ou revue du
  rapprochement). Demande de contrat `2026-11-30-m6-esign-retour-module` (liste blanche de retour).
- Playwright `tests/e2e/m6-paquet.spec.ts` : axe-core sans violation en FR et en EN.

## Non publié — M6-23 Écrans de M6 : suivi, profil, dossiers, démarches

- Groupe `(submissions)/submissions` : suivi `/submissions` (état, échéance avec compte à rebours,
  responsable, prochaine action), profil et contacts (masqués selon le rôle) `/submissions/profile`,
  dossiers et demandes de numéro `/submissions/dossiers`, démarches externes et certificats
  `/submissions/enrollments`. Client typé `_lib/api-client.ts` (contrats `@biovigil/contracts/m6`),
  libellés `packages/i18n/messages/{fr,en}/m6.json`.
- Playwright `tests/e2e/m6-profil-dossiers.spec.ts` : axe-core sans violation en FR et en EN.

## Non publié — INT-FINAL Navigation alignée sur les permissions de l'API (2026-11-30)

- La session ne reprend plus de permission réelle de la table provisoire des rôles : seules les
  permissions d'affichage (`DISPLAY_ONLY_PERMISSIONS` : `core.task.read`, `core.qa.dashboard`)
  s'ajoutent à celles de `GET /me`. Accès sans condition ABAC calculé (`<permission>:all`, à
  partir de `CORE_PERMISSIONS`) : `/audit` exige `core.audit.read:all`, `/search`
  `core.search.use:all`.
- Entrées principales des modules sur leurs permissions réelles (`m1.case.read`,
  `m2.dashboard.read`, `m3.source.read`, `m4.dashboard.read`, `m5.dashboard.read`,
  `m7.validation.read`) ; entrées `/submissions` (M6) et `/statistics` (M8) retirées tant que ces
  modules n'ont pas d'écran (404).
- Relevé par le test de fumée `tests/e2e-cross/smoke-all` (403 sur les écrans visibles).

## Non publié — M2-21 Écrans de M2 (2026-11-29)

- Groupe `(safety)/m2` : tableau de bord `/m2` (compteurs, dossiers ouverts avec état, échéance
  et compte à rebours à la minute pour les règles en heures, responsable, prochaine action ;
  indicateurs de la période), espace de travail d'un rapport `/m2/reports/[id]` (état,
  échéances, conclusion sur le changement important, aperçu dans l'éditeur TipTap de M0 et lien
  vers l'édition), paquet d'inspection `/m2/inspection`, veille étrangère `/m2/foreign-watch`.
- Client typé `_lib/api-client.ts` (contrats `@biovigil/contracts/m2`), libellés
  `packages/i18n/messages/{fr,en}/m2.json`.
- Playwright `tests/e2e/m2/m2-safety.spec.ts` : axe-core sans violation en FR et en EN.

## Non publié — M1-20, M1-36 Poste de travail PV (2026-11-29)

- Écrans `app/[locale]/(pv)/pv/` : réception (`/pv/intake` : formulaire « Déclarer un effet
  indésirable » guidé par les 4 critères, accusé avec numéro d'intake ; boîte de réception PV avec
  compte à rebours à la minute), liste des cas (`/pv/cases`), poste de travail (`/pv/cases/[id]` :
  bandeau état, échéance à la minute, responsable, prochaine action ; onglets Général — PII
  masquées, démasquage par code de motif —, Codage MedDRA, Triage, Récit FR/EN, Causalité, Revue
  et signature, Envoi E2B, Accusés), suivi des accusés (`/pv/acks`), retour de signature
  (`/pv/sign/callback`).
- Client typé `_lib/api-client.ts` (`@biovigil/contracts/m1`), compte à rebours `_lib/countdown.ts`.
- Signature depuis un module : `SignContext.returnTo` ; le retour documentaire renvoie `state` et
  `code` au module (demande `2026-11-29-m1-esign-retour-module`).
- Tests : MSW `tests/m1/handlers.ts` (unitaire `m1-api-client.test.ts`, Playwright
  `tests/e2e/m1/` en FR et EN, axe-core sans violation), captures `docs/demos/D2/ecrans/`.

## Non publié — M4-27 Écrans complets de M4 (2026-11-29)

- `(supply)/m4` : formulaires de saisie (plainte, ERS E4, incident RSD) et écrans E6, E7, E9, E10
  (détail), E11 à E17 ; résumé de dossier (état, échéance avec compte à rebours à la minute,
  responsable, prochaine action) ; liens depuis le tableau de bord ; client typé `m4Forms`.
- Playwright + axe-core sans violation en FR et en EN : `tests/e2e/m4-screens.spec.ts`
  (réponses synthétiques validées par les contrats, `tests/e2e/helpers/m4-fixtures.ts`).

## Non publié — M0-39 Import antérieur (2026-11-29)

- **E11** (`/imports`, `/imports/[id]`) : lots, dépôt de fichiers (`/files` puis ajout au lot),
  items (statut, PII suspectées, OCR, langue, doublon, enfant, SHA-256, suggestions),
  confirmation (type, titre, classement, confidentialité), exclusion motivée, clôture et lien du
  procès-verbal. Entrée « Import antérieur ». API simulée `tests/mock-api/imports.ts` ;
  Playwright `imports.spec.ts` (REQ-M0-039, 050 ; axe FR/EN).

## Non publié — M0-31, M0-33, M0-34 Suivi, comparaison, gabarits (2026-11-29)

- **E7** : bouton « Mode suivi » (`aria-pressed`) et liste des suggestions (auteur, heure HE,
  Accepter/Refuser).
- **E8** (`/documents/[id]/compare?from=&to=`) : blocs côte à côte ou unifiés (mots ajoutés et
  supprimés), champs fusionnés modifiés.
- **E10** (`/admin/templates`) : catalogue des 10 gabarits de M0, plans de signature, création
  en brouillon dans la langue choisie, gabarits existants ; entrée de navigation « Gabarits ».
- Playwright : `suggestions.spec.ts` (REQ-M0-017), `templates.spec.ts` (REQ-M0-033, axe FR/EN).

## Non publié — M0-29 Conservation (2026-11-29)

- **E17** (`/admin/retention`) : règles de conservation en vigueur (version, approbation, export
  CSV), documents admissibles, gels juridiques (placer, lever avec motif), demandes de
  destruction (statut ; approbation et exécution par signature électronique). Entrée de
  navigation « Conservation ».
- API simulée : `tests/mock-api/retention.ts`. Playwright `retention.spec.ts` (REQ-M0-048,
  axe-core FR/EN).

## Non publié — M0-22 Piste d'audit et espace inspecteur (2026-11-29)

- **E14** (`/audit`) : recherche multicritère (module, entité, acteur, action, période HE),
  chronologie avant → après et motif, « Afficher plus », vérification de la chaîne (état et
  ancrages), exports CSV/JSONL audités, **revue** (échantillon reproductible et filtres ciblés).
- **Espace inspecteur** (`/inspection`, `/inspection/[id]`) : sessions (ouverture par l'AQ, le
  responsable PV ou la PQ RSD), « Mes sessions » de l'inspecteur, éléments remis, export de la
  piste d'audit remis à la session, clôture ; inspecteur en lecture seule. Entrée de navigation
  « Espace inspecteur ».
- API simulée : piste d'audit et sessions (`tests/mock-api/audit.ts`), utilisateur fictif
  `inspector` (`read_only_auditor`).
- Tests : Playwright `audit.spec.ts` (REQ-M0-020, 023, 024, 047 ; axe-core FR/EN).

## Non publié — M0-43 Référentiels : UI (2026-11-29)

- **E13** (`/referentials`, `/referentials/[kind]`, `/referentials/[kind]/[id]`) : listes par
  type (produits, teneurs et DIN, substances, organisations, partenaires, personnes,
  autorisations), fiches (valeurs en vigueur, teneurs et DIN d'un produit, désignations datées
  d'une personne), modification avec **motif obligatoire** (`REASON_REQUIRED` affiché), création
  des produits et substances, ajout d'une désignation, **historique d'audit** avant → après et
  motif. Nom et courriel des personnes masqués par défaut (bouton « Afficher »).
- `AuditTimeline` / `AuditEventsTable` (`(core)/audit/_components`) : chronologie d'audit
  réutilisable (E13, E14).
- API simulée : gestionnaires des référentiels (`tests/mock-api/referentials.ts`) sur le
  simulacre (validation, motif, audit).
- Tests : unitaires (`referentials.test.ts`), Playwright `referentials.spec.ts` (motif,
  historique, masquage, lecture seule, axe-core FR/EN sur liste et fiche).

## Non publié — M0-41 Recherche (2026-11-29)

- **E12** (`/search`) : termes (syntaxe guillemets, `OR`, `-`), DIN, langue, tri ; résultats
  avec extraits surlignés (`<mark>`, rendus par segments, sans `innerHTML`), facettes (type,
  état, module, langue) en cases à cocher, « Afficher plus » ; recherches sauvegardées
  (nom, partage, ouverture, suppression). Requête dans l'URL (lien partageable).
- **Barre globale** dans l'en-tête : Ctrl+K / ⌘K place le focus, la validation ouvre `/search`.
- API simulée : entrées d'index de démonstration (dont une inaccessible à la rédactrice).
- Tests : unitaires (`search.test.ts`), Playwright `search.spec.ts` (REQ-M0-043, ⌘K, recherche
  partagée entre deux utilisateurs, axe-core FR/EN).

## Non publié — M0-14 Utilisateurs et rôles (2026-11-29)

- **E15** (`/admin/users`) : comptes (nom, courriel **masqué** par défaut, statut, rôles et
  validité, dernière connexion), rôles en attente d'approbation (approbation motivée par une
  seconde personne), lien du rapport d'accès CSV (REQ-M0-012).

## Non publié — M0-50 Paramètres et système (2026-11-29)

- **E16** (`/admin/config`) : paramètres en vigueur, flags (valeur effective, valeur prudente),
  proposition motivée, décisions d'approbation ou de rejet par une seconde personne (sa propre
  demande n'est pas décidable).
- **E18** (`/admin/system`) : inventaire (versions, contrats, région, empreinte, migrations,
  dernier test de restauration) et export JSON. Entrée de navigation « Système ».

## Non publié — M0-48 File de travail, échéances, notifications ; M0-49 Accueil (2026-11-29)

- **E3 File de travail** (`/tasks`) : onglets « Mes tâches », « Files de mes rôles », « En retard »
  (WAI-ARIA `tablist`, flèches), filtres module et priorité, tri par échéance (retards d'abord),
  compte à rebours (`Countdown`, HE), responsable, prochaine action (« Prendre », « Terminer » avec
  résultat facultatif).
- **E4 Échéances** (`/deadlines`) : filtre d'état, liste (règle, version, entité, jour 0,
  escalade), détails (base légale, calcul, rappels déclarés), **aperçu du calcul**
  (`POST /deadline-rules/preview`). La dispense (motif + signature) se fait depuis l'entité.
- **E19 Notifications** (`/notifications`) : boîte de réception, « Marquer comme lue », « Tout
  marquer comme lu », préférences (fréquence) ; courriel désactivé (QO-52, valeur prudente).
- **E2 Accueil** : widgets filtrés par les permissions de la session — « À faire aujourd'hui »
  (`GET /tasks/today`), échéances à J-5, documents à réviser ou signer, notifications non lues,
  documents récents, **indicateurs AQ** (retards par module, taux de respect 30 et 90 jours,
  signatures en attente > 3 jours ; chaîne d'audit, restauration et imports « non disponibles »
  jusqu'aux lots M0-22, M0-52, M0-39). Permission d'affichage provisoire `core.qa.dashboard`.
- Client `workApi` (`tasks/_lib/work-api.ts`) typé par les contrats ; `request` exporté du client
  documentaire.

## Non publié — défauts de la démo D1 (2026-11-29)

- **En-tête** : la coquille affiche l'utilisateur connecté (`GET /api/v1/m0/me` : nom, courriel,
  rôles) au lieu de « Utilisateur de démonstration » ; sans session, lien « Se connecter » (OIDC) ;
  « Se déconnecter » appelle `POST /auth/logout`. Session factice `current-user.ts` retirée.
- **Navigation et widgets** filtrés côté client par les permissions effectives de la session
  (`SessionProvider`, `PermissionGate`) : permissions de l'API + table provisoire `<m>.nav.view`.
- API simulée : gestionnaires de plateforme repris de `@biovigil/testing`
  (`createPlatformHandlers`).

## 0.3.0 — M0-35 Bibliothèque, fiche document, signature (2026-11-29)

- **E5 Bibliothèque** (`/documents`) : filtres type, statut, produit, DIN, langue et recherche
  (numéro, titre) ; liste avec état et version. **Création** (`/documents/new`) depuis un gabarit
  signé ou un document vide, avec langue, confidentialité, plan de classement, produit rattaché et
  plan de signature (signification + rôle par étape).
- **E6 Fiche document** (`/documents/[id]`) : suivi de la progression (état, échéance
  `CORE_SIGNATURE_STEP` avec `Countdown`, responsable, prochaine action), métadonnées, versions,
  plan de signature, signatures (nom imprimé, signification, date HE, hachage, invalidation),
  rendus (DOCX à la demande, PDF/A de la version signée), rattachements, historique d'audit
  (document, versions, signatures ; lecture seule). Bandeau de version signée verrouillée.
- **E7 Éditeur** (`/documents/[id]/edit`) : la source de démonstration de M0-30 est remplacée par
  l'API ; enregistrement à révision optimiste (`CONFLICT` signalé, rechargement), soumission en
  revue avec rappel du plan de signature ; version figée ou signée en lecture seule.
- **E9 Signature** (`/documents/[id]/sign`) : manifestation (signification et énoncé FR/EN, nom
  imprimé, cible et hachage SHA-256 calculé par le serveur, échéance du défi, déclaration),
  redirection vers la réauthentification OIDC, retour `/documents/sign/callback` (échange du code,
  signature, résultat) ; rejet avec motif.
- **Client API typé** (`documents/_lib/api-client.ts`) sur les schémas de `@biovigil/contracts`
  (entrées et réponses validées) ; URL configurable `NEXT_PUBLIC_API_BASE_URL` (vide : même origine).
- **API simulée** `tests/mock-api` (`pnpm --filter @biovigil/web mock-api`, `dev:mock`) :
  gestionnaires MSW de `@biovigil/testing` servis en HTTP, utilisateurs fictifs (témoin
  `bv_mock_user`), IdP simulé.
- Tests : Vitest (progression, filtres, client contre MSW) ; Playwright : parcours D1 (créer,
  éditer, soumettre, signer `reviewed` puis `approved`, version verrouillée, PDF/A téléchargé),
  rejet, conflit de révision, filtres, axe-core FR/EN sur chaque écran. Captures FR ×2 dans
  `tests/screenshots/`.
- Dettes : demande de contrat `docs/contract-requests/2026-11-29-m0-documents-ui.md` (contenu d'une
  version, identifiant des étapes, historique des versions, filtres, aperçu des champs,
  gestionnaires MSW manquants, plan de classement). L'en-tête affiche encore la session factice de
  la coquille (M0-11), distincte de l'utilisateur de l'API simulée.

## 0.2.0 — M0-30 Éditeur TipTap de base (2026-11-29)

- Écran E7 en démonstration : `/[locale]/documents/[id]/edit` charge un document **synthétique**
  (`demo-draft` modifiable, `demo-signed` en lecture seule ; autre identifiant → 404) et affiche
  `DocumentEditor` de `@biovigil/documents/editor/react` ; aperçus des champs résolus par le vrai
  `MergeFieldRegistry` et les fournisseurs M0 sur des sources synthétiques, instantané figé pour la
  version signée.
- Tests Playwright `tests/e2e/editor.spec.ts` : saisie, barre d'outils au clavier (Alt+F10,
  flèches, Échap), insertion et verrouillage d'un champ, lecture seule, EN, axe-core sans violation
  (FR/EN × brouillon/signé). Capture `tests/screenshots/editeur-fr.png` (`CAPTURE_SCREENSHOTS=1`).
- Dette : la route appartient au lot M0-35 (`documents/**`), qui remplacera la source de
  démonstration par le dépôt documentaire (M0-23) et ajoutera sauvegarde et soumission.

## 0.1.0 — M0-10 Coquille web, i18n et UI (2026-11-28)

- Next.js 15.5 (App Router), React 19.1, TypeScript strict, Tailwind 4, `next-intl` 4.
- Langues `fr` (défaut) et `en`, toutes les routes sous `app/[locale]/` ; `/` redirige vers `/fr`
  (détection Accept-Language désactivée : la langue préférée viendra du profil, lot M0-11).
  `<html lang>` suit la langue ; fuseau d'affichage `America/Toronto`.
- Coquille (`app/[locale]/(core)/_shell/`) : lien d'évitement, en-tête (nom, sélecteur de langue,
  menu utilisateur factice), navigation latérale générée par le **registre de navigation**
  (`registerNavItem`) et accueil alimenté par le **registre de widgets** (`registerWidget`).
  Entrées M0 à M8 déclarées par clés i18n, filtrées selon les permissions des rôles.
- Accueil : emplacement de la file « À faire aujourd'hui » (état « aucune tâche »).
- Règle ESLint « aucun texte en dur » (`@biovigil/i18n/eslint`) sur `app/**/*.tsx` ; test Vitest
  qui lint une fixture fautive avec la vraie configuration et vérifie l'échec.
- Tests : Vitest (registres, règle ESLint) ; Playwright (navigation FR/EN, clavier) et
  `@axe-core/playwright` (WCAG 2.1 A/AA + bonnes pratiques) sans violation, FR, EN et mobile.
  Capture de référence : `tests/screenshots/accueil-fr.png` (`CAPTURE_SCREENSHOTS=1`).

### Dettes et points à reprendre

- **Rôles et permissions locaux** (`_shell/roles.ts`) : liste des 11 rôles (04 §5.1), permissions
  de lecture M0 (M0 §4.2) et permissions provisoires `<module>.nav.view` (04 §5.2). À aligner sur
  `@biovigil/contracts` (`authz/permissions.ts`) après le jalon C0, puis sur la session réelle
  (`GET /api/v1/m0/me`, M0-11/M0-13). Le filtrage n'est qu'un confort d'affichage : l'API contrôle.
- **Session factice** (`_shell/current-user.ts`, rôle `pv_head`) : remplacée au lot M0-11.
- **Registres** : `NavItemDef` et `WidgetDef` préfigurent `NavEntryDef` et `DashboardWidgetDef`
  du manifeste (M0 §7.1.2) ; les remplacer par les types de `@biovigil/contracts` après C0.
- **Accueil** : `app/[locale]/page.tsx` est l'accueil de la coquille ; le lot M0-49 (propriétaire de
  `app/(core)/page.tsx`, lu `app/[locale]/(core)/page.tsx`) devra le **déplacer** (les deux fichiers
  résoudraient la même route).
- La coquille est rendue dans `app/[locale]/layout.tsx` ; les écrans sans coquille (connexion E1)
  demanderont un groupe de routes dédié (lot M0-11).

### M0-12 Session expirée

- Page `/[locale]/session-expired` (REQ-M0-014) : session fermée après inactivité ou connexion
  verrouillée (`?reason=locked`), lien de reconnexion complète (Entra ID + MFA) ; clés
  `core.session.expired.*` (FR/EN).
