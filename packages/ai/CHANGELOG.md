# Changelog — @biovigil/ai

Rédaction assistée par IA du RSA (`docs/specs/ia/IA-01_redaction_assistee_RSA.md`).

## Non publié — [IA] IA-01 L9 : fournisseur auto-hébergé (options B/C, 2026-12-04)

- `SelfHostedProvider` (`src/self-hosted/`) : modèle ouvert servi en interne par une API HTTP de
  type « chat completions » (vLLM, llama.cpp, Ollama, TGI…), `fetch` injecté. Refuse
  (`disabled`, `not_configured`) avant tout appel tant que l'indicateur, le fournisseur, le
  modèle, l'URL de base, les plafonds, la taille de sortie et, si exigé, le jeton ne sont pas
  configurés.
- Sécurité réseau (`endpoint-policy.ts`) : liste blanche d'hôtes, HTTPS obligatoire sauf hôte
  interne explicitement permis (IP privée, nom sans point ou suffixe interne), aucune information
  d'identification ni requête dans l'URL, redirections refusées.
- Jeton porteur facultatif par `@biovigil/config` (`AI_SELF_HOSTED_API_TOKEN`), jamais au
  registre, dans les journaux ni dans les erreurs.
- Sortie structurée (`chat-format.ts`) : `response_format` `json_schema` (schéma tiré du schéma
  zod), repli automatique sur une consigne JSON stricte si le serveur le refuse (mode `auto`),
  validation zod ; JSON invalide : demande de correction au modèle, en nombre borné, puis
  `invalid_output` (jetons consommés dans les détails ; le pipeline marque la section
  `manual_required`).
- Reprises bornées des erreurs transitoires (réseau, délai, 408, 429, 5xx), délai par requête ;
  journaux sans contenu (hôte, statut, tentatives, durée, jetons).
- Fournisseur **interne** (`external = false`) : pas de `TransferGuard`, détection des PII
  toujours active dans l'`OutboundGuard`.
- `createLlmProvider` crée le `SelfHostedProvider` (`selfHostedToken`, `fetch`, `logger`) ;
  `loadAiSettings` lit les clés `m2.ai.self_hosted.*` ; `loadAiEnv` lit le jeton.
- Guide : `docs/runbooks/ia-deploiement-modele.md` ; vérification : `pnpm ai:smoke`.

## Non publié — [IA] IA-01 L4 : détecteur de PII (âge d'un patient)

- Formulations françaises au singulier, avec ou sans article, avec ou sans accent, en majuscules :
  « la patiente de 45 ans », « un patient âgé de 72 ans », « nourrisson de 3 mois », « garcon de
  12 ans » ; anglais : « 60 y.o. », « 60-yr-old ». Les populations (« patients de 65 ans et plus »,
  « adultes de 18 à 64 ans ») ne sont pas signalées.

## Non publié — IA L2 (2026-12-04)

- `LlmProvider` (`generate({system, messages, schema, maxOutputTokens}) → {output, usage, modelId, latencyMs}`).
- `FakeProvider` : déterministe, aucune E/S ; cite mot pour mot la première phrase de chaque passage.
- `BedrockErgoProvider` : API Converse générique par un `ConverseClient` injecté ; refuse
  (`disabled`, `not_configured`) tant que l'indicateur, le fournisseur, le modèle ou le profil, la
  région, les plafonds et le client ne sont pas tous configurés. Aucun SDK ni appel réseau
  (QO-IA-01, QO-IA-02).
- `OutboundGuard` : liste blanche des types d'entrée, validation, détection des PII (âge, initiales,
  titres, date de naissance, NAM, coordonnées), `TransferGuard.assertAllowed` pour un fournisseur
  externe, refus de toute PII ; journal caviardé sans texte de source.
- `loadAiSettings` (registre M0, valeurs prudentes par clé), `loadAiEnv`
  (`AI_DRAFTING_KILL_SWITCH`), `createLlmProvider`.
