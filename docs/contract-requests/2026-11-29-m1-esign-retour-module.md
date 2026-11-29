# Demande de contrat — M1 — Retour de réauthentification vers un module métier

- **Demandeur** : M1 (lot M1-20, écrans de revue, de signature et d'envoi E2B), 2026-11-29.
- **Modules impactés** : M0 (écran documentaire `apps/web/app/[locale]/(core)/documents/**`), tout
  module dont un écran signe (M1, M2, M3, M4, M7).

## Besoin

L'adresse de retour de l'IdP est unique (`/documents/sign/callback`, `ESIGN_REAUTH_REDIRECT_URI`).
Ce retour échange le code puis appelle `POST /api/v1/m0/esign/signatures` : il ne convient pas à
une signature d'instantané qui passe par l'endpoint du module propriétaire (ex.
`POST /api/v1/m1/cases/{id}/versions/{v}/sign`, qui reçoit `esign: EsignProof`).

## Proposé (livré sur `feat/m1-ecrans`, fichiers M0 modifiés a minima)

- `SignContext.returnTo?: string` (chemin interne sans langue, motif `^/[a-z0-9/-]+$`) ;
- le retour documentaire, s'il trouve `returnTo`, renvoie `state` et `code` **sans les consommer**
  vers `/<langue><returnTo>` ; le module complète `POST /esign/reauth/complete` et appelle son
  propre endpoint de signature.

Fichiers touchés hors périmètre de M1 : `documents/_lib/sign-context.ts` (champ facultatif) et
`documents/_components/sign-callback.tsx` (5 lignes). Rétrocompatible.

- **Décision M0** : _à trancher._
