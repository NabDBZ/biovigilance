# Changelog — BioVigil (racine)

## 1.0.0-rc.1 — Version candidate (2026-12-01)

Première version candidate de BioVigil (INT-04). **Non validée** : IQ en environnement de validation, PQ,
dossier de validation, VSR et EFVP sont des brouillons ou restent à faire par Biomed
(`docs/validation/integration/PIECES_MANQUANTES.md`). La barrière de mise en production est **fermée**.
320 REQ confirmés sur 320 couverts par au moins un test exécutable (348 REQ au périmètre, 28 « à confirmer »),
0 dérogation. Toute l'application tourne par `pnpm dev:all` (`docs/DEMARRAGE_LOCAL.md`).

### Récapitulatif des modules

- **M0 Socle** : API NestJS/Fastify, authentification OIDC (Entra ID visé, émetteur de développement), RBAC
  en base, piste d'audit chaînée, chiffrement des PII en enveloppe, stockage WORM, bus d'événements à outbox,
  documents (DOCX, PDF/A, versions immuables), signatures électroniques avec réauthentification, échéances et
  notifications, tâches, référentiels, paramètres et flags, recherche unifiée, inspection, conservation,
  import de la documentation antérieure, confidentialité et sécurité (dossier de preuves OQ, barrière de mise
  en production). Coquille web FR/EN (accessibilité axe-core).
- **M1 Cas individuels** : cas d'EI, validité et jour 0, codage MedDRA (fichiers fictifs), triage, causalité,
  récit, revue signée, génération E2B R3 (XSD + règles), échéances de déclaration, API agrégée, écrans.
- **M2 Rapports et signaux** : signaux, rapports périodiques et RSA, changements importants, API d'agrégats.
- **M3 Veille bibliographique** : stratégies, tri en niveaux, synthèses périodiques (PubMed désactivé, P-15).
- **M4 Rappels, pénuries, RSD** : rappels de type I (24 h/72 h), plaintes, pénuries, incidents de substances
  désignées, destructions et rapport mensuel.
- **M5 Homologations et veille** : tableau des homologations, jalons, prévision et VAN (« non validé »),
  rapport mensuel, veille réglementaire.
- **M6 Soumissions** : machine à états, mode paquet par défaut, canaux AS2/CESG, courriel, télécopie, portail
  (simulateurs seulement), accusés et rapprochement, validation eCTD.
- **M7 Qualité, validation, Loi 25** : traçabilité REQ ↔ tests générée et barrière de déploiement, IQ automatisée
  (`tools/iq`), changements, déviations, CAPA, PNF et formation, inspection, EFVP, registre des incidents,
  continuité.
- **M8 Statistiques** : tableaux de bord consolidés en lecture seule, sur la spec v0.2 (validation de Biomed
  attendue).

### Ajouts de la version candidate (INT-04)

- Montage de la confidentialité et de la sécurité (demande `2026-12-01-m0-confidentialite-montage`) :
  `GET /api/v1/m0/privacy-notice`, détecteur de signaux Loi 25 alimenté par l'audit (démasquages, exports) et
  les échecs de connexion, notification sans PII au rôle `privacy_officer` (gabarit `core.privacy_signal`),
  `applySecurityHardening` (variable `API_HARDENING`, actif par défaut en production, secret
  `API_CSRF_SECRET`), `IncidentReporter` autour du moteur PDF/A, amorçage de `PRIVACY_INCIDENT_REGISTER`,
  entrée « Confidentialité » dans la navigation.
- Simulacre `deadlines` de `@biovigil/testing` : une échéance `offset_before` déjà échue ne bloque plus
  quand elle est planifiée dans une transaction ouverte.
- Dossier d'intégration `docs/validation/integration/**` (recette, matrice consolidée, registres, IQ locale,
  démos D1 à D8, pièces manquantes) ; dossier de validation, VSR et EFVP en brouillon.

### Limites connues

- **Aucune validation formelle** : IQ d'infrastructure (région, chiffrement, sauvegardes, restauration, NTP,
  images) non exécutable hors Azure Canada Est ; PQ non commencée ; aucune signature d'AQ.
- **Prérequis externes non levés** (P-01 à P-17) : tous les services externes sont simulés (CESG/AS2, E2B Santé
  Canada, MedDRA fictif, Entra ID, BSC, pénuries, PubMed). XSD ICH non officielles (B-01) ; gabarits officiels
  de Santé Canada provisoires.
- **Production** : fournisseur de KEK du coffre de clés non livré (services de plateforme non montés en
  production) ; moteur AS2 de production non choisi (DC-M6-03) ; veraPDF absent (contrôle PDF/A minimal) ;
  MinIO, Gotenberg et Tika non exercés (pas de Docker) ; horodatage RFC 3161 non fait.
- **Sécurité** : le jeton CSRF des sessions à témoin n'a pas de route d'émission côté contrat ; le
  durcissement HTTP n'est donc actif par défaut qu'en production.
- Courriel désactivé (QO-52) ; export PDF de la chronologie d'audit refusé (CSV et JSONL seulement) ; moteur
  VAN « non validé » (données financières de Biomed absentes) ; délais internes aux valeurs prudentes (P-17).
- M8 : exigences « à confirmer » (12 REQ) ; 28 REQ « à confirmer » au total, hors barrière.


## M0-01 — Monodépôt et CI (2026-11-28)

- pnpm + Turborepo, TypeScript 5.9 strict, ESLint 9 partagé (`@biovigil/config-eslint`), Prettier, Vitest.
- `@biovigil/config` : chargement typé de l'environnement, sans révéler de valeur ; bouchon OIDC interdit en production.
- CI GitHub Actions (formatage, lint, types, tests + couverture, lint des registres, matrice REQ).
- Docker Compose de dev : PostgreSQL 16, Redis, MinIO, Gotenberg, Tika.
