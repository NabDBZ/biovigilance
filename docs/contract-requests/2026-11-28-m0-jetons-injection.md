# Demande de contrat — jetons d'injection Nest des services de M0

- **Date** : 2026-11-28
- **Demandeur** : M0 (lots M0-07 et M0-09)
- **Contrat visé** : `@biovigil/contracts` (mineure, ajout seulement)

## Besoin

L'API (`apps/api`), les modules Nest M1 à M7 et le module de test `CoreTestingModule`
(`@biovigil/testing/nest`) doivent injecter les mêmes services (`AuditService`, `EventBus`,
`AuthzService`…) sous les **mêmes jetons**. Les contrats n'en définissent aucun : les lots M0-07 et
M0-09 ont dû dupliquer des jetons textuels identiques dans `packages/testing/src/core/tokens.ts` et
`apps/api/src/m0-core/core.module/tokens.ts` (un test de l'API vérifie leur égalité).

## Proposition

Ajouter `packages/contracts/src/tokens.ts`, réexporté par l'index :

```ts
export const CORE_SERVICE_TOKENS = {
  audit: 'biovigil:AuditService',
  events: 'biovigil:EventBus',
  authz: 'biovigil:AuthzService',
  storage: 'biovigil:ObjectStore',
  pii: 'biovigil:PiiCrypto',
  transferGuard: 'biovigil:TransferGuard',
  settings: 'biovigil:SettingsService',
  referentials: 'biovigil:ReferentialService',
  // lot M0-08 : documents, esign, exports, imports, deadlines, tasks, search, notifications
} as const;
```

Des chaînes (et non des `Symbol`) restent compatibles entre copies du paquet et ne dépendent pas
de Nest.

## Modules impactés

M0 (API, simulacres), M1 à M7 (injection dans leurs modules Nest). Après publication, les deux
copies locales seront remplacées par un réexport.
