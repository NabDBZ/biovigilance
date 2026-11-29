# Journal des modifications — @biovigil/gateway (M6)

## Non publié

### [M6-17] Courriel

- `email/index.ts` : `composeEml` (RFC 5322 déterministe), `emailBody` (sans PII),
  `validateRecipients`, `EmailTransport` avec `DisabledEmailTransport` (défaut) et la doublure
  `RecordingEmailTransport`. Aucun envoi SMTP ni Graph.

### [M6-11] Verrouillage

- `lock/index.ts` : `sealManifest`, `canonicalize`, `verifyAgainstManifest`, `signBlock`,
  `wormRetainUntil` (25 ans, REQ-M6-036).

### [M6-10] Séquence eCTD

- `validation/ectd` : `validateEctdSequence`, `sequenceOf`, `extractZip` (stocké et deflate,
  chemins dangereux refusés), catalogue `ECTD_CATALOGUE` (règles confirmées et à confirmer).

### [M6-09] Contrôles PDF

- `validation/pdf` : `inspectPdf` (analyseur lexical derrière `PdfInspector`, flux
  `FlateDecode` décompressés), `validatePdf` : protection, JavaScript, pièces jointes (erreurs),
  signets au-delà de 10 pages et texte non interrogeable (avertissements). Codes `BV-PDF-*`
  rattachés à la famille B01-B49 (correspondance à confirmer, QO-27). Corpus synthétique
  `synthPdf`.

### [M6-08] Règles non-eCTD v5.3

- `validation/nonectd` : `validateNonEctd` (A01, A03, A08, C05, I10) et catalogue versionné
  `NONECTD_V5_3_CATALOGUE` (source citée par règle). Seules les règles décrites par la spec
  sont implantées ; Mo = 10^6 octets (prudent) ; extensions hors `pdf`/`xml` : avertissement
  tant que la liste A08 n'est pas confirmée (`m6.nonectd.extensions_confirmed`, QO-27).
- `validation/tree.ts` : abstraction de l'arborescence (dossiers vides).

### [M6-07] Assembleur

- `assembler/tree.ts` : `planPackageTree`, `transactionRoot`, `normalizeFileName` (minuscules,
  `[a-z0-9._-]`, noms uniques), `treeManifest` (SHA-256 et MD5).

### [M6-06] XML REP

- `rep/index.ts` : `analyzeRepXml` (I06, I08, I09, I11, nom `rt-*.xml`, cohérence avec le
  profil). Numéro de dossier cherché dans tout le texte (aucun nom d'élément supposé) ; XSD
  seulement si fournie (sinon avertissement `REP-XSD` à justifier) ; `validation/finding.ts`
  (constat commun des jeux de règles).

### [M6-15] Mode paquet à télécharger

- `assembler/index.ts` (sous-ensemble du lot M6-07) : `.zip` et `.tar.gz` **déterministes**
  (entrées triées, horodatages fixes ; même entrée = même condensé), `listZip`, CRC-32,
  condensés SHA-256 et MD5, contrôles C05 (chemin ≤ 200, nom ≤ 64 en non-eCTD) et dossier de
  premier niveau (REQ-M6-013, REQ-M6-017).
- API (`apps/api/src/m6-submissions/transmissions/manual`) : `PackageService` — assemblage des
  versions figées (condensé du rendu recontrôlé), archives en WORM 25 ans, manifeste canonique,
  `submission.package.assembled` / `.validated` / `.validation_failed` ; défi et signature
  `submitted` du manifeste (`@biovigil/esign`, une seule par `Submission`, refus si la signature
  E2B de M1 existe — INT-04 ; BSC : `qp_rsd`) → paquet immuable, `submission.package.signed` ;
  téléchargement audité (`export`) `zip` ou `targz`. `ManualTransmissionService` — consignation
  d'un envoi USP (`manual_pending` → `manual_recorded`, preuves vérifiées par SHA-256,
  `submission.transmission.sent` avec `sentAt` prouvé) et analyse des accusés déposés (accusé
  FDA, _ACK Receipt_ HC → `hc_receipt_received`, `submission.receipt.confirmed`).
- Endpoints : `POST /packages/{id}/assemble`, `POST /packages/{id}/sign-challenge`,
  `POST /packages/{id}/sign`, `GET /packages/{id}/download`, `POST /transmissions/{id}/manual-record`,
  `POST /acknowledgements/import`, `POST /acknowledgements/{id}/match`.
- Parcours complet sans AS2 testé en HTTP. Écart : `M6ValidationRun`/`M6ValidationFinding` ne
  sont pas encore enregistrés (règles non-eCTD v5.3 et PDF : lots M6-08, M6-09) ; rendu PDF/A
  des versions : rendu `pdfa` s'il existe, sinon le premier rendu (M0-27).

### [M6-16] Canal E2B vers Canada Vigilance

- `cvp/index.ts` : `e2bEnvelopeOf` (lot N.1.2, expéditeur, syntaxe R3/R2 ; en-tête seulement),
  flag `m6.cvp.profile_confirmed` (défaut `false`, QO-01), délai prudent de l'ACK (24 h).
  Aucun identifiant ni URL réels de CVP : profil à confirmer auprès du TPMO (P-03).
- API (`apps/api/src/m6-submissions/cvp`) : `CvpChannelService` — paquet E2B d'un seul
  fichier (message de M1 tel quel), **scellé par hachage** avec la signature `submitted` du
  `pv_head` de M1 (INT-04 : aucune nouvelle signature), `submission.package.signed`, mise en
  file `CVP_AS2` (lot N.1.2 enregistré pour le rapprochement de l'ACK). Mode direct impossible
  tant que P-03 et la qualification M7 ne sont pas levées ; bac à sable vers le simulateur.
- Chaîne de la démo D2 testée de bout en bout en HTTP : `POST /api/v1/m6/submissions` (compte
  de service M1) → paquet → envoi AS2 → MDN → ACK E2B `AA` (`accepted`,
  `submission.e2b.ack_received`, `submission.receipt.confirmed` avec `hcOfficialReceiptAt`),
  `AE` et `AR` (`rejected`, pas de `receipt.confirmed`).

### [M6-13] Transport AS2 de dev et récepteur

- `as2/node-transport.ts` : `NodeDevAs2Transport` (`engine = 'node-dev'`) derrière
  `As2Transport` — envoi signé SHA-256 puis chiffré AES-256-CBC, en-têtes de routage, MDN signé
  synchrone ou asynchrone, MIC ; décodage des messages entrants et MDN signé en réponse ; erreurs
  typées (`AS2_CONNECTION_FAILED`/`AS2_HTTP_5xx` reprenables, `AS2_HTTP_4xx`,
  `AS2_ENDPOINT_REFUSED`, `AS2_UNKNOWN_PARTNER`). **Ne parle qu'au simulateur local** (boucle
  locale) : aucune URL réelle n'est acceptée.
- **Décision ouverte DC-M6-03 / QO-58** : moteur AS2 de production non choisi (OpenAS2
  candidat, composant libre auto-hébergé dans la région canadienne) ; il se branchera derrière
  `As2Transport` après essai contre le simulateur et qualification M7. Aucun serveur OpenAS2
  n'est exécuté ici.
- API : `InboundAs2Service` + `POST /api/v1/m6/inbound/as2` (public, signé) : MDN et accusés
  asynchrones transmis à `AckService`, MDN signé renvoyé ; message illisible ou partenaire
  inconnu refusé (`AS2_SIGNATURE_INVALID`, audité). Types AS2 (`application/pkcs7-mime`,
  `multipart/signed`, `multipart/report`) lus en corps brut (`registerAs2ContentTypes`, à
  l'initialisation du module). Aller-retour complet testé contre le simulateur.

### [M6-05] Certificats et coffre

- `certs/index.ts` : analyse PEM (`node-forge`), empreinte SHA-256, contrôles REQ-M6-005
  (X.509 v3, DN `CN, O, OU, L, ST, C` complets, validité 1 à 3 ans, en vigueur),
  `expiryDecision` (`M6_CERT_EXPIRY` : alertes J-90, J-60, J-30, J-7 ; suspension du mode
  direct à J-7), coffre `M6KeyVault` (+ `InMemoryKeyVault` de dev). Clé privée jamais en base.
- API (`apps/api/src/m6-submissions/certificates`) : `POST /certificates` (refus
  `CERTIFICATE_INVALID` motivé, doublon `CERTIFICATE_DUPLICATE`, empreinte seule dans l'audit,
  `submission.certificate.registered`), `GET /certificates`, `checkExpiry` (tâches
  `m6.certificate.renew` pour `admin_system` et `regulatory_affairs`,
  `submission.certificate.expiring`, canaux `direct` repassés en `package` avec
  `submission.channel.mode_changed`).

### [M6-14] Analyseur d'accusés

- `acks/analyze.ts` : MDN (disposition, signature, MIC), accusé FDA (Message ID + Core ID),
  _ACK Receipt_ HC (heure officielle), rapport d'échec HC, ACK E2B R3/R2 (`AA`/`AE`/`AR`, lot
  N.1.2, horodatage, via `@biovigil/e2b`), courriel `.eml` ; champs extraits sans PII.
- `acks/receipt.ts` : jour réputé (avant 17 h 00 min 00 s HE un jour ouvrable `CA_FED` + `ON`,
  sinon jour ouvrable suivant ; REQ-M6-009) et `receiptMetAt` (INT-03) ; testés aux limites
  (16:59:59 / 17:00:00, heure avancée, vendredi, fériés approuvés seulement).
- API (`apps/api/src/m6-submissions/acknowledgements`) : `AckService` — brut conservé en WORM
  25 ans, rapprochement automatique (Message-ID, Core ID, lot E2B) ou manuel (audité),
  transitions §3.3, `submission.ack.received`, `submission.receipt.confirmed` (avec
  `hcOfficialReceiptAt` et `deemedReceiptDate`), `submission.hc.validation_rejected` (+ paquet
  v+1 `draft`, REQ-M6-014), `submission.e2b.ack_received` (vers M1) ; MDN en erreur : échec sans
  reprise.

### [M6-13a] Codec AS2 et formats simulés (pour le simulateur)

- `as2/mime.ts`, `as2/smime.ts`, `as2/message.ts` (RFC 4130) avec `node-forge` 1.4.0 : envoi
  signé (PKCS#7 détaché, SHA-256) puis chiffré (enveloped-data AES-256-CBC ; 3DES possible),
  vérification de signature PKCS#7 (non fournie par `node-forge` : condensé `messageDigest` +
  signature RSA des attributs signés), déchiffrement, MIC (`base64, sha-256`), MDN
  `multipart/report` signé et son analyse ; identités **de test** auto-signées (X.509 v3,
  1 an).
- `acks/simulated.ts` : format de test `BIOVIGIL-SIMULATOR/1` des accusés FDA, _ACK Receipt_ HC et
  rapports de validation (formats réels à confirmer).

### [M6-12] Contrat de la file d'envoi

- `queue.ts` : `M6TransmissionProcessor` (implémenté par l'API), `M6DispatchOutcome`,
  `retryDelayMs` (3 reprises au plus, délai exponentiel), `transmissionJobId` ; interface
  `As2Transport` (`as2/transport.ts`, DC-M6-03).
- `apps/worker/src/m6/queue` : `M6TransmissionQueue` (BullMQ, concurrence 1, tâche idempotente
  par tentative, reprises différées, balayage chaque minute) et `InlineM6Dispatcher` (sans Redis).

### [M6-04] Barrière du mode direct

- `evaluateDirectModeGate` (§11.1) : démarches externes en production par canal et par
  environnement (`M6_DIRECT_MODE_REQUIRED_ENROLLMENTS` : P-01 pour le CESG, P-03 pour Canada
  Vigilance), certificat AS2 actif à plus de 7 jours, OQ/PQ M7, double approbation RA + QA
  distinctes, flag global `m6.direct_mode.enabled` (absent = `false`). API NextGen : en plus,
  flag `m6.cesg_api.hc_routing_confirmed` (QO-25).
- `assertSandboxEndpoint` : le bac à sable n'accepte que la boucle locale (simulateur
  `tools/m6-simulator`) et refuse explicitement les hôtes de la FDA et de Santé Canada.

### [M6-01] Schéma Prisma (paquet `@biovigil/db`)

- `packages/db/schema/m6-submissions.prisma` et migration `20261129100000_m6_01_init` : 17 tables
  `m6_*` (§5) ; clés étrangères SQL vers le socle (suffixe `_xfk`) ; contrôles (numéro de dossier
  I08, séquence eCTD, paquet signé scellé, avertissement accepté motivé, mode direct ⇒ OQ/PQ et
  double approbation) ; index unique partiel « une transmission en vol par dossier »
  (REQ-M6-010 ; `queued` exclu : la suivante attend son tour) ; paquet signé immuable, fichiers
  compris ; aucune suppression physique ; demandes et preuves en ajout seulement ; accusé
  rapproché une seule fois.
- Écarts à la spec §5 : `M6SubmissionRequest` (idempotence `sourceModule` + `sourceRef`, la table
  commune `submissions` n'ayant pas d'index unique) ; `M6SubmissionPackage.dossierId` nullable ;
  `M6Transmission.dossierId` (dénormalisé pour l'index partiel), `mic`, `e2bBatchNumber` ;
  `M6ChannelConfig.qaApprovedById/qaApprovedAt`.
