---
'@biovigil/contracts': minor
---

[M1-01] Contrats M1 : point d'entrée `m1` (DTO Zod stricts de l'API `/api/v1/m1` avec champs PII marqués, API agrégée sans PII, 51 routes, 40 permissions, 13 indicateurs), 28 événements `icsr.*`, 16 règles d'échéance `M1_*` tirées du registre et classe de conservation `M1_HC_CASE_RETENTION_25Y`, manifeste M1 (17 abonnements). Ajout compatible ; l'export de sous-chemin `./m1` est à ajouter par M0.
