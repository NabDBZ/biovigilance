# Protocoles OQ de M6 — scripts des connecteurs

> Gabarit : `docs/validation/templates/TPL-M7-PROTO.fr.json` (« Cas, pas et résultats attendus »).
> Statut : **projet du lot M6-29**, à faire approuver par QA dans M7-08. Données : `donnees-essai-m6.md`.
> Règle générale : **aucune transmission réelle**. Les cas « auto » s'exécutent avec les doublures ;
> les cas « manuel » ne s'exécutent qu'en environnement d'essai, après EFVP et ententes écrites.

Légende : **Auto** = test automatisé exécutable en CI ; **Manuel** = script à exécuter et à consigner
avec preuve (capture, rapport) ; statut initial « à exécuter ».

## 1. CESG par AS2 (`cesg_as2`) — simulateur FDA

| Cas | Objectif (REQ) | Préalables | Pas | Résultat attendu | Mode et preuve |
|---|---|---|---|---|---|
| OQ-AS2-01 | Envoi signé et chiffré, MDN synchrone (006, 008) | Paquet signé, certificat de test, simulateur | Mettre en file, laisser le travailleur envoyer | `sending` → `sent_awaiting_mdn` → `mdn_received`, MDN signé vérifié, MIC conforme | Auto `m6-13-as2-e2e.test.ts` |
| OQ-AS2-02 | Accusé de la FDA (Core ID) puis ACK Receipt de Santé Canada (008, 009) | OQ-AS2-01 | Poster les accusés asynchrones à `/inbound/as2` | `gateway_ack` puis `hc_receipt_received`, `hcOfficialReceiptAt` et jour réputé enregistrés | Auto `m6-13`, `m6-14-acks.test.ts` |
| OQ-AS2-03 | Reprises de transport (010, 011) | Simulateur en erreur réseau | Provoquer 3 échecs puis un succès | Au plus 3 reprises, délai exponentiel, même clé d'idempotence ; aucune reprise après le MDN | Auto `m6-12-queue.test.ts` |
| OQ-AS2-04 | Absence d'accusé : pas de renvoi (011) | Simulateur sans ACK | Laisser passer le délai | Alerte et tâche « contacter le CESG » ; aucun nouvel envoi | Auto `m6-12`, `m6-14` |
| OQ-AS2-05 | Rejet de validation par Santé Canada (014) | Courriel de rapport d'échec synthétique | Importer le rapport | `hc_validation_failed`, correction en nouvelle version du paquet | Auto `m6-14-acks.test.ts` |
| OQ-AS2-06 | Barrière du mode direct (002, 004, 022) | Démarches non faites | Demander le mode direct | Refus `DIRECT_MODE_BLOCKED` avec conditions manquantes ; aucun envoi | Auto `m6-04-submissions-gate.test.ts`, `m6-28-acceptance.test.ts` |
| OQ-AS2-M1 | Envoi d'essai planifié avec le centre « HC » (007) | Compte d'essai FDA, certificat enregistré, lettre de non-répudiation | Envoyer un paquet d'essai synthétique ; recevoir MDN, accusé FDA, ACK Receipt | Trois messages reçus et rapprochés ; en-têtes centre et type acceptés | **Manuel**, à exécuter |

## 2. Canada Vigilance par AS2 (`cvp_as2`)

| Cas | Objectif (REQ) | Pas | Résultat attendu | Mode et preuve |
|---|---|---|---|---|
| OQ-CVP-01 | E2B (022, 023) | Demande de M1, mise en file, accusé E2B | `accepted` (AA) ou `rejected` (AE/AR) ; événement `submission.e2b.ack_received` | Auto `m6-16-cvp-e2e.test.ts` |
| OQ-CVP-02 | Jamais de courriel pour un ICSR (024) | Demander `email` pour `HC_CV` | Refus `CHANNEL_NOT_ALLOWED` | Auto `m6-17-email.test.ts` |
| OQ-CVP-03 | Repli télécopieur sans inscription (024, 025) | ICSR sans inscription au TPMO | Canal `fax`, page de garde sans PII, rapport consigné | Auto `m6-19-fax.test.ts`, `m6-04` |
| OQ-CVP-M1 | Profil AS2 propre à CVP (022) | Profil confirmé auprès du TPMO | Envoi d'essai ; MDN et accusé E2B | **Manuel**, drapeau `m6.cvp.profile_confirmed` |

## 3. Mode paquet (USP) et canaux assistés

| Cas | Objectif (REQ) | Pas | Résultat attendu | Mode et preuve |
|---|---|---|---|---|
| OQ-USP-01 | Paquet à téléverser, preuve et accusés (012, 037) | Télécharger, consigner l'envoi avec preuve et fichiers d'accusés | `manual_recorded` → `hc_receipt_received` ; SHA-256 vérifié | Auto `m6-15-package-mode-e2e.test.ts` |
| OQ-EML-01 | Courriel préparé, aucun envoi réel (028, 034, 035) | Mettre en file par courriel sans adresse ni drapeau | `.eml` en WORM, Message-ID, aucun envoi, destinataires vides | Auto `m6-17-email.test.ts`, `m6-28` |
| OQ-EML-02 | Envoi par la doublure seulement avec drapeau, adresses valides, réponse automatique rapprochée | Approuver `m6.email.enabled` (essai), configurer une adresse synthétique | Doublure reçoit 1 courriel ; réponse rapprochée par In-Reply-To ; alerte après 1 h sans réponse | Auto `m6-17` |
| OQ-EML-M1 | Boîte partagée réelle (028) | Adresse de test confirmée par écrit | Envoi manuel depuis la boîte partagée ; dépôt du `.eml` en preuve | **Manuel** |
| OQ-PRT-01 | Portail assisté : numéro de confirmation obligatoire (029, 032, 033) | Mettre en file pour `HC_OCS` ; déposer une preuve sans puis avec numéro | Refus `CONFIRMATION_NUMBER_REQUIRED` puis `manual_recorded` ; responsable `qp_rsd` pour le BSC | Auto `m6-18-portal.test.ts` |
| OQ-FAX-01 | Télécopieur : page de garde sans PII, rapport obligatoire (024) | Mettre en file ; consigner sans puis avec rapport | Refus `FAX_REPORT_REQUIRED` puis `manual_recorded` ; aucun numéro préréglé | Auto `m6-19-fax.test.ts` |
| OQ-FAX-02 | Doublure : rapport contrôlé (numéro, pages, résultat) | Approuver `m6.fax.provider_enabled` (essai) | Rapport en échec : aucun enregistrement, anomalie | Auto `m6-19` |
| OQ-FAX-M1 | Fournisseur de télécopie (démarche 12) | Fournisseur choisi, numéro de test | Envoi d'essai ; rapport du fournisseur rapproché | **Manuel**, hors portée tant que le fournisseur n'est pas choisi |

## 4. Pannes, rapprochement, échéances, veille

| Cas | Objectif (REQ) | Résultat attendu | Mode et preuve |
|---|---|---|---|
| OQ-OUT-01 | Panne et repli (011, 024) | Tâche de repli immédiate si l'échéance amont < 24 h ; repli lié ; refusé après le MDN | Auto `m6-20-outages.test.ts`, `m6-fallback.test.ts` |
| OQ-REC-01 | Rapprochement J-1 et revue signée (008, 036) | Anomalies, tâches, signature `reviewed`, échéance respectée ; export CSV/PDF audité | Auto `m6-21-reconcile.test.ts`, `m6-reconcile.test.ts` |
| OQ-DL-01 | Règles d'échéance et jour réputé (009, 029, 032) | 16 h 59 / 17 h 00 HE, fins de semaine, fériés ; `M6_CUTOFF_RISK`, `M6_PORTAL_PROOF` | Auto `m6-22-deadlines.test.ts` |
| OQ-WCH-01 | Veille des versions REP (015) | Aucune lecture sans drapeau ; alerte sur changement ; tâche manuelle sur échec | Auto `m6-27-rep-watch.test.ts`, `m6-watch.test.ts` |
| OQ-UI-01 | Écrans FR/EN, WCAG 2.1 AA | Aucune violation axe-core ; état, échéance, responsable, prochaine action visibles | Auto `m6-profil-dossiers`, `m6-paquet`, `m6-transmissions`, `m6-dashboard` (Playwright) |

## 5. Critères de passage

- Tous les cas « Auto » verts en CI ; tous les cas « Manuel » exécutés, preuves consignées et revues par
  `qa` avant toute levée du mode direct ; écart ouvert = déviation de validation (`ecarts-m6.md`).
