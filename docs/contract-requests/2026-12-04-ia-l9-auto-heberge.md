# Demande de contrat — Fournisseur auto-hébergé du modèle de langage (IA-01 L9)

- **Date** : 2026-12-04
- **Demandeur** : IA (lot IA-01 L9, branche `feat/ia-selfhosted`)
- **Modules impactés** : M2 (manifeste : indicateurs `m2.ai.*`), M0 (registre de configuration,
  `ConfigChangeRequest`)
- **Contrat visé** : `@biovigil/contracts` (`ai/config.ts` ; mineure ; ajout seulement)

## Besoin

Décision de l'utilisateur (IA-01 §4.2) : en production, le modèle est un **modèle ouvert
auto-hébergé** par l'ingénieur de Biomed en Azure Canada Est (options B/C), derrière une API HTTP
de type « chat completions ». BioVigil doit pouvoir s'y brancher par configuration, sans secret au
registre.

## Proposition (implémentée sur `feat/ia-selfhosted`)

1. **Registre** (déclaré au manifeste de M2 par `AI_SETTINGS`, approbateur `qa`, QO-IA-11) :
   `m2.ai.self_hosted.base_url` (`''`), `allowed_hosts` (`[]`), `private_http_hosts` (`[]`),
   `require_token` (`true`), `response_format` (`auto` | `json_schema` | `prompt` ; `auto`),
   `timeout_ms` (`120000`), `max_retries` (`1`), `json_repair_attempts` (`1`),
   `max_output_tokens` (`0` = aucun appel). `m2.ai.provider = self_hosted` était déjà une valeur
   permise.
2. **Type** : champs `selfHosted*` ajoutés à `aiSettingsSchema` (strict) et à
   `AI_PRUDENT_SETTINGS`.
3. **Secret** : jeton porteur par l'environnement (`AI_SELF_HOSTED_API_TOKEN`, `@biovigil/ai`
   `loadAiEnv`), jamais au registre.
4. **Libellés** : `m2.flags.ai_self_hosted_*` (FR/EN) dans `packages/i18n/messages/*/m2.json`.

## Effets

Aucun changement de comportement par défaut (fournisseur `disabled`, valeurs prudentes). Le test
du manifeste de M2 passe de 19 à 28 indicateurs.
