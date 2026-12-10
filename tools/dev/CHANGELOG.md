# Changelog — @biovigil/tools-dev

## Non publié — MedDRA fictif actif et démo M2 (2026-12-10)

- `activateSyntheticMeddra` : `dev:all` active le MedDRA fictif 29.1 par le parcours réel de M1
  (défi puis activation signée par `pv_head`, auditée) ; développement seulement, jeu fictif
  seulement (sans empreinte de fichier), jamais si une autre version est active.
- `demo:enrich` (M2) : `M2-SIG-06` (signal validé, évalué sur un rapport `TPL-M2-SIG-ASSESS`, puis
  décidé) et `M2-RSA-01` (RSA verrouillé du calendrier `M2-CAL-01` compilé). Limites M2 retirées.

## Non publié — [IA] `pnpm ai:smoke` (IA-01 L9, 2026-12-04)

- `src/ai-smoke.ts` : envoie un paquet fictif (« Velquorastat », section 6.5) au fournisseur
  configuré (registre approuvé en lecture seule par `DATABASE_URL`, ou `--settings`), par la garde
  sortante ; affiche la sortie, le résultat du vérificateur de citations et les jetons. Refuse
  (code 2) sans indicateur, sans fournisseur ou avec une configuration incomplète. N'écrit rien.

## Non publié — Correctifs du guide (2026-12-01)

- `resolveDevDataDir` : `tools/dev/.data` (KEK, stockage objet avec les ancrages WORM de l'audit)
  suit l'extraction principale, car la base `biovigil_dev` est partagée par les arbres de travail ;
  `DEV_DATA_DIR` l'emporte. Corrige « chaîne rompue au numéro 1 » vu depuis un autre arbre.

## 0.3.0 (non publié) — INT-FINAL

- Montage sans dégradation : `M2_M1_BASE_URL` et `M2_SERVICE_TOKEN` (compte `svc_m2_safety`)
  injectés ; l'API agrégée de M1 est servie à M2 (compilation des RSA, INT-03 D5).
- `disabledIntegrations` : liste des intégrations externes volontairement désactivées (PubMed,
  Embase, connecteurs de M5, canaux réels de M6, Graph, courriel, XSD ICH), affichée en
  information au démarrage.
- Données de démonstration **SYNTHÉTIQUES** (`seedDemoData`, `src/demo-data.ts`) créées par l'API
  réelle au démarrage (sauf `--no-demo`), idempotentes par module : M0 deux SOP (une en revue),
  M1 deux cas, M2 un signal, M3 deux stratégies, M4 une plainte et une pénurie, M5 une
  autorisation, M7 un changement et une déviation. Rôle de chaque étape choisi d'après `GET /me`.
- Compte `svc_m6_submissions` : `M6_WORKER_SERVICE_TOKEN` et `M6_INTERNAL_API_URL` injectés.
- Compte `svc_m8_stats` : `M8_WORKER_SERVICE_TOKEN` et `M8_INTERNAL_API_URL` injectés.
- `loadSyntheticMeddra` : MedDRA fictif 29.1 (codes 19999xxx) chargé dans `meddra_*` (non actif).

## 0.2.0 (non publié) — INT-APP : application complète

- Comptes de service synthétiques (`seed/synthetic-cross` : `svc_m1_icsr`, `svc_m2_safety`,
  `svc_m3_literature`, `svc_m4_supply`, `svc_m7_quality`, permissions techniques seulement) ;
  jetons de développement (bouchon `dev-stub`) générés à chaque démarrage dans
  `.data/secrets.json` (`serviceTokens`) ; variables des modules injectées (`M2_*`, `M4_*`, …).
- Jeu commun amorcé par `dev:all` : licence RSD synthétique (M4), autorités étrangères (M2),
  sources bibliographiques (M3), catalogue des sources de M5 (toutes désactivées).
- Simulateur M6 démarré en processus (boucle locale, `DEV_SIM_PORT`, défaut 4080) ; identités AS2
  de bac à sable dans `.data/as2/` ; canal Canada Vigilance du bac à sable pointé vers lui.
- Ports propres : `DEV_API_PORT`, `DEV_WEB_PORT`, `DEV_ISSUER_PORT`, `DEV_SIM_PORT`.
- Travailleur démarré une fois l'API à l'écoute (ses tâches M2/M4 appellent l'API).

## 0.1.0 (non publié) — INT-D1

- `pnpm dev:all` (`src/dev-all.ts`) : construction, base `biovigil_dev` (création, migrations, jeu
  synthétique, `syncRoleCatalog`), comptes synthétiques rattachés à l'émetteur OIDC de
  développement (un par rôle, MFA simulée, déclaration de signature acceptée pour la démo),
  données de référence documentaires, puis émetteur, API, travailleur et web. Clés locales
  générées dans `tools/dev/.data/secrets.json` (non versionné).
- Passage Playwright `e2e/documents-real-api.spec.ts` (`pnpm test:e2e`) : pile `dev:all` sur la
  base jetable `biovigil_e2e`, connexion, bibliothèque, fiche et éditeur sur l'API réelle.
