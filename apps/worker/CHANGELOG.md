# Changelog — @biovigil/worker

## Non publié — M0-59c (2026-11-29)

- Manifeste M0 du travailleur en `contractsVersion: '^0.3.0'`.

## 0.2.0 — M0-47 Notifications (2026-11-29)

- `src/m0-core/notifications` : service de notifications, pont des rappels et escalades d'échéances (notifications internes créées dans la transaction du rappel), envoi des courriels en file (chaque minute) et résumé quotidien (08:00 HE) ; adaptateur courriel désactivé par défaut (QO-52). Gabarits de M0 déclarés dans le manifeste M0 du travailleur. Variable facultative `WEB_BASE_URL` (lien des courriels).

## 0.1.0 — M0-45 Travailleur : outbox et échéances (2026-11-29)

- Paquet créé : `src/main.ts` (configuration `@biovigil/config`, `DATABASE_URL`, `REDIS_URL`, arrêt propre sur `SIGTERM`/`SIGINT`), `src/worker.ts` (assemblage), `src/m0-core/outbox` (`createEventsRuntime` : relais de l'outbox et répartiteur), `src/m0-core/deadlines` (cycle BullMQ chaque minute : manquements, rappels, escalades), manifeste M0 vu par le travailleur.
- `UnavailableAuditService` tant que `@biovigil/audit` (M0-17) n'est pas branché : aucune écriture sans audit.
- Test de démarrage et d'arrêt contre PostgreSQL et Redis.
