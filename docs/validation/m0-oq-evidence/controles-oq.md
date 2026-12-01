# Contrôles de validation propres à M0 (spec M0 §12.2) : exécution et export

REQ-M0-002, REQ-M0-004. Chaque contrôle est exécuté par des tests automatisés dont le titre porte
l'identifiant `@REQ-M0-NNN` ; l'état par REQ vient de la matrice
(`docs/validation/traceability/matrix.json`), régénérée à chaque pipeline.

| Contrôle | Méthode | Fréquence | REQ | Où |
|---|---|---|---|---|
| Intégrité de la chaîne d'audit | Recalcul des hachages + ancrages WORM | Quotidienne 02:00 HE + à la demande | REQ-M0-020, REQ-M0-022 | `packages/audit`, `apps/worker/test/audit.test.ts` |
| Immuabilité technique | `UPDATE`/`DELETE` refusés au rôle applicatif | CI + OQ | REQ-M0-021 | `packages/audit/test` |
| Lien signature-version | `HASH_MISMATCH` après modification ; réauthentification | CI + OQ | REQ-M0-027, REQ-M0-030 | `packages/esign` |
| Fuite de PII | Jeux « canari » dans journaux, erreurs, index, événements | CI | REQ-M0-060 | `apps/api/tests/acceptance/m0` |
| Calcul des échéances | Propriétés + table de cas | CI | REQ-M0-064, REQ-M0-065, REQ-M0-066 | `packages/deadlines` |
| Sauvegarde et restauration | Restauration isolée, chaîne vérifiée, comptes comparés | Trimestrielle | REQ-M0-044, REQ-M0-045 | `apps/worker/test/restore-test.test.ts` |
| Lisibilité des archives | Échantillon de PDF/A rouvert, revalidé, comparé | Annuelle | REQ-M0-046 | `apps/worker/test/archive-readability.test.ts` |
| Traçabilité | Aucun REQ confirmé sans test | CI | REQ-M0-002 | `apps/api/tests/acceptance/m0/tracabilite.acceptance.test.ts` |
| Autorisations négatives | 401 sans identité, 403 sans permission | CI | REQ-M0-009 | `apps/api/tests/acceptance/m0/securite.acceptance.test.ts` |
| Signaux Loi 25 | Démasquages massifs, hors heures, échecs | CI | REQ-M0-056 | `apps/api/tests/acceptance/m0/confidentialite.acceptance.test.ts` |
| Incidents techniques | 3 échecs → `core.system.incident_detected` | CI | REQ-M0-051 | `apps/api/tests/acceptance/m0/securite.acceptance.test.ts` |
| Catégorisation GAMP | Plan de validation | Plan | REQ-M0-001 | `plan-de-validation.md` |

Résultats : `pnpm test` (JUnit) puis `pnpm --filter @biovigil/tools-traceability generate` ; la
matrice porte, pour chaque REQ, les tests et leur dernier résultat. Les contrôles de sauvegarde,
de lisibilité des archives et d'inventaire sont rejoués à la qualification sur l'environnement cible.
