# Demande de contrat — montage de la confidentialité (E20, signaux Loi 25)

- **Date** : 2026-12-01
- **Demandeur** : M0 (lots M0-53, M0-57)
- **Modules impactés** : M0, M7
- **Contrat visé** : `@biovigil/contracts` (`api/m0`, mineure, ajout seulement) et `apps/api/src/app.module.ts` (fichier racine)

## Besoin

Les services de confidentialité (`apps/api/src/m0-core/privacy/**`) et de sécurité (`security/**`) sont livrés et testés, mais le montage dans l'application relève de fichiers que le lot ne possède pas.

## Proposition

1. `GET /api/v1/m0/privacy-notice` (authentifié) : réponse `{configured, title: {fr, en}, fullName, contact}` (`buildPrivacyNotice` sur le paramètre `privacy.officer`).
2. Brancher `PrivacySignalDetector` : `publish` = outbox (`core.security.privacy_incident_suspected`), `notify` = notification au rôle `privacy_officer` (gabarit sans PII) ; alimenter `observe` depuis `core.pii.unmask`, les exports et les échecs de connexion.
3. Brancher `applySecurityHardening(app)` (en-têtes, CSRF, limites de débit) dans `main.ts` et `IncidentReporter` dans le filtre d'erreurs du rendu PDF/A.
4. Amorçage : `seedPrivacyRetentionClasses` à la migration des données de référence.

## Compatibilité

Ajouts seulement ; aucune route existante modifiée.

## Décision (rempli par l'arbitre M0)

- **Décision** : acceptée par l'orchestrateur (2026-12-01) ; montée par INT-04 (`platform/privacy-security.ts`). Durcissement HTTP : actif en production ; jeton CSRF des sessions à témoin sans route d'émission (suite).
- **Version publiée** :
