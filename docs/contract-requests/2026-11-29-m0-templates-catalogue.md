# Demande de contrat — M0 : catalogue des gabarits et collaboration (lots M0-32, M0-34)

**Module demandeur** : M0 (socle) · **Date** : 2026-11-29 · **Contrat** : `@biovigil/contracts` 0.3.x

## Endpoints ajoutés (`apps/api/src/m0-core/documents/template-catalogue.controller.ts`)

| Méthode | Chemin | Accès | Entrée | Sortie |
|---|---|---|---|---|
| GET | `/templates/catalogue` | `core.template.manage` | — | `[{code, titleFr, titleEn, signaturePlan[]}]` (10 gabarits du §10.1) |
| POST | `/templates/catalogue/{code}` | `core.template.manage` | `{language: 'fr'\|'en', classificationCode}` | `DocumentView` (gabarit en brouillon, à signer) |

À reprendre dans `packages/contracts/src/api/m0` (`M0_TEMPLATE_CATALOGUE_ROUTES`).

## Collaboration (M0-32)

- Serveur Hocuspocus auto-hébergé (`createCollabServer`, `apps/api/src/m0-core/collab`) : document
  `document_version:<id>`, jeton = jeton de session ou `bv_session=…` ; non monté par défaut. À
  décider : variable `COLLAB_PORT` dans `@biovigil/config` et démarrage par `assembleApi`.
- Nouvelle clé d'erreur : `core.documents.errors.unresolvedComments` (un fil de commentaires
  ouvert bloque la soumission en revue, valeur prudente).
