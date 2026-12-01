# Calendrier d'évaluation périodique et rapports d'entrée

REQ-M0-006 (Annexe 11 §4.11). L'évaluation périodique est propriétaire de M7 (`M7_PERIODIC_REVIEW`) ;
M0 fournit les rapports d'entrée. **Fréquence annuelle proposée, à confirmer par M7** (valeur
prudente retenue : la plus courte en cas de doute).

| Rapport d'entrée | Source M0 | Fréquence de production |
|---|---|---|
| Accès : comptes, rôles, revues | Rapport d'accès signé (`access-report`) | Trimestrielle (`M7_ACCESS_REVIEW`, 90 j) |
| Audit : vérifications de chaîne, incidents | `core.audit.chain_verified` / `chain_verification_failed` | Quotidienne ; synthèse annuelle |
| Incidents | `core.system.incident_detected`, signaux de confidentialité | Continue ; synthèse annuelle |
| Changements | Demandes de changement et de contrat (`docs/contract-requests`) | À chaque changement ; synthèse annuelle |
| Sauvegardes et restaurations | Rapports `TPL-CORE-RESTORE-TEST` | Trimestrielle (`M7_RESTORE_TEST`, 90 j) |
| Lisibilité des archives | `CORE_ARCHIVE_READABILITY_CHECK` | Annuelle |

Calendrier proposé : première évaluation 12 mois après la mise en service, puis annuelle ; toute
évaluation est aussi déclenchée après un changement majeur du système.
