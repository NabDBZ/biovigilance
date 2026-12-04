# Changelog — @biovigil/ai

Rédaction assistée par IA du RSA (`docs/specs/ia/IA-01_redaction_assistee_RSA.md`).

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
