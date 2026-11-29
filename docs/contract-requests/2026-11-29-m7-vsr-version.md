# Demande de contrat — M7 : signature du VSR, lecture des versions, permissions conditionnelles

- **Demandeur** : M7 (lots M7-07, M7-10)
- **Date** : 2026-11-29
- **Modules impactés** : M0 (contrats `m7`, `documents`, chargeur de manifestes, registre 04), M7

## 1. `POST /api/v1/m7/releases/{id}/vsr/sign` : version du VSR signée

**Besoin.** Le corps du contrat 0.3 (`m7EsignBodySchema`) ne porte que la preuve `esign`. Le serveur ne peut pas savoir quelle version de document (le VSR) la signature `approved` vise : `SignatureView` ne donne pas la cible.

**Proposé.** `m7VsrSignBodySchema = { esign: EsignProof, vsrVersionId: UUID }` (strict). M7 contrôle que la signature apposée figure dans `esign.listForTarget({ documentVersionId: vsrVersionId })` avec la signification `approved`. Implémenté localement dans `apps/api/src/m7-quality/releases/validation.service.ts` en attendant la version des contrats.

## 2. `DocumentService.getVersion(ctx, versionId)`

**Besoin.** M7 doit lire l'état d'une version de document (VSR, matrice signée) par l'API publique de M0. Le contrat `DocumentService` expose `get` (document) mais pas la lecture d'une version.

**Proposé.** `getVersion(ctx: RequestContext, versionId: UUID): Promise<VersionView>`. D'ici là, en production, M7 répond « inconnu » : toute signature de VSR est refusée et la barrière de déploiement reste fermée (valeur prudente).

## 3. Permissions M7 et `permissionDefSchema`

**Constat.** Les permissions de `M7_MANIFEST` portent `conditionalRoles` (◐ de la matrice §4). Le chargeur de manifestes de l'API (`validate-manifest.ts`) les refuse avec `PERMISSION_FORMAT`, car `permissionDefSchema` est strict. M7 déclare donc une forme réduite (`code`, `labelKey`, `defaultRoles`) dans son manifeste d'API.

**Proposé.** Autoriser `conditionalRoles?: RoleCode[]` dans `permissionDefSchema` (déjà présent dans `CorePermissionDef`).

## 4. Classe de conservation des enregistrements de qualité et de validation

**Constat.** Le registre 04 §2 ne fixe aucune classe pour les enregistrements M7, hors registre Loi 25 (QO 10 de M7, QO-64).

**Proposé.** Inscrire une classe (proposition de la spec : 25 ans pour tout enregistrement lié à la PV). D'ici là, M7 utilise la classe locale `M7_QUALITY_RECORDS_INDEFINITE` (conservation indéterminée avec revue).

## 5. Dérogations transitoires de la barrière CI de traçabilité

**Décision demandée.** La barrière CI (`pnpm --filter @biovigil/tools-traceability generate`) échoue si un REQ confirmé n'a aucun test. Au rapport initial, 193 REQ confirmés n'ont aucun test : ils sont inscrits au registre `docs/validation/traceability/derogations.json` (cliquet). Chaque dérogation devenue inutile fait échouer la CI (`--prune-derogations` la retire) ; aucune entrée ne s'ajoute sans l'accord de l'AQ. La barrière de déploiement (`GET /releases/:id/gate`, mode `--strict` de l'outil) ignore les dérogations. L'orchestrateur peut rendre la CI stricte en vidant le registre.
