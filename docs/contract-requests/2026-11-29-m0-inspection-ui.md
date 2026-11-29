# Demande de contrat — M0 : espace inspecteur et revue de l'audit (lot M0-22)

**Module demandeur** : M0 (socle) · **Date** : 2026-11-29 · **Contrat** : `@biovigil/contracts` 0.3.x

## Besoin

L'écran E14 (`/inspection/[id]`) et le scénario REQ-M0-023 exigent qu'un inspecteur
(`read_only_auditor`, sans `core.inspection.manage`) consulte **sa** session et que ses exports de
la piste d'audit soient **ajoutés aux éléments remis**. REQ-M0-024 demande que M0 fournisse les
**échantillons** de la revue de l'audit (revue planifiée par M7, INT-16).

## Endpoints proposés (servis par l'API ; décrits dans `apps/api/src/m0-core/inspection`, `INSPECTION_EXTRA_ROUTES`)

| Méthode | Chemin | Accès | Entrée | Sortie |
|---|---|---|---|---|
| GET | `/inspection-sessions/mine` | `session` | — | `InspectionSessionView[]` (sessions dont l'acteur est inspecteur) |
| GET | `/inspection-sessions/{id}` | `session` (gestionnaire ou inspecteur de la session, contrôlé par le service) | — | `InspectionSessionView` |
| POST | `/inspection-sessions/{id}/audit-exports` | `core.audit.export` (+ inspecteur de la session ou gestionnaire ; session ouverte) | `{filter: AuditQuery, format}` | `{exportId, session}` ; publie `core.export.generated` |
| GET | `/audit-review/sample` | `core.audit.read` | `from`, `to`, `size?`, `seed?`, `module?` | `{from, to, seed, population, sample: AuditEventView[], targeted: {action, count}[]}` |

À reprendre dans `packages/contracts/src/api/m0` (ex. `inspection.ts`, `M0_INSPECTION_EXTRA_ROUTES`),
comme `M0_TASK_EXTRA_ROUTES`. Aucun changement incompatible.

## Écarts signalés

- Ouverture d'une session : chaque inspecteur doit tenir `read_only_auditor` et avoir une date de
  fin d'accès (`users.access_expires_at`) postérieure à la fin de la session (valeur prudente).
- Export **PDF** de l'historique pour l'inspecteur : toujours refusé par `@biovigil/audit`
  (`errors.audit.export_pdf_unavailable`) ; CSV et JSON Lines seulement. Le rendu PDF/A d'une
  chronologie d'audit reste à brancher sur le moteur de M0-27.

## Modules impactés

M7 (revue de l'audit `M7_AUDIT_TRAIL_REVIEW` : consomme `/audit-review/sample`).
