# Dossier de validation de la rédaction assistée du RSA (IA-01)

> Modèle : `docs/validation/m6/`. Statut : **projet du lot IA-01 L8**, à reprendre dans le dossier
> de M7 et à faire approuver par l'AQ. Spécification : `docs/specs/ia/IA-01_redaction_assistee_RSA.md`
> (§13, REQ-IA-001 à 018). Déploiement du modèle : `docs/runbooks/ia-deploiement-modele.md`.

| Pièce | Fichier | État |
|---|---|---|
| Exigences des utilisateurs (URS) | `urs-ia.md` | Projet |
| Données d'essai synthétiques | `donnees-essai-ia.md`, `donnees-essai-ia.json` | Projet |
| Protocoles OQ/PQ du fournisseur de modèle | `protocoles-oq-pq-ia.md` | Projet ; OQ du code exécuté en CI, OQ du modèle et PQ **à exécuter** |
| Matrice de traçabilité (extrait) | `matrice-ia.md` (générée de `docs/validation/traceability/matrix.json`) | 18 / 18 REQ-IA couvertes |
| Écarts et risques résiduels | `ecarts-ia.md` | Projet |

## Périmètre et systèmes

- Code qualifié par tests automatisés (Vitest, Playwright) : `@biovigil/ai` (garde sortante,
  détecteur de PII, `FakeProvider`, `SelfHostedProvider`), `apps/api/src/ai` (sources, rédaction,
  vérificateur, revue), barrière du flux M2, marque de citation et bibliographie de
  `@biovigil/documents`, panneau de revue et visionneuse de `apps/web`.
- **Non qualifié** : le modèle de langage lui-même. Aucun modèle n'est déployé ; la qualification
  réelle (OQ du modèle, PQ) attend le déploiement auto-hébergé et sera exécutée par l'ingénieur de
  Biomed sur l'environnement de validation. L'indicateur `m2.ai.asr_drafting.enabled` reste à
  `false` en production jusqu'à l'approbation du rapport de qualification par l'AQ.

## Environnements

- Développement et CI : `FakeProvider` seulement, aucune requête réseau vers un modèle, données
  synthétiques seulement.
- Démonstration locale (`pnpm dev:all`) : indicateur activé par demande de changement locale, avec
  `FakeProvider` ; aucune valeur par défaut du dépôt modifiée.
- Validation (à venir) : modèle auto-hébergé, point de terminaison interne, jeton dans le coffre.
