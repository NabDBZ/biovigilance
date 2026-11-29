# Demande de contrat — M6 — Règle de signature du paquet sur la pile réelle

- **Demandeur** : M4 (lot INT-03, démonstration D3 sur la pile réelle), 2026-11-29.
- **Modules impactés** : M6 (montage `apps/api/src/modules/m6.ts`), M0 (`@biovigil/esign`).

## Constat

Sur la pile réelle (`assembleApi`, `PrismaEsignService`), `POST /api/v1/m6/packages/{id}/sign-challenge`
est refusé : `FORBIDDEN esign.errors.no_signing_rule` (`m6:submission_package:submitted`). M6 ne
déclare pas sa règle de signature à `@biovigil/esign` au montage, contrairement à M1, M2, M3, M4 et
M5. Le mode paquet (le seul actif tant que la barrière du mode direct tient, M6 §11.1) est donc
inutilisable hors des bancs en mémoire. D2 n'est pas touché (signature E2B de M1, INT-04).

## Proposé

Dans le montage de M6 (`OnModuleInit`, comme `modules/m1.ts`) :

```ts
{ entityModule: 'm6', entityType: 'submission_package', meaning: 'submitted', permission: 'm6.package.sign' }
```

## En attendant

Le test `apps/api/tests/acceptance/m4/d3-d5-pile-reelle.acceptance.test.ts` déclare cette règle
dans son banc (commentaire « Écart M6 ») ; à retirer quand M6 la déclare.

- **Décision M0** : _à trancher._
