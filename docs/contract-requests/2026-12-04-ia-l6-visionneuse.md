# Demande de contrat — IA-01 L6 : fichier PDF des sources et métadonnées de la visionneuse

- **Date** : 2026-12-04
- **Demandeur** : IA-01 lot L6 (`feat/ia-l6`), visionneuse de sources et panneau Sources
- **Modules impactés** : M0 (contrats), M2 (API des sources IA, lot L3), M3, M5
- **Contrat visé** : `@biovigil/contracts/ai` (`src/ai/sources.ts`) — **mineure, ajout seulement**

## Besoin

La visionneuse (IA-01 §6) affiche les sources PDF avec pdf.js, à la page exacte, passage surligné.
Le lot L3 expose le texte des pages (`GET /api/v1/m2/ai/passages/{passageId}`) mais **aucune route
ne sert le fichier PDF** d'une source enregistrée. Le fil de section demande aussi la **date de
révision** de la monographie, et l'avis de Santé Canada sa **date de publication**, absentes de
`AiSourceDocument`.

En attendant, la visionneuse :

- demande le PDF à `GET /api/v1/m2/ai/sources/{documentId}/file` (localisateur par défaut,
  remplaçable par la propriété `pdfUrlFor`, par ex. `m3CopyViewUrl(copyId)` pour une copie
  filigranée M3) ; si la route répond en erreur, elle se replie sur le **texte enregistré de la
  page**, passage surligné, avec un message clair ;
- lit la date de révision en fin de titre (`… (rév. 2021-10-18)`) ; sinon le fil affiche
  « Monographie <titre> » sans date ;
- affiche pour un avis la date de **récupération** (`retrievedAt`), libellée comme telle.

## Proposition

1. Route `GET /api/v1/m2/ai/sources/{documentId}/file` (`aiGetSourceFile`, accès
   `m2.ai_draft.read`, `okContentType: 'application/pdf'`) : octets du PDF dont l'empreinte est
   `AiSourceDocument.sha256` (monographie : version RSI M1 ; article PMC en libre accès) ; 404 si la
   source n'a pas de PDF. Consultation journalisée comme `/copies/:id/view` de M3.
2. Champ facultatif `AiSourceDocument.revisedOn` (`YYYY-MM-DD`, nullable) : date de révision de
   la monographie (lue dans la version RSI M1).
3. Champ facultatif `AiSourceDocument.publishedOn` (`YYYY-MM-DD`, nullable) : date de publication
   d'un avis de Santé Canada ou d'un article.
4. Facultatif : `AiSourceDocument.m3CopyId` (uuid, nullable) quand le texte intégral vient d'une
   copie M3, pour ouvrir `/copies/:id/view` (filigrane, audit M3).

## Compatibilité

Ajouts compatibles (version mineure) ; colonnes nulles dans `ai_source_document`, aucune migration
de données. La visionneuse fonctionne déjà sans ces ajouts (repli texte, dates absentes).

## Décision (rempli par l'arbitre M0)

- **Décision** : intégrée sur `feat/ia-integ` (à confirmer à la fusion). Points 1 à 4 : route
  `aiGetSourceFile` (PDF après contrôle de l'empreinte, 303 vers `/api/v1/m3/copies/{id}/view`
  pour une copie M3, 404 sans PDF, lecture auditée `export`/`view`) ; `revisedOn` (entrée
  d'ingestion de la monographie) ; `publishedOn` (avis de Santé Canada : `published_at` de M5 en
  heure de l'Est ; rappels : inconnue, `null`) ; `m3CopyId`. La visionneuse peut lire `revisedOn`
  au lieu de la fin du titre (à faire côté L6).
- **Version publiée** : changeset `ia-integ-m0` (mineure).
