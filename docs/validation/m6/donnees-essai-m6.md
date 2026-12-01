# Données d'essai de M6

> Jeu de données **entièrement synthétique** pour les scripts OQ (`protocoles-oq-m6.md`). Version
> lisible par machine : `donnees-essai-m6.json`. Aucun renseignement personnel, aucune adresse,
> aucun numéro de télécopieur, aucune URL ni aucun identifiant réel de Santé Canada, de la FDA ou de
> Canada Vigilance. Les adresses `*.invalid` et `*.test` sont réservées (RFC 2606) et non routables.

## Identifiants et références

| Élément | Valeur synthétique |
|---|---|
| Numéro de dossier non-eCTD | `p123456` |
| Numéro de dossier eCTD | `e123456` |
| Numéro de compagnie REP | `SYNTH-0001` |
| Domaine des Message-ID | `biovigil.invalid` |
| Courriel de destinataire d'essai | `licences.synth@exemple.test` (à ne configurer qu'en essai) |
| Numéro de télécopieur d'essai | `(555) 010-0199` (non attribué) |
| Numéro de confirmation de portail | `CSPS-2026-000123` |
| Référence source (idempotence) | `m4:synth:<uuid>`, `asr:synth:2027` |

## Scénarios

| Scénario | Entrée | Résultat attendu |
|---|---|---|
| S1 — ASR par le CESG | `HC_PDD`, aucun indice de canal, 1 PDF synthétique | Canal `CESG_USP`, mode `package`, tâche de numéro de dossier |
| S2 — Licence du BSC par courriel | `HC_OCS`, `email`, signataire `qp_rsd` | `.eml` en WORM, `manual_pending`, aucun envoi |
| S3 — Perte ou vol par le portail | `HC_OCS`, `portal` | Tâche assistée, responsable `qp_rsd`, preuve avec numéro de confirmation |
| S4 — ICSR sans inscription | `HC_CV`, indice `email` | Refus `CHANNEL_NOT_ALLOWED` ; repli `fax` accepté |
| S5 — Paquet signé | Paquet validé, esign simulé | Verrouillé ; modification refusée `PACKAGE_LOCKED` |
| S6 — Panne du courriel | Panne `email`, échéance amont dans 10 h | Tâche de repli immédiate ; repli `fax` lié |
| S7 — Jour réputé | ACK Receipt à 16 h 59 et 17 h 00 HE ; vendredi, samedi, veille de jours fériés | Jour même, sinon prochain jour ouvrable `CA_FED` + `ON` |
| S8 — Changement REP | Page synthétique : RT 2.1 puis 2.2 | Observation `changed`, tâche de revue |
| S9 — Rapprochement | Transmission `manual_pending` la veille, accusé non rapproché | Anomalies `missing_delivery_proof`, `unmatched_acknowledgement` |

## Fichiers de preuve

Les PDF, `.eml`, rapports de télécopie et captures utilisés par les tests sont générés à la volée par
les doublures (`apps/api/src/m6-submissions/test-support`, `packages/gateway/src/validation/pdf/synthetic.ts`) ;
aucun fichier réel n'est versé au dépôt.
