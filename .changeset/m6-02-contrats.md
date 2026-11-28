---
'@biovigil/contracts': minor
---

[M6-02] Contrats de M6 (`src/m6/`) : `POST /api/v1/m6/submissions` (INT-02, idempotent sur `sourceModule` + `sourceRef`, `deadlineId`, mode de remise `package` par défaut et barrière du mode direct exposée) et 44 routes `/api/v1/m6` (DTO Zod, erreurs typées `M6_ERROR_REASONS`, OpenAPI) ; 25 événements `submission.*` (`src/events/submission.ts`) ; 11 règles `M6_*` (`src/deadlines/m6.ts`, construites depuis le registre) ; 23 permissions `m6.*`, 7 abonnements et 12 types de tâches dans `M6_CONTRACT_MANIFEST`. Ajout compatible : sous-chemin `./m6` à exposer par M0.
