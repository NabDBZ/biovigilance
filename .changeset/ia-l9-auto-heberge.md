---
'@biovigil/contracts': minor
---

[IA L9] Sous-chemin `./ai` : paramètres du fournisseur auto-hébergé (IA-01 §4.2, options B/C) — clés `m2.ai.self_hosted.*` (`base_url`, `allowed_hosts`, `private_http_hosts`, `require_token`, `response_format`, `timeout_ms`, `max_retries`, `json_repair_attempts`, `max_output_tokens`) au manifeste de M2 (approbateur `qa`, QO-IA-11), champs `selfHosted*` de `aiSettingsSchema` et `AI_PRUDENT_SETTINGS`, `AI_SELF_HOSTED_RESPONSE_FORMATS` (demande `2026-12-04-ia-l9-auto-heberge`). Ajout seulement ; un `AiSettings` construit à la main doit ajouter ces champs (partir de `AI_PRUDENT_SETTINGS`).
