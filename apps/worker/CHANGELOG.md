# Changelog — @biovigil/worker

## 0.1.0 — M0-45 Travailleur : outbox et échéances (2026-11-29)

- Paquet créé : `src/main.ts` (configuration `@biovigil/config`, `DATABASE_URL`, `REDIS_URL`, arrêt propre sur `SIGTERM`/`SIGINT`), `src/worker.ts` (assemblage), `src/m0-core/outbox` (`createEventsRuntime` : relais de l'outbox et répartiteur), `src/m0-core/deadlines` (cycle BullMQ chaque minute : manquements, rappels, escalades), manifeste M0 vu par le travailleur.
- `UnavailableAuditService` tant que `@biovigil/audit` (M0-17) n'est pas branché : aucune écriture sans audit.
- Test de démarrage et d'arrêt contre PostgreSQL et Redis.
