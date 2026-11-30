# Demande de contrat — M6 : retour de signature par un écran de M6

- **Date** : 2026-11-30 — **Module** : M6 (lot M6-24) — **Destinataire** : M0 (socle)
- **Besoin** : la signature `submitted` d'un paquet et la revue signée `reviewed` d'un rapprochement
  se font depuis les écrans de M6 (`/submissions/packages/[id]`, `/submissions/reconciliation`).
  Comme pour M1 (décision 2026-11-29b « A »), l'adresse de retour de l'IdP est unique
  (`/documents/sign/callback`) : le retour documentaire renvoie `state` et `code` vers la page du
  module, qui échange le code (`POST /api/v1/m0/esign/reauth/complete`) puis appelle son propre
  endpoint de signature.
- **Changement proposé** : ajouter `'/submissions/'` à `RETURN_TO_PREFIXES`
  (`apps/web/app/[locale]/(core)/documents/_lib/sign-context.ts`). Les écrans de M6 envoient
  `returnTo: '/submissions/sign/callback'` (chemin relatif interne, sans requête ni fragment).
- **Modules impactés** : M0 (liste blanche), M6 (page `/submissions/sign/callback`).
- **Sans ce changement** : le retour s'affiche sur l'écran documentaire, sans redirection vers M6 ;
  la signature n'est pas appliquée.
