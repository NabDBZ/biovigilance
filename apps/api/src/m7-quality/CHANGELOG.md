# Journal des modifications — M7 qualité et validation (`apps/api/src/m7-quality`)

## Non publié — [M7] Décisions DECISIONS_2026-11-29b

- Permissions complètes (`conditionalRoles`) déclarées dans le manifeste de l'API.
- Corps de `/vsr/sign` : `m7VsrSignBodySchema` des contrats (plus de schéma local).
- Lecture des versions de documents par `DocumentService.getVersion` (jeton `documents` de M0) : la signature du VSR devient possible en production.
- Classe de conservation `M7_QUALITY_RECORDS_INDEFINITE` inscrite au registre 04 (ligne 166) et déclarée par les contrats.

## Non publié — [M7-10] Versions, barrière de déploiement, VSR

- Module Nest `M7QualityModule` monté par `apps/api/src/modules/m7.ts` (une ligne dans `BUSINESS_MODULES`) ; dépôt générique `M7Store` (mémoire et `PrismaM7Store`).
- `ValidationService` et `ValidationController` (`/api/v1/m7`) : `POST /requirements/sync` (analyseur de `@biovigil/tools-traceability` ; spec mal formée, disparition sans retrait refusées ; `validation.requirement.changed`), `GET /requirements` (couverture), `POST /tests/sync` (REQ inconnu refusé ; cas absents désactivés, sauf OQ/PQ manuels), `POST /releases`, `POST /releases/:id/traceability` (instantané JSON/CSV + SHA-256), `GET /releases/:id/gate`, `POST /releases/:id/vsr/sign`, `POST /connectors/:channel/qualify`.
- Barrière de déploiement **active** : `vsr_not_approved` (`M7_RELEASE_GATE`), `efvp_not_approved` (`M7_EFVP_BEFORE_GO_LIVE` : chaque système à PII de l'inventaire et chaque changement `privacyImpact` de la version exigent une EFVP approuvée et à jour ; inventaire vide = refus), `uncovered_requirements` (aucune dérogation : tout REQ confirmé M0 à M7 doit avoir un test exécutable ; instantané obligatoire), `failing_tests` (échec ou blocage).
- Qualification des connecteurs M6 : jamais automatique ; signature `approved` d'une personne de l'AQ après des exécutions OQ réussies dont elle n'est pas l'exécutante.
- Écarts : le corps de `/vsr/sign` porte `vsrVersionId` en plus de `esign` (le contrat 0.3 ne l'a pas ; demande `2026-11-29-m7-vsr-version`) ; raison `vsr_not_approved` du contrat au lieu de `vsr_missing` (§13) ; JUnit non lu par `/tests/sync` (rapports dans le stockage : lot suivant) ; en production, la lecture des versions de documents attend `DocumentService.getVersion` (signature du VSR refusée d'ici là : valeur prudente) ; classe de conservation locale `M7_QUALITY_RECORDS_INDEFINITE` (QO-64).
