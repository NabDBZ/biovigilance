# Démonstration D1 — Premier document rédigé, révisé, approuvé, signé et exporté en PDF/A

> Jalon `03_plan_agents.md` §11, D1. Exécutée le 2026-11-28 (21 h 31 HE) sur la pile locale
> `pnpm dev:all`, API **réelle**, base PostgreSQL réelle, données **100 % synthétiques**.

## Résultat

| Étape | Acteur (compte de test) | Résultat |
|---|---|---|
| Création d'une SOP (classement `PV-03-02`) | `pv_specialist` | ✅ `BIO-SOP-PV-002`, version 1.0, brouillon |
| Rédaction dans l'éditeur TipTap, enregistrement | `pv_specialist` | ✅ révision optimiste, audit `update` |
| Soumission en revue | `pv_specialist` | ✅ contenu figé, SHA-256 `af86c6ee…`, 2 étapes de signature, échéance `CORE_SIGNATURE_STEP` |
| Signature « Revue » (réauthentification OIDC + MFA simulée) | `qa` | ✅ signature liée au hachage |
| Signature « Approbation » (réauthentification OIDC + MFA simulée) | `pv_head` | ✅ |
| Rendu PDF/A-2b + page de signatures, stockage WORM | système | ✅ `a2ade35d…`, conformité contrôlée (XMP, polices, sans chiffrement) |
| Verrouillage | système | ✅ état « Signé », version immuable (déclencheur SQL), conservation jusqu'au 2051-11-28 |
| Piste d'audit | — | ✅ 8 événements chaînés (création, modification, soumission, 2 signatures, changements d'état) |

Captures (Chromium) : `library.png`, `editor.png`, `detail-in-review.png`, `sign-qa.png`,
`signed-qa.png`, `sign-pv_head.png`, `signed-pv_head.png`, `detail-signed.png`.

## Rejouer

```bash
pnpm install
pnpm dev:all                                   # voir docs/DEMARRAGE_LOCAL.md
node tools/dev/demo/d1-walkthrough.cjs         # parcours automatisé, captures dans tools/dev/demo/shots/
```

Ou à la main : `docs/DEMARRAGE_LOCAL.md` §5.

## Défauts constatés (corrigés sur `feat/m0-suite`, 2026-11-29)

Les trois défauts ci-dessous sont corrigés : en-tête et navigation sur `GET /me` (coquille web),
nom imprimé de l'acteur dans l'historique d'audit (`userDisplayNameResolver`), `GET /templates`,
`GET /merge-fields` et résolution des champs fusionnés par `PrismaM0MergeSources` (API).

1. **En-tête** : la coquille web affiche « Utilisateur de démonstration » au lieu de l'utilisateur
   connecté (session factice de M0-10 non branchée sur `GET /me`).
2. **Historique d'audit** : l'acteur s'affiche sous forme d'identifiant tronqué (« acteur
   019acb00 ») au lieu du nom ; les identifiants synthétiques partagent ce préfixe, donc tous les
   acteurs semblent identiques.
3. **Nouveau document** : `GET /templates` et `GET /merge-fields` manquent dans l'API réelle ; la
   création depuis un gabarit et l'aperçu des champs fusionnés sont limités.

## Limites (prérequis externes, non bloquantes pour la démo)

- Entra ID réel non testé (P-05) : émetteur OIDC de développement.
- veraPDF non installé : contrôle PDF/A minimal ; validation complète à l'IQ (M7).
- Stockage WORM simulé sur disque (pas de MinIO/Azure ici) ; adaptateur S3 testé contre une doublure.
- Courriel désactivé (QO-52) : notifications internes seulement.
