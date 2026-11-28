# Demande de contrat — code d'erreur `UNAUTHENTICATED` (401)

- **Date** : 2026-11-28
- **Demandeur** : M0 (lots M0-09, M0-11)
- **Contrat visé** : `@biovigil/contracts` (`errors.ts`, mineure, ajout seulement)

## Besoin

`BiovigilErrorCode` (0.1.0) n'a pas de code pour une requête **sans identité**. La coquille API
renvoie provisoirement `REAUTH_REQUIRED` (401) avec la clé `errors.auth.authentication_required`,
ce qui confond « aucune session » et « réauthentification de signature exigée » (M0-25).

## Proposition

Ajouter `UNAUTHENTICATED` à `BIOVIGIL_ERROR_CODES` et `ERROR_HTTP_STATUS.UNAUTHENTICATED = 401`.
`REAUTH_REQUIRED` reste réservé à la réauthentification de signature (`esign`).

## Modules impactés

M0 (garde `@biovigil/identity/guard`, filtre d'erreurs), `apps/web` (redirection vers `/login`).
Après publication, `authenticationRequired()` passera à `UNAUTHENTICATED` (seule fonction à
changer).
