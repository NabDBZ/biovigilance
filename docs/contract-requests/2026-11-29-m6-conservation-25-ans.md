# Demande de contrat — M6 : classe de conservation 25 ans et dépendance `@biovigil/gateway`

- **Demandeur** : M6 (lots M6-01, M6-04)
- **Date** : 2026-11-29
- **Modules impactés** : M0 (registre 04, `packages/contracts`, `apps/api/package.json`), M7 (matrice)

## 1. Classe de conservation `M6_TRANSMISSION_RETENTION_25Y`

**Besoin.** REQ-M6-036 : les dossiers de pharmacovigilance, dont la preuve de transmission
(paquets signés, accusés bruts, preuves d'envoi), sont conservés 25 ans et accessibles dans les
72 h. La décision « m6-registres » (DECISIONS_2026-11-28) demande à M6-01 de rédiger l'ajout au
registre (classe de conservation, INT-10).

**Proposition.**

| Code | Module | Jour 0 | Délai | Forme | Nature |
|---|---|---|---|---|---|
| `M6_TRANSMISSION_RETENTION_25Y` | M6 | Clôture de la transmission (`accepted`, `rejected`, `hc_validation_failed`, `cancelled`) | 25 ans | classe de conservation (non planifiée, INT-10) | réglementaire (REQ-M6-036) |

- Ajouter la ligne au registre `04_registres_transverses.md` §2 et la classe à
  `M6_RETENTION_CLASSES` dans `packages/contracts/src/deadlines/m6.ts` (puis
  `M6_CONTRACT_MANIFEST.retentionClasses`).
- L'application M6 référence déjà ce code dans ses types d'entités
  (`apps/api/src/m6-submissions/common/manifest.ts`).

## 2. Dépendance de l'API vers `@biovigil/gateway`

Le lot M6-04 crée le paquet `packages/gateway` (prévu par la spec M6, en-tête) et ajoute
`"@biovigil/gateway": "workspace:*"` aux dépendances de `apps/api/package.json` (et, au lot M6-12,
de `apps/worker/package.json`). Aucun autre fichier racine n'est modifié.
