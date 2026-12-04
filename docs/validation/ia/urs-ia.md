# Exigences utilisateur de la rédaction assistée du RSA (IA-01) — URS

> Lot IA-01 L8, 2026-12-04. Source : `docs/specs/ia/IA-01_redaction_assistee_RSA.md` §13 (registre
> lu par l'outil de traçabilité) et §0 à §9. Gabarit : `TPL-M7-URS`. Propriétaire fonctionnel :
> `pv_head` ; propriétaire de l'indicateur : `qa`. Données synthétiques seulement.

## Besoin

Le spécialiste PV prépare chaque année le rapport de synthèse annuel (RSA) de Santé Canada au format
Biomed (`hc_asr`, gabarit `TPL-M2-ASR-HC`). L'assistant propose un **brouillon** des seules parties
narratives (sections 1, 2, 3, 6.1 à 6.7, 7, 8, 9), à partir de sources publiques enregistrées
(monographie, résumés PubMed, avis de Santé Canada) et des agrégats de l'instantané de M2. Un humain
relit, corrige, fait la QA et signe. L'assistant est **facultatif** : le RSA se rédige toujours à la
main.

## Principes (IA-01 §0)

1. L'IA propose, l'humain décide : suggestions bloquantes, aucune signature ni changement de statut par l'IA.
2. Pas de chiffre inventé : chiffres déterministes de M2 seulement, vérifiés par du code.
3. Pas de citation, pas de phrase : chaque phrase cite un passage mot pour mot, vérifié par le serveur.

## Exigences (REQ-IA)

| URS | REQ | Exigence (résumé) | Criticité | Vérification |
|---|---|---|---|---|
| URS-IA-001 | REQ-IA-001 | L'assistant est désactivé par défaut : indicateur m2.ai.asr_drafting.enabled = false (approbateur qa), fournisseur disabled, plafonds de jetons à 0, interrupteur d'environnement AI_DRAFTING_KILL_SWITCH. Indicateur éteint ou… | élevée | acceptation, unitaire, e2e |
| URS-IA-002 | REQ-IA-002 | L'accès est contrôlé par permission : m2.ai_draft.request (demander, régénérer), m2.ai_draft.review (relire, ouvrir les citations), m2.ai_draft.qa (QA), m2.ai_draft.read (lire), m2.ai_draft.ingest (enregistrer une source),… | élevée | acceptation, unitaire |
| URS-IA-003 | REQ-IA-003 | Seuls les types d'entrée de la liste blanche (pubmed_abstract, pmc_oa_passage, monograph_passage, hc_public_notice, snapshot_aggregate) sont envoyés au modèle ; tout autre type (cas individuel, line listing, Embase, PDF sous… | élevée | acceptation, unitaire |
| URS-IA-004 | REQ-IA-004 | Tout paquet, passage ou consigne de régénération qui contient une PII présumée (âge, initiales, date de naissance, NAM, coordonnées d'un patient) est refusé avant l'appel, pour tout fournisseur, interne compris ; le refus ne… | élevée | acceptation, unitaire |
| URS-IA-005 | REQ-IA-005 | L'utilisateur voit la liste des sources candidates avant la génération et peut en décocher ; une source décochée n'est jamais envoyée au modèle. | moyenne | acceptation, unitaire, e2e |
| URS-IA-006 | REQ-IA-006 | Aucun chiffre produit par l'IA : une phrase qui contient un nombre, une date ou une dose absent des passages cités et des agrégats de l'instantané est rejetée par le vérificateur ; les sections 4, 5, 7.1, la revue et les… | élevée | acceptation, unitaire |
| URS-IA-007 | REQ-IA-007 | Pas de citation, pas de phrase : chaque phrase cite au moins un passage du paquet par un extrait mot pour mot (sous-chaîne exacte après normalisation des espaces) ; sinon elle est rejetée et le motif consigné. Au-delà du seuil… | élevée | acceptation, unitaire |
| URS-IA-008 | REQ-IA-008 | Le texte de l'IA n'entre dans le rapport qu'en suggestions (auteur « Assistant IA ») ; une suggestion non acceptée ni refusée bloque la relecture de la section et la mise en revue. Le compte de service n'écrit que ces… | élevée | acceptation, unitaire, e2e |
| URS-IA-009 | REQ-IA-009 | Chaque section IA suit les statuts *Brouillon IA* → *En relecture* → *Relue* → *QA faite*, en ajout seulement ; *QA faite* exige la liste de contrôle du registre (m2.ai.review.qa_checklist, cinq items acceptés le 2026-12-04, QO-IA-10) entièrement confirmée, contrôles… | élevée | acceptation, unitaire, e2e |
| URS-IA-010 | REQ-IA-010 | Séparation des tâches : la personne qui marque une section *Relue* ne peut pas la marquer *QA faite* ; la QA exige m2.ai_draft.qa. | élevée | acceptation, unitaire, e2e |
| URS-IA-011 | REQ-IA-011 | Barrière avant la revue : le RSA ne passe pas in_review (défi de signature authored compris) tant qu'une section IA n'est pas *QA faite*, qu'une suggestion reste à traiter, que l'annexe 7 n'est pas à jour ou qu'une génération… | élevée | acceptation, unitaire, e2e |
| URS-IA-012 | REQ-IA-012 | L'IA ne signe jamais et ne change aucun statut ; les signatures authored, reviewed et approved restent humaines (@biovigil/esign) et portent la mention « Rédaction assistée par IA » au manifeste de signature, inscrite à l'enregistrement seulement : jamais rendue dans le rapport remis à Santé Canada (QO-IA-07, 2026-12-04) | élevée | acceptation, unitaire, e2e |
| URS-IA-013 | REQ-IA-013 | La visionneuse ouvre la source d'une citation à la page exacte, passage surligné (non dépendant de la couleur seule), sous un fil de section (source › section › sous-section · p. N) ; citations atteignables au clavier,… | moyenne | unitaire, e2e |
| URS-IA-014 | REQ-IA-014 | Intégrité : la visionneuse recalcule l'empreinte du passage et affiche « Extrait vérifié » ou « Source modifiée depuis la rédaction » ; le PDF d'une source n'est servi que si son empreinte correspond à celle enregistrée. | élevée | unitaire, e2e |
| URS-IA-015 | REQ-IA-015 | Piste d'audit (audit.record, même transaction) de la demande, du paquet envoyé (types, identifiants et empreintes des passages, jamais le texte), du modèle et de sa version, de la version des consignes, des jetons, de la… | élevée | acceptation, unitaire |
| URS-IA-016 | REQ-IA-016 | Rendu final (DOCX, PDF/A) : seules les citations d'articles (pubmed_abstract, pmc_oa_article) sortent, en (n) numérotés comme l'annexe 7 (Vancouver, générée à partir des citations, pas par l'IA) ; les autres citations sont… | moyenne | unitaire, acceptation |
| URS-IA-017 | REQ-IA-017 | Fournisseur auto-hébergé (options B/C) : interne, hôte en liste blanche, HTTPS sauf hôte interne explicitement permis, aucune redirection, jeton porteur lu dans l'environnement (jamais au registre), reprises bornées ; sortie… | élevée | unitaire, acceptation, OQ |
| URS-IA-018 | REQ-IA-018 | Régénérer une section est une action tracée : la consigne libre est traitée comme donnée et contrôlée par la garde, seule son empreinte est conservée ; les suggestions IA non acceptées sont retirées, le texte accepté reste, et… | moyenne | acceptation, unitaire |

Total : 18 exigences, toutes « exigence interne » (statut `confirmed` au registre : test exigé).
Texte complet, base et source : IA-01 §13. Couverture : `matrice-ia.md`.

## Hors périmètre

- Appel réel à un modèle en CI ou en démonstration (`FakeProvider` seulement).
- Transmission du RSA à Santé Canada (circuit M2/M6 inchangé, sur demande seulement).
- Texte intégral d'articles sous licence, Embase, cas individuels, line listing (exclus, REQ-IA-003).

## Questions ouvertes liées

QO-IA-01 à QO-IA-11 (IA-01 §11, `docs/specs/annexes/QUESTIONS_OUVERTES.md`). Les valeurs prudentes
s'appliquent tant qu'elles ne sont pas fermées (indicateur désactivé, fournisseur `disabled`,
plafonds à 0).
