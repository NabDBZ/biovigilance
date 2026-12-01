# Spécification fonctionnelle de M6 — extrait FS

> Document généré le 2026-11-30 par le lot M6-29 à partir de `packages/contracts/src/m6 (routes, règles, drapeaux, permissions) et M6_soumissions.md §3`. Gabarit : `TPL-M7-VP (périmètre)`. Données synthétiques seulement ; aucune adresse, aucun numéro ni aucune URL réels de Santé Canada, de la FDA ou de Canada Vigilance. Régénérer à chaque version (lot M7-08).

## Machine à états de la transmission (§3.3)

États : `queued`, `sending`, `failed_transport`, `sent_awaiting_mdn`, `mdn_received`, `gateway_ack`, `hc_receipt_received`, `hc_validation_failed`, `accepted`, `rejected`, `manual_pending`, `manual_recorded`, `cancelled`. Aucun renvoi automatique après le MDN (REQ-M6-011) ; une seule transaction en vol par dossier (REQ-M6-010) ; jour réputé de réception : avant 17 h HE un jour ouvrable `CA_FED` + `ON`, sinon le jour ouvrable suivant (REQ-M6-009).

## API (53 routes sous `/api/v1/m6`)

| Méthode | Chemin | Permission | Événements |
|---|---|---|---|
| GET | `/company-profile` | `m6.profile.read` | — |
| PUT | `/company-profile` | `m6.profile.manage` | `submission.company_profile.updated` |
| POST | `/company-profile/contacts` | `m6.profile.manage` | `submission.contact.changed` |
| PATCH | `/company-profile/contacts/{id}` | `m6.profile.manage` | `submission.contact.changed` |
| DELETE | `/company-profile/contacts/{id}` | `m6.profile.manage` | `submission.contact.changed` |
| GET | `/dossiers` | `m6.profile.read` | — |
| POST | `/dossiers` | `m6.dossier.manage` | `submission.dossier.created` |
| GET | `/dossiers/{id}` | `m6.profile.read` | — |
| POST | `/dossier-id-requests` | `m6.dossier.manage` | `submission.dossier_id.requested` |
| POST | `/submissions` | `m6.submission.request` | `submission.request.received` |
| GET | `/submissions` | `m6.submission.read` | — |
| GET | `/submissions/{id}` | `m6.submission.read` | — |
| GET | `/packages/{id}` | `m6.submission.read` | — |
| POST | `/packages/{id}/rep-xml` | `m6.package.prepare` | — |
| POST | `/packages/{id}/assemble` | `m6.package.prepare` | `submission.package.assembled` |
| POST | `/packages/{id}/validate` | `m6.package.prepare` | `submission.package.validated`, `submission.package.validation_failed` |
| POST | `/packages/{id}/findings/{findingId}/accept` | `m6.finding.accept` | — |
| POST | `/packages/{id}/sign` | `m6.package.sign` | `submission.package.signed` |
| GET | `/packages/{id}/download` | `m6.package.download` | — |
| POST | `/packages/{id}/transmit` | `m6.transmission.send` | `submission.transmission.queued` |
| GET | `/transmissions` | `m6.transmission.read` | — |
| GET | `/transmissions/export` | `m6.journal.export` | — |
| GET | `/transmissions/{id}` | `m6.transmission.read` | — |
| POST | `/transmissions/{id}/manual-record` | `m6.transmission.send` | `submission.transmission.sent`, `submission.ack.received` |
| POST | `/transmissions/{id}/cancel` | `m6.transmission.cancel` | `submission.transmission.cancelled` |
| POST | `/transmissions/{id}/fallback` | `m6.transmission.fallback` | `submission.transmission.fallback_started` |
| POST | `/inbound/as2` | `public` | `submission.ack.received` |
| POST | `/acknowledgements/import` | `m6.acknowledgement.manage` | `submission.ack.received` |
| POST | `/acknowledgements/{id}/match` | `m6.acknowledgement.manage` | `submission.receipt.confirmed`, `submission.hc.validation_rejected`, `submission.e2b.ack_received` |
| GET | `/channels` | `m6.channel.read` | — |
| GET | `/channels/{id}` | `m6.channel.read` | — |
| PUT | `/channels/{id}` | `m6.channel.configure` | `submission.channel.mode_changed` |
| POST | `/channels/{id}/approve-direct` | `m6.channel.approve_direct` | `submission.channel.mode_changed` |
| GET | `/certificates` | `m6.channel.read` | — |
| POST | `/certificates` | `m6.certificate.manage` | `submission.certificate.registered` |
| GET | `/enrollments` | `m6.profile.read` | — |
| GET | `/enrollments/{kind}` | `m6.profile.read` | — |
| PUT | `/enrollments/{kind}` | `m6.enrollment.manage` | `submission.enrollment.status_changed` |
| GET | `/outages` | `m6.transmission.read` | — |
| POST | `/outages` | `m6.outage.manage` | `submission.channel.outage_declared` |
| PATCH | `/outages/{id}/close` | `m6.outage.manage` | `submission.channel.outage_closed` |
| GET | `/reconciliations` | `m6.reconciliation.review` | — |
| POST | `/reconciliations/{id}/review` | `m6.reconciliation.review` | `submission.reconciliation.reviewed` |
| GET | `/dashboard` | `m6.dashboard.read` | — |
| POST | `/packages/{id}/sign-challenge` | `m6.package.sign` | — |
| POST | `/packages/{id}/ectd-sequence` | `m6.package.prepare` | `submission.package.assembled`, `submission.package.validated`, `submission.package.validation_failed` |
| GET | `/packages/{id}/validation-runs` | `m6.submission.read` | — |
| GET | `/dossier-id-requests` | `m6.profile.read` | — |
| POST | `/dossier-id-requests/{id}/assign` | `m6.dossier.manage` | — |
| GET | `/transmissions/{id}/assistance` | `m6.transmission.read` | — |
| GET | `/board` | `m6.dashboard.read` | — |
| GET | `/rep-versions` | `m6.profile.read` | — |
| POST | `/rep-versions` | `m6.profile.manage` | — |

## Règles d'échéance techniques (11)

| Règle | Forme | Rappels | Type de tâche | Preuve |
|---|---|---|---|---|
| `M6_CESG_HC_ACK_OVERDUE` | hours (4) | 1 | `m6.cesg.contact_hc` | submission_ack |
| `M6_MDN_OVERDUE` | hours (1) | 0 | `m6.fda.contact_esg_helpdesk` | submission_ack |
| `M6_E2B_ACK_OVERDUE` | hours (24) | 1 | — | submission_ack |
| `M6_CUTOFF_RISK` | offset_before (1 j) | 2 | — | entity_state |
| `M6_DOSSIER_ID_WINDOW` | offset_before (10) | 3 | `m6.dossier_id.request` | entity_state |
| `M6_CERT_EXPIRY` | offset_before (7) | 4 | `m6.certificate.renew` | entity_state |
| `M6_SHORTAGES_PASSWORD` | calendar_days (90) | 2 | `m6.shortages.reset_password` | manual_with_document |
| `M6_PORTAL_PROOF` | business_days (1) | 1 | `m6.portal.record_proof` | manual_with_document |
| `M6_FALLBACK_SWITCH` | hours (24) | 0 | `m6.fallback.switch` | entity_state |
| `M6_REP_VERSION_WATCH` | calendar_days (7) | 0 | `m6.rep.review_versions` | entity_state |
| `M6_RECONCILIATION_DAILY` | calendar_days (1) | 0 | `m6.reconciliation.review` | entity_state |

## Drapeaux de configuration (valeur prudente : désactivé) (9)

| Drapeau | Approbateur | Motif | Question ouverte |
|---|---|---|---|
| `m6.direct_mode.enabled` | qa | aucun connecteur qualifié (OQ/PQ M7) : mode paquet seul | QO-25 |
| `m6.cesg_api.hc_routing_confirmed` | regulatory_affairs | portée HC de l’API NextGen non confirmée | QO-25 |
| `m6.cvp.profile_confirmed` | regulatory_affairs | profil AS2 CVP à obtenir du TPMO | QO-01 |
| `m6.email.enabled` | admin_system | boîte partagée M365 et EFVP non faites : aucun envoi réel | QO-52 |
| `m6.fax.provider_enabled` | admin_system | fournisseur de télécopie non choisi : saisie manuelle consignée | QO-58 |
| `m6.ectd.rules_confirmed` | regulatory_affairs | règles eCTD non lues : constats à justifier | QO-27 |
| `m6.nonectd.extensions_confirmed` | regulatory_affairs | liste A08 non fournie par la spec | QO-27 |
| `m6.pdf.hc_mapping_confirmed` | regulatory_affairs | détail B01 à B49 non lu | QO-27 |
| `m6.rep_watch.fetch_enabled` | regulatory_affairs | lecture du site public non qualifiée : vérification manuelle | — |

## Permissions (23)

| Permission | Rôles par défaut |
|---|---|
| `m6.profile.read` | admin_system, pv_head, pv_specialist, qp_rsd, qa, regulatory_affairs, medical_reviewer, read_only_auditor |
| `m6.profile.manage` | pv_head, regulatory_affairs |
| `m6.dossier.manage` | pv_head, regulatory_affairs |
| `m6.submission.request` | regulatory_affairs |
| `m6.submission.read` | admin_system, pv_head, pv_specialist, qp_rsd, qa, regulatory_affairs, medical_reviewer, read_only_auditor |
| `m6.package.prepare` | pv_head, pv_specialist, qp_rsd, regulatory_affairs |
| `m6.finding.accept` | pv_head, qp_rsd, regulatory_affairs |
| `m6.package.sign` | pv_head, qp_rsd, regulatory_affairs |
| `m6.package.download` | pv_head, pv_specialist, qp_rsd, regulatory_affairs |
| `m6.transmission.read` | admin_system, pv_head, pv_specialist, qp_rsd, qa, regulatory_affairs, medical_reviewer, read_only_auditor |
| `m6.transmission.send` | pv_head, pv_specialist, qp_rsd, regulatory_affairs |
| `m6.transmission.cancel` | pv_head, qp_rsd, regulatory_affairs |
| `m6.transmission.fallback` | pv_head, qp_rsd, regulatory_affairs |
| `m6.journal.export` | pv_head, qp_rsd, qa, regulatory_affairs, read_only_auditor |
| `m6.acknowledgement.manage` | regulatory_affairs |
| `m6.channel.read` | admin_system, pv_head, qp_rsd, qa, regulatory_affairs, read_only_auditor |
| `m6.channel.configure` | admin_system, regulatory_affairs |
| `m6.channel.approve_direct` | qa |
| `m6.certificate.manage` | admin_system |
| `m6.enrollment.manage` | admin_system, regulatory_affairs |
| `m6.outage.manage` | admin_system, pv_head, qp_rsd, regulatory_affairs |
| `m6.reconciliation.review` | pv_head, qa, regulatory_affairs |
| `m6.dashboard.read` | admin_system, pv_head, pv_specialist, qp_rsd, qa, regulatory_affairs, medical_reviewer, read_only_auditor |
