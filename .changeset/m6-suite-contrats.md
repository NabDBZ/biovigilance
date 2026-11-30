---
'@biovigil/contracts': minor
---

[M6-02] Compléments de la suite M6 (ajouts seulement) : indicateurs `M6_FEATURE_FLAGS` (tous `false`, valeur prudente : mode direct, routage API NextGen QO-25, profil CVP QO-01, courriel réel QO-52, télécopieur QO-58, règles eCTD, extensions A08 et correspondance PDF B01-B49 QO-27, lecture automatique des versions REP) déclarés à `M6_CONTRACT_MANIFEST.featureFlags` ; 8 routes (`POST /packages/{id}/sign-challenge`, `GET /packages/{id}/validation-runs`, `GET /dossier-id-requests`, `POST /dossier-id-requests/{id}/assign`, `GET /transmissions/{id}/assistance`, `GET /board`, `GET|POST /rep-versions`) et leurs schémas ; 9 motifs d'erreur ; types de tâches `m6.email.send_manual` et `m6.fax.send_manual`.
