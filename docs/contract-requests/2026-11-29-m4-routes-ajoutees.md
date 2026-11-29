# Demande de contrat — M4 — Routes, champs et codes ajoutés par l'implémentation

- **Demandeur** : M4 (lots M4-04 à M4-21), 2026-11-29.
- **Modules impactés** : M0 (revue CODEOWNERS, codes d'erreur, conservation), M4, M6.

## 1. Routes servies hors du catalogue `M4_ROUTES` (63 routes)

Servies par `apps/api/src/m4-recalls/**` ; **proposé** : un tableau `M4_ADDED_ROUTES` (modèle de
`M0_ADDED_ROUTES`) pour l'OpenAPI.

- Lectures : `GET /complaints`, `/complaints/{id}`, `/hha/{id}`, `/recalls/{id}/consignees`,
  `/shortages`, `/shortages/{id}`, `/rsd/incidents`, `/rsd/incidents/{id}`,
  `/rsd/incidents/{id}/report?lang=`, `/rsd/incidents/{id}/deadlines-to-waive`,
  `/rsd/destructions/{id}`, `/rsd/monthly-reports/{id}`, `/returns/{id}`, `/recalls/{id}/frm0356?lang=`,
  `GET /work-items` (schéma `m4WorkItemListSchema`, ajouté).
- Défis de signature (instantané calculé côté serveur) : `POST /complaints/{id}/close/challenge`,
  `/hha/{id}/decide/challenge`, `/recalls/{id}/{launch|end|close}/challenge`,
  `/recalls/{id}/consignees/freeze/challenge`, `/rsd/incidents/{id}/{action}/challenge`,
  `/shortages/{id}/dismiss/challenge`, `/discontinuations/challenge`,
  `/rsd/destructions/{id}/{request|declaration}/challenge`, `/rsd/physical-counts/challenge`,
  `/rsd/monthly-reports/{id}/sign/challenge`, `/returns/{id}/qa-decision/challenge`,
  `/written-orders/challenge`.
- Actions : `POST /complaints/{id}/capa`, `/recalls/{id}/communications`,
  `/recalls/{id}/phone-notice`, `/recalls/{id}/final-report`,
  `/rsd/monthly-reports/{id}/lines/{lineId}/incident`, `/rsd/loss-thresholds/{id}` (création avec
  identifiant), `/rsd/loss-thresholds/{id}/approve`, accusé public `POST /recall-acks/{token}`.

## 2. Champs hors des schémas stricts

- Qualification d'une perte explicable : `operationQtyUnits` (base du pourcentage) — absent de
  `m4RsdIncidentQualifyBodySchema` ; sans lui, le pourcentage n'est pas calculable (refus prudent).
- Demande de destruction : `signerPersonId` (personne désignée RQ/RQS qui signe, §4 contrôle 1).
- Déclaration de destruction : `wetInkAttachmentId` (signature manuscrite numérisée, QO-33).
- Lien utilisateur → `Person` : absent du socle ; M4 reçoit la personne dans le corps.

## 3. Codes d'erreur 422

La spec M4 §7 prévoit des 422 ; le socle n'en a pas. Rendus en `VALIDATION` (400) avec
`details.reason` (`M4_ERROR_REASONS`). **Proposé** : un code `UNPROCESSABLE` (422) au socle.

## 4. Classe de conservation

`M4_SUPPLY_RETENTION_NO_PURGE` (REQ-M4-071 : au moins le plus long de « DLU + 1 an » et « 2 ans »,
aucune purge automatique dans M4) : à inscrire au registre 04 §2.

## 5. M6 (constats du test D3 de bout en bout, INT-02/INT-03)

- L'assembleur de paquet de M6 exige un dossier (`DOSSIER_NOT_FOUND`), même pour un courriel au
  ROEB ou au BSC : **proposé** : paquet sans dossier pour les autorités `HC_ROEB`, `HC_OCS`,
  `HC_SHORTAGES`, `RAMQ`.
- Le compte de service `svc_m4` doit détenir `core.deadline.read` (M6 lit l'échéance amont avec le
  contexte de l'appelant).
- `HC_SHORTAGES` n'admet que `portal` : l'avis au ministre (C.01.014.7, C.01.014.71) par courriel
  (QO-45) n'a pas de canal ; M4 n'envoie pas d'indice de canal.

- **Décision M0** : **AM** (orchestrateur, 2026-11-29). §1 et §2 : routes et champs ajoutés au contrat M4 (`M4_ADDED_ROUTES`, changeset mineur `m4-23-routes-ajoutees`). §3 : **refusé** — aucun code 422 au socle ; les refus restent en 400 `VALIDATION` avec `details.reason`. §4 : classe `M4_SUPPLY_RETENTION_NO_PURGE` inscrite au registre 04 §2 (ligne 167, INT-10). §5 : accepté — paquet sans dossier pour les canaux sans dossier (courriel, télécopie, courrier, portail ; eCTD exclu), `core.deadline.read` accordé au compte de service de M4 (`svc_m4_supply`, jeu `seed/synthetic-cross`), `HC_SHORTAGES` admet le courriel en repli (QO-45) et M4 envoie l’indice `email` pour l’avis au ministre. Mis en œuvre par le lot M4-23.
