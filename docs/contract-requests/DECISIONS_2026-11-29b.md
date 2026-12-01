# Décisions de l'orchestrateur (arbitre M0) — montage des modules métier (2026-11-29)

Demande : `2026-11-29-int-api-montage-m1-m6.md` et `2026-11-29-m1-m6-ack-payload.md`.

| Point | Décision | Détail |
|---|---|---|
| Jetons globaux (signatures, échéances, tâches, PII, transactions, jours fériés) | **A** | `CoreModule` exporte globalement tous les `CORE_SERVICE_TOKENS` (dont `TransactionRunner`, `HolidayProvider`, `PiiCrypto`). Les modules métier les injectent ; aucun module métier ne construit lui-même un service du socle. |
| Où s'exécutent les consommateurs d'événements des modules métier | **AM** | **Un seul relais d'outbox** (dans le travailleur). Le relais route chaque livraison vers une **file BullMQ par module consommateur** (`events:<module>`). Le **processus API** héberge les consommateurs des modules métier (M1 à M8) ; le travailleur héberge ceux de M0. Aucun relais dans l'API. Variable `API_EVENT_CONSUMERS=on` (défaut `on` hors tests). |
| Processeur de `M6TransmissionQueue` | **AM** | Hébergé par le processus API (même raison : le code M6 vit dans `apps/api`). Le travailleur garde les tâches planifiées du socle. Une extraction en paquets de modules (`packages/m6-…`) est **différée** (D). |
| Rendu d'un document M0 téléversé (XML E2B) | **A** | Un fichier déposé (`source.kind = upload`) reçoit une rendition `original` (format du fichier) ; M6 lit le XML par cette rendition. |
| `tests/*` dans `pnpm-workspace.yaml` | **A** | Ajouté si `tests/e2e-cross` devient un paquet. |
| ACK : M1 relit ACK.B (n° AER) | **A** | M6 expose `GET /api/v1/m6/acks/{id}/content` (compte de service du module source, audité). |
| Abonnement de M1 à `submission.receipt.confirmed` | **A** | M1 marque `met` sur `submission.e2b.ack_received` (porte `hcOfficialReceiptAt`) **ou** `receipt.confirmed`, idempotent ; le registre 04 §3.3 est complété. |

## M7 (2026-11-29)

| Point | Décision | Détail |
|---|---|---|
| Dérogations de la barrière CI (`docs/validation/traceability/derogations.json`) | **A** | Cliquet accepté : la liste ne peut que diminuer ; tout ajout exige l'accord de l'AQ ; la **barrière de déploiement** les ignore (aucune mise en production avec un REQ confirmé non testé). Objectif : liste vide avant INT-04. |
| `vsrVersionId` dans le corps de `/vsr/sign` | **A** | Contrat M7. |
| `DocumentService.getVersion` | **A** | Contrat socle (lecture seule), implémenté par `@biovigil/documents`. |
| `conditionalRoles` dans `permissionDefSchema` | **A** | Contrat socle ; le chargeur de l'API l'accepte ; M7 rétablit ses permissions complètes. |
| Classe de conservation des enregistrements M7 | **AM** | `M7_QUALITY_RECORDS_INDEFINITE` (conservation indéterminée, prudent, QO-64) inscrite au registre 04 comme classe de conservation (INT-10) en attendant la SOP de Biomed. |

## M1 (2026-11-29, soir)

| Demande | Décision | Détail |
|---|---|---|
| `2026-11-29-m1-esign-retour-module.md` (retour de réauthentification vers l'écran métier) | **A** | Champ facultatif `returnTo` (chemin relatif interne seulement, liste blanche de préfixes `/{locale}/…`, jamais d'URL absolue) dans le contexte de signature M0. |
| `2026-11-29-m1-literature-descripteurs.md` (descripteurs structurés pour `POST /cases/from-literature`) | **AM** | Descripteurs structurés **facultatifs** ajoutés au corps (patient identifiable, déclarant, produit, réaction). S'ils manquent, le cas est créé en `validity_pending` avec une tâche de revue (aucune validité présumée) : valeur prudente. |

## INT-FINAL (2026-12-01)

| Demande | Décision | Détail |
|---|---|---|
| `2026-12-01-int-m6-preuve-envoi-manuel.md` §1 | **A (option A)** | `entity_state` ajouté aux `evidenceKinds` de `M6_PORTAL_PROOF` ; référence `transmission:<id>:delivery_proof:<fileId>` (preuve WORM consignée et auditée par M6). |
| idem §2 (`M6_CUTOFF_RISK`) | **A** | Forme `offset_before` (« au moins N avant » l'échéance amont) au registre 04 §2 et dans `deadlines/m6.ts` ; le correctif provisoire qui ignorait l'erreur dans `onReceipt` est retiré. |
| Jour 0 en heure de l'Est (`M6_PORTAL_PROOF`, `M6_FALLBACK_SWITCH`) | **A** | Correctif d'INT confirmé. |
