# Changelog — @biovigil/documents

Versionnement sémantique ; propriété de M0.

## Non publié — [IA] QO-IA-07 : mention IA hors du rapport remis (2026-12-04)

- Page de signatures (`signaturePageNodes`) : une raison marquée `reasonRecordOnly` n'est jamais
  rendue (ni ligne, ni libellé) dans le DOCX ni dans le PDF/A ; les autres raisons restent
  imprimées. La mention « Rédaction assistée par IA » reste à l'enregistrement de signature
  (décision du 2026-12-04 ; demande `2026-12-04-ia-qo07`).
- `signatureView` (dépôt) renvoie `reasonRecordOnly`.
- Test : le DOCX final signé d'un RSA rédigé avec l'assistant (suggestions acceptées, annexe 7,
  page de signatures) ne contient, dans aucune partie du paquet, ni l'auteur « Assistant IA », ni
  la mention, ni le modèle, ni les consignes, ni attribut de citation (REQ-IA-012, REQ-IA-016).

## Non publié — Correctif : paquet ZIP, format « original » (2026-12-04)

- `PackageBuilder` lit le fichier déposé dans `version.sourceFileId` (téléversement par
  `DocumentRepository.create`), puis `contentRef.fileId` en repli : un document téléversé ne
  pouvait pas être exporté en `original`. Extension du nom tirée du type MIME à défaut de nom.
- Fichier absent ou purgé : refus `NOT_FOUND` (`errors.package.original_missing`) avant toute
  lecture ; contenu TipTap : `VALIDATION` (`errors.package.no_original`).

## Non publié — Correctif CI : couverture du paquet (2026-12-04)

- Tests d'intégration dans le paquet sur une base PostgreSQL jetable (`TEST_DATABASE_URL`,
  `test/support/db-env.ts`) : dépôt documentaire, cycle de vie et signatures, rendu PDF/A et
  exports (moteur doublé), file de rendu, gels et destruction, import, garde de transfert et
  paquets ZIP, gabarits de M0 ; tests unitaires de l'intercepteur de téléversement, du filtre
  d'erreurs et des encodages EML. Couverture : 55,4 % → ≥ 80 % sur les 4 métriques, sans
  exclusion ni baisse de seuil.

## Non publié — [IA] Raison de signature et bibliographie enregistrée (2026-12-04)

- Page de signatures du PDF/A (`signaturePageNodes`) : la raison de chaque signature (ex. mention
  « Rédaction assistée par IA : oui, modèle X, consignes Y », IA-01 §7, QO-IA-07) est rendue sous
  la ligne du signataire (cellule fusionnée), précédée du libellé « Raison de la signature : » ou
  « Reason for signing: » selon la langue du document ; le texte enregistré est reproduit tel quel.
- `bibliographicSourceFromAiSource` reprend `AiSourceDocument.bibliographic` (auteurs, revue, date,
  volume, numéro, pages).

## Non publié — Correctif CI : DOCX terminé par un tableau (2026-12-04)

- `renderDocx` termine toujours le corps par un paragraphe (`withFinalParagraph`) : un corps
  terminé par un tableau (`09-tableau`, `10-tableau-fusions`) bloquait la conversion par
  LibreOffice 26.2 de l'image `ubuntu-26.04` de la CI (délai de 170 s dépassé à chaque exécution
  depuis le 2026-12-01). Word ajoute lui-même ce paragraphe de fin de document.
- Test de référence LibreOffice : un document à la fois, délai par document (90 s au premier
  lancement, 30 s ensuite, `SIGKILL`), document fautif nommé ; nouveau contrôle structurel « le
  corps ne se termine jamais par un tableau » sur les 20 documents.

## Non publié — IA L7 Ouverture des citations depuis l'éditeur (2026-12-04)

- `DocumentEditor` : prop facultative `citation?: { onOpen?, locale? }` transmise à
  `Citation.configure` (clic, Entrée ou Espace sur un appel de citation ouvrent la visionneuse de
  sources du lot L6).

## Non publié — IA L5b Rendu final des citations (2026-12-04)

- Décision de l'utilisateur (IA-01 §5.3 point 5) : le DOCX et le PDF/A ne rendent que les appels
  d'articles (`pubmed_abstract`, `pmc_oa_article`), en `(n)` ; les citations de monographie, d'avis
  de Santé Canada et de données internes sont omises sans espace ni ponctuation orpheline
  (`resolveCitationCalls`). `citationCallText(mark, citations)` renvoie `null` pour un appel omis.

## Non publié — IA L5 Citations, injection du brouillon IA, annexe 7 (2026-12-04)

- Marque TipTap `citation` (`editor/core/citation.ts`) : attributs `passageId`,
  `sourceDocumentId`, `sourceType`, `quote`, `sha256`, `label` (`[1]`, `[PM §…]`, `[HC]`,
  `[Données]`, libellés FR/EN `m2.ai_draft.citation.*`) ; appel focalisable (`role="button"`,
  `tabindex="0"`, `aria-label` traduit), clic/Entrée/Espace → `onOpen` ; conservée à l'édition
  (HTML `data-*`), en collaboration (Yjs) et à l'enregistrement. Schéma zod
  `citationAttrsSchema`, contrôlé par `validateEditorContent` ; passages vérifiés en base
  (`verifyCitationPassages`, existence, source, empreinte) à l'enregistrement (`updateContent`)
  et au gel (`submitForReview`), erreur `core.documents.errors.invalidCitation`.
- Nouveau sous-chemin `./editor/ai-draft` : `applyAiDraft(doc, sectionId, validatedOutput,
passages, author, options?)` (fonction pure, suggestions d'insertion « Assistant IA »,
  idempotente, contenu humain et champs fusionnés intacts, phrase « aucun cas »),
  `applyBibliography` / `buildBibliography` / `formatVancouver` / `citationNumbering` /
  `renumberCitations` (annexe 7, Vancouver, ordre de première citation).
- Rendu DOCX (et PDF/A, qui part du DOCX) : appels rendus en texte `(1)` (ou `[1]`,
  `citationStyle`), numérotés comme l'annexe 7 ; aucun attribut interne dans le fichier
  (précisé par L5b : seuls les articles sont rendus).

## Non publié — IA L1 Gabarit `TPL-M2-ASR-HC` (2026-12-04)

- Gabarit `templates/m2/asr/TPL-M2-ASR-HC.{fr,en}.json` : RSA au format Santé Canada de Biomed
  (IA-01 §2), en-tête et page de titre en champs fusionnés, sections 1 à 9 (6.1 à 6.7, 7.1), revue
  du rapport, annexes 1 à 7 ; chaque section porte `attrs.sectionId` (`asr.6.5`…).
- Éditeur : attribut global `sectionId` sur `heading` et `paragraph` (extension `SectionId`,
  `SECTION_ID_PATTERN`), conservé à l'édition, sans effet sur le DOCX.

## Non publié — Barre d'outils de l'éditeur regroupée (refonte visuelle phase 2)

- `TOOLBAR_GROUPS` (texte, titres, listes, tableau, insertion, historique), `TOOLBAR_SHORTCUTS`
  (`aria-keyshortcuts`), propriété `toolbarIcons` de `DocumentEditor` : boutons iconifiés de 44 px
  avec info-bulle (survol et focus) ; libellés de groupes optionnels `toolbar.groups`. Styles
  alignés sur le thème (`editor.css`). Comportement clavier inchangé.

## Non publié — INT-FINAL (2026-11-30)

- `activeRoles` (signataires assignés par rôle) : comme `PrismaAuthzService`, seule l'attribution
  d'un rôle **privilégié** attend une seconde approbation ; un `pv_specialist` peut signer
  `authored` (refus `notAssignedSigner` sur la pile réelle, démo D5).

## Non publié — M0-36 à M0-39 Import de la documentation antérieure (2026-11-29)

- `./import` : `PrismaImportService` (contrat `ImportService`) — lots `BIO-IMP-…`, ingestion
  (SHA-256 vérifié, doublons liés, antivirus `VirusScanner` avec doublure EICAR, extraction
  `TextExtractor` avec doublure, OCR `OcrEngine` avec doublure `FixedOcrEngine`, détection de la
  langue, ZIP décompressé par `safeUnzip` (bombe, traversée, nombre d'entrées), courriels EML
  décomposés en items enfants (`parseEml` ; MSG derrière `MsgParser`), heuristiques PII,
  suggestions DIN/produit/DCI/partenaire), confirmation en document `imported` (PII suspectées →
  `restricted_pii` exigé ; texte indexé après confirmation seulement), exclusion motivée, clôture
  avec procès-verbal de transfert (comptes et hachages, signature `reviewed` par l'AQ).

## Non publié — M0-31 à M0-34 Suivi, collaboration, comparaison, gabarits (2026-11-29)

- **M0-31** `editor/track-changes` et `editor/comments` (extensions maison MIT, QO-53) : marques
  `insertion`/`deletion` (auteur, nom, horodatage UTC), mode suivi (`TrackChanges`, saisie
  marquée, Retour arrière/Suppr marquent la suppression), `listSuggestions`,
  `resolveSuggestion`, `resolveAll` ; marque `commentAnchor` et `commentAnchors`. Ajoutées au
  jeu d'extensions (validation serveur). `DocumentEditor` : prop `suggestions` (mode suivi, liste
  attribuée, Accepter/Refuser). `submitForReview` refuse aussi un fil de commentaires ouvert
  (`core.documents.errors.unresolvedComments`).
- **M0-32** `./editor/collab` : conversion `yjs_state` ↔ JSON TipTap (`yStateFromJson`,
  `jsonFromYDoc`, fragment `default`). Dépendances `yjs`, `y-prosemirror`, `y-protocols` (MIT).
- **M0-33** `./diff` : `compareContents` (blocs alignés, modifications appariées, champs
  fusionnés) ; `./diff/words` : `wordDiff`, `lcs` (sans dépendance, navigateur) ;
  `PrismaDocumentService.compare`.
- **M0-34** `templates/core/` : 10 gabarits du §10.1 en FR et EN (JSON TipTap) et
  `catalogue.json` (plans de signature) ; `./templates` : `coreTemplateCatalogue`,
  `coreTemplateContent`, `seedCoreTemplates`.

## Non publié — M0-28 Paquets et garde de transfert ; M0-29 Conservation et destruction (2026-11-29)

- `./package` : `PrismaTransferGuard` (contrat `TransferGuard` ; PII vers une organisation hors
  Québec → `DataTransferAuthorization` en vigueur exigée, sinon `TRANSFER_NOT_AUTHORIZED` ;
  province inconnue = hors Québec), `PackageBuilder` (`buildPackage` : contrôle
  `core.document.export` par élément, PDF/A WORM, DOCX rendu, original déposé ; chemins sûrs ;
  `manifest.json` et `SHA256SUMS` ; ZIP chiffré s'il contient des PII ; audit `export` avec la
  destination et l'autorisation ; `core.export.generated` `zip`).
- `./retention` : `disposalEligibility`, `PrismaRetentionService` (gels juridiques par documents
  ou entité, demandes `BIO-DSP-…`, approbation par deux signatures dont l'AQ, exécution : purge
  des fichiers, effacement du contenu des versions, effacement cryptographique, retrait de
  l'index, fiche résiduelle, certificat `certificate`, `core.retention.disposal_executed`).
- `jszip` passe en dépendance d'exécution.

## Non publié — INT-D2 (2026-11-29, décision 2026-11-29b)

- Un document créé depuis un fichier téléversé (`source.kind = upload`) reçoit une rendition
  « original » au format du fichier (`renditionFormatOfMime` : xml, pdf, docx, zip ;
  générateur `upload-original@1`), lue par M6 pour remettre le XML E2B tel quel.

## Non publié — M7 (DECISIONS_2026-11-29b)

- `DocumentService.getVersion(ctx, versionId)` : vue d'une version, lecture contrôlée comme celle du
  document (`DocumentRepository.getVersion`).

## Non publié — INT-D1

- `DocumentRepository.getContent` (`GET /document-versions/{id}/content`, M0-35) : brouillon et
  révision, ou contenu figé et champs fusionnés à partir de `in_review` ; `steps[].id` dans la vue
  d'une version ; filtres `language` et `q` (numéro, titre) de la liste.
- `CORE_SIGNATURE_STEP_RULE` est la règle publiée par le contrat (`CORE_SIGNATURE_STEP` de
  `@biovigil/contracts`, lot M0-45) : la définition locale est retirée. Écart signalé : la preuve
  `entity_state` des remises à zéro (rejet, retrait, échec de rendu) n'est pas acceptée par la
  règle du contrat (demande `2026-11-29-m0-signature-step-preuve` ; l'API l'ajoute en attendant).

## Non publié

### M0-59c Suppression logique des rattachements

- `unlink` renseigne `deleted_at`, `deleted_by`, `delete_reason` (plus de suppression physique ni d'`eslint-disable`) ; les vues, la liste par entité et l'index de recherche ne lisent que les rattachements en vigueur ; `link` réactive un rattachement retiré (audité et annoncé).

### Intégration dans `apps/api` (flux C)

- `./storage/nest` fonctionne aussi sous **Fastify** : `MultipartFileInterceptor` lit le fichier
  par `@fastify/multipart` (Fastify) ou délègue à Multer (Express, chargé à la demande) ; filtre
  d'erreurs et téléchargement local compatibles avec `FastifyReply` (`header`, `send`).

### M0-23 Dépôt documentaire

- Sous-chemin `./repository` : `DocumentRepository` (`create` depuis un gabarit signé, un document
  vide, un fichier déposé ou un contenu généré ; `get`, `list`, `listForEntity` ; `updateContent`
  avec révision optimiste, `LOCKED` hors brouillon ; `newVersion` mineure ou majeure depuis la
  version en vigueur, motif obligatoire ; `link`/`unlink` avec motif ; `search` plein texte).
- Numérotation métier par motif de politique (`BIO-SOP-{area}-{seq:3}`, défaut
  `BIO-DOC-{year}-{seq:6}`) sur `biovigil_number` (transactionnel, sans trou) ; un motif sans
  année utilise un compteur perpétuel (année sentinelle 2000).
- Plan de classement (nœud actif obligatoire) ; confidentialité héritée du nœud, jamais
  inférieure ; classe de conservation du nœud (sinon de la politique), `retention_until` calculé
  pour le déclencheur `created` (permanent si la durée est nulle).
- Plans de signatures (`required_steps` : signification, rôle, désignation, `minSigners`) ou
  remplacement explicite ; étapes créées avec la version, recopiées dans une nouvelle version.
- Audit de chaque écriture dans sa transaction (`create`, `update` avec motif
  `draft_checkpoint`, `link`, `unlink`, `status_change`) ; empreinte du contenu seulement, jamais
  le contenu ; événements `core.document.created`, `core.document.linked`,
  `core.document_version.created`, `core.document_version.status_changed` par l'outbox.
- Index `search_entries` (titre, texte de la version courante sauf `restricted_pii`, produits,
  DIN des présentations rattachées, type, statut, confidentialité).
- `PrismaSignatureRecords` : lecture et invalidation des enregistrements `Signature` (en attendant
  `EsignService` de M0-25) ; types d'entités `DOCUMENT_ENTITY_TYPES`.
- Écart : retrait physique audité d'un rattachement (demande de contrat
  `2026-11-29-m0-document-links-suppression-logique`).

### M0-24 Cycle de vie et plans de signatures

- Sous-chemin `./lifecycle` : machine à états (`VERSION_TRANSITIONS`, `assertTransition` ;
  transitions interdites = `INVALID_STATE`) et `DocumentLifecycle` :
  - `submitForReview` : aucune suggestion (`insertion`/`deletion`) restante, champs fusionnés
    résolus et figés (`merge_snapshot`, registre M0-30), contenu figé, hachage SHA-256 canonique
    (JCS, `biovigil.version.v1` : contenu + instantané + métadonnées), plan complet (au moins une
    étape `approved`, chaque étape assignée) ; une échéance `CORE_SIGNATURE_STEP` par étape
    (interface `DeadlineService`) ;
  - `assertCanSign` (pour `EsignService.createChallenge`) : version `in_review`, permission selon
    la signification, étapes de rang inférieur signées, assignation (utilisateur, rôle approuvé
    en base, désignation réglementaire), signataires distincts, séparation des tâches ;
  - `onSignatureApplied` (dans la transaction de `EsignService.sign`) : signataire et hachage
    vérifiés (`HASH_MISMATCH`), étape signée, échéance respectée ; dernière étape → `approved` et
    crochet `onApproved` (rendu M0-27) ;
  - `reject` (signataire assigné : étape `declined` ; auteur : retrait pour modification) et
    `renderFailed` : retour à `draft`, signatures invalidées avec motif (REQ-M0-030) ;
  - `completeSigning` (système) : `signed`, `locked_at`, version en vigueur, précédente
    `superseded` ; `markSubmitted` (compte de service + signature `submitted`) ; `retire`
    (`obsolete`, signature `approved` récente d'un membre de l'AQ, motif).
- `PrismaDocumentService` : `DocumentService` complet ; gels juridiques (M0-29) et comparaison
  (M0-33) non implémentés (`INVALID_STATE`).
- `CORE_SIGNATURE_STEP_RULE` (3 jours civils, rappels J-1 et J0) en attendant
  `packages/contracts/src/deadlines/m0.ts` (M0-45) ; escalade vers le propriétaire à ajouter par
  M0-45.

### M0-27 PDF/A et page de signatures

- Sous-chemin `./render/pdf` ; dépendance `pdf-lib` 1.17.1.
- `PdfRenderer` (DOCX → PDF/A-2b, QO-29) : `GotenbergPdfRenderer` (production : route
  `forms/libreoffice/convert`, `pdfa=PDF/A-2b`, délai 60 s, 2 essais, 4xx durable ; client HTTP
  injectable, testé contre une doublure HTTP) et `LibreOfficePdfRenderer` (développement :
  `soffice --headless --convert-to pdf:writer_pdf_Export:{"SelectPdfVersion":…"2"}`, profil
  utilisateur isolé, conversions sérialisées ; testé pour de vrai) ; `loadPdfRendererConfig`
  (`PDF_RENDERER`, `GOTENBERG_URL`, `SOFFICE_PATH` ; LibreOffice interdit en production et en
  validation).
- Page de signatures (`TPL-CORE-SIGPAGE`) ajoutée au contenu figé **avant** la conversion
  (polices incorporées, aucune retouche du PDF) : nom imprimé, titre, signification et énoncé
  FR/EN, date et heure en heure de l'Est avec le décalage UTC, identifiant de signature, hachage
  SHA-256 de la version ; signatures invalidées exclues ; libellés `core.documents.signaturePage`.
- `checkPdfAConformance` : XMP `pdfaid:part = 2` et `pdfaid:conformance = B`, absence de
  chiffrement, polices incorporées (composites comprises), intention de sortie `GTS_PDFA1` ; le
  rapport consigne `veraPdf: 'not_run'` : **validation veraPDF à faire en IQ**.
- `PdfRenditionService.finalize` : `approved` → DOCX + PDF/A conforme → stockage WORM (verrou
  jusqu'à `retention_until`, sinon 25 ans) → `DocumentRendition` (rapport de conformité, version
  du générateur) audité → `DocumentLifecycle.completeSigning` ; un échec laisse la version
  `approved`. `exportPdfA` (rendu WORM d'une version signée) et `exportDocx` audités
  (`export`, `core.export.generated`). Document `restricted_pii` : rendus chiffrés par la clé de
  données du document (refusés tant que le chiffrement des objets n'est pas branché).
- `InProcessRenditionQueue` : file en processus (report tant que la transaction de signature
  n'est pas validée, 2 essais, `onFailure`), en attendant `apps/worker`.

## 0.3.0 — Fusion des lots M0-18 et M0-26/M0-30 (2026-11-29)

- Réunion des sous-chemins `./storage`, `./storage/nest`, `./render/docx`, `./merge`, `./editor`, `./editor/react` et `./editor/editor.css` dans un seul paquet.

## 0.2.0 — M0-30 Éditeur TipTap de base (2026-11-29)

- Sous-chemins `./editor` (extensions, schéma, validation ; sans DOM), `./editor/react`
  (composants), `./editor/editor.css` et `./merge`.
- Éditeur **uniquement avec des extensions libres MIT** de TipTap 3.33.1 (QO-53) : StarterKit
  (titres 1 à 6, listes, citation, code, règle, gras, italique, souligné, barré, liens http/https/
  mailto seulement), tableaux (`@tiptap/extension-table`), saut de page `pageBreak` et nœud
  `mergeField {key, fallback, locked}`.
  - `mergeField` : nœud en ligne atomique (texte non saisissable), aperçu de la valeur, sinon repli,
    sinon `[clé]` ; nom accessible traduit (`role="img"`) ; commande `insertMergeField` (clé
    validée) ; **verrouillage** : une transaction qui supprime un champ `locked` est refusée, sauf
    méta `ALLOW_LOCKED_REMOVAL_META`.
  - `validateEditorContent(json)` (schéma ProseMirror sans DOM) pour l'API d'enregistrement ;
    tout document produit par l'éditeur est accepté par le rendu DOCX (test croisé).
  - `isEditableStatus` : seul `draft` est modifiable ; une version figée ou signée est en lecture
    seule et lit `merge_snapshot`.
- `DocumentEditor` (React, client) : barre d'outils au motif ARIA « toolbar » (un arrêt de
  tabulation, flèches, Début/Fin, Échap vers le texte, **Alt+F10** depuis le texte,
  `aria-pressed`, `aria-disabled`), choix et insertion d'un champ (liste groupée par espace de
  noms, case « verrouiller »), panneau « Aperçu des valeurs », avis de lecture seule ; tous les
  libellés fournis par l'appelant (`core.editor.*`), règle « aucun texte en dur » sur `src/**/*.tsx`.
- Champs fusionnés : `MergeFieldRegistry` (espaces de noms et clés uniques et cohérents, liste
  filtrée par confidentialité, `resolve` → instantané `{value, sourceRef, resolvedAt}` + clés non
  résolues ; clé inconnue `VALIDATION` ; champ `pii` hors `restricted_pii` `FORBIDDEN`),
  `collectMergeFieldKeys`, fournisseurs M0 du §10.2 (`org`, `product`, `presentation`,
  `authorization`, `person`, `doc`, `sys`) sur le port `M0MergeSources`, valeurs mises en forme
  dans la langue du document (dates longues `fr-CA`/`en-CA`, heure de l'Est ; libellés
  `core.mergeFields.*`).
- Tests : Vitest (schéma, nœud, verrouillage, lecture seule, registre, fournisseurs, gel des
  valeurs) ; Playwright dans `apps/web` (saisie, clavier, insertion, lecture seule, axe-core).

### Écarts et points à reprendre

- `doc.signatures_table` n'est pas fourni (page de signatures, M0-27).
- Les noms et titres des personnes désignées (`person.*`) sont déclarés `pii: false`
  (coordonnées professionnelles d'un responsable réglementaire) : à confirmer par le responsable
  de la protection des renseignements personnels.
- Sauvegarde, indicateur de sauvegarde et soumission en revue : M0-35 ; suivi des modifications et
  commentaires : M0-31 ; collaboration Hocuspocus : M0-32.

## 0.1.0 — M0-26 Rendu DOCX (2026-11-28)

- Nouveau paquet `@biovigil/documents` ; sous-chemin `./render/docx`.
- `renderDocx(input)` : JSON TipTap (`frozen_content` ou brouillon) + métadonnées de la version +
  `merge_snapshot` → octets DOCX (bibliothèque `docx` 9.15.3), SHA-256, nom de fichier, langue,
  version du générateur (`document_renditions.generator_version`, REQ-M0-003).
  - Titres 1 à 6, paragraphes (alignement), retours à la ligne, gras, italique, souligné, barré,
    code, indice, exposant, liens web et courriel (tout autre schéma est rendu en texte simple).
  - Listes à puces et numérotées, imbriquées (9 niveaux), départ particulier (`start`).
  - Tableaux : première ligne d'en-têtes répétée sur chaque page et ombrée, `colspan`/`rowspan`,
    lignes insécables.
  - Citation, règle horizontale, saut de page, bloc de code.
  - Champs fusionnés (`mergeField {key, fallback}`) : version figée (`in_review` et au-delà) rendue
    **uniquement** depuis `merge_snapshot`, sinon `INVALID_STATE`
    (`core.documents.errors.unresolvedMergeField`) ; brouillon : instantané provisoire, valeur de
    repli, sinon repère `[clé]` surligné.
  - En-tête « numéro — version — statut », pied « numéro — vN » + « Page X de Y » (champs Word).
  - Filigrane « BROUILLON — NON APPROUVÉ » / « DRAFT — NOT APPROVED » (WordArt reconnu par Word)
    sur les versions `draft`, `in_review` et `approved`.
  - Langue du rendu : celle du document (`bilingual` et `other` → `fr`) ou celle demandée ;
    `w:lang` `fr-CA` / `en-CA` ; libellés tirés de `@biovigil/i18n` (`core.documents.*`).
  - Styles Biomed (`biomed-styles.ts`, proposition neutre à valider par Biomed).
  - Nœud ou marque inconnus refusés (`VALIDATION`, `core.documents.errors.unsupportedNode`) :
    aucune perte silencieuse de contenu.
- `docxFileName` : `<numéro>_v<version>_<langue>.docx`, jamais le titre ni un texte libre (PII).
- Tests : fidélité (DOCX dézippé + `mammoth`), 20 documents de référence en instantanés, ouverture
  et conversion par LibreOffice (`soffice`, test sauté s'il est absent).

### Écarts et points à reprendre

- Les styles vivent dans `src/render/docx/biomed-styles.ts` et non dans
  `packages/documents/styles/biomed.docx.json` (hors des fichiers possédés par M0-26).
- `ExportService.renderDocx` (stockage, audit `export`, `core.export.generated`,
  `DocumentRendition`) reste à brancher (M0-18, M0-23, M0-27).
- Marques de suivi des modifications (`insertion`/`deletion`) : refusées tant que M0-31 n'est pas
  livré (une version figée n'a plus de suggestion non résolue).

## 0.1.0 — M0-18 Stockage objet (2026-11-28)

- Sous-chemin `@biovigil/documents/storage` : adaptateur `ObjectBackend` et implémentation `PrismaObjectStore` du contrat `ObjectStore` (M0 §7.1.12), adossée à `file_objects` (M0 §5.2 A8).
- `S3ObjectBackend` (`@aws-sdk/client-s3` 3.1164.0) : compartiment versionné, verrou d'objet en mode **conformité** (`ObjectLockMode: COMPLIANCE`, `ObjectLockRetainUntilDate`), empreinte `ChecksumSHA256` contrôlée par le stockage, écriture conditionnelle (`If-None-Match: *`), URL signées SigV4 d'une version précise, contrôle `assertWormReady` (versionnement + verrou d'objet) au démarrage ; jamais de `BypassGovernanceRetention`.
- `LocalFsObjectBackend` (développement et tests) : versions écrites en exclusif et en lecture seule, WORM simulé (suppression et écrasement refusés avant `retainUntil`, `RETENTION_HOLD`), URL signées HMAC vérifiées à temps constant, protection contre la traversée de chemin ; interdit en production et en validation.
- `PrismaObjectStore` : SHA-256 calculé à l'écriture et **vérifié à chaque lecture** (`HASH_MISMATCH`, REQ-M0-040) ; taille bornée (`MAX_UPLOAD_BYTES`) ; `worm_retain_until` recopié ; écriture de `file_objects` dans la transaction de l'appelant ; URL signée ≤ 300 s auditée (`export`) ; destruction contrôlée `purge` refusée avant `retainUntil`, fiche résiduelle `purged_at`, audit `dispose` avec motif (REQ-M0-022) ; chiffrement par clé de données de l'entité via `ObjectEncryption` (REQ-M0-061), refusé tant qu'aucune implémentation n'est fournie ; aucun nom de fichier persisté.
- Configuration `loadStorageConfig` / `createObjectBackend` (`STORAGE_*`, via `@biovigil/config`) : région S3 obligatoire, sans valeur par défaut (M0 Q-01).
- Sous-chemin `@biovigil/documents/storage/nest` : `FilesModule.forRoot({ store, resolveContext })`, `POST /files` (multipart, 201 `{fileId, sha256}`), `GET /files/{id}/download-url` (`core.document.read`, `{url, expiresAt}`), `GET /files/local/{bucket}` (pilote local), filtre d'erreurs normalisé sans PII.
- Tests : adaptateur S3 contre la doublure `aws-sdk-client-mock`, adaptateur local réel, service et endpoints contre PostgreSQL (base jetable `biovigil_m018_*`).
