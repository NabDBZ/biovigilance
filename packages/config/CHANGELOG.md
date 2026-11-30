# Changelog — @biovigil/config

## Non publié — M0-21 Observabilité (2026-11-29)

- `./telemetry` : `createLogger` (pino ; clés sensibles masquées à toute profondeur, valeurs
  sensibles filtrées par motif — courriels, RAMQ, NAS, dates isolées, jetons, canaris ;
  corrélation par `withCorrelation`), `scrubPii`, `withSpan` et `countRequest` (API
  OpenTelemetry, sans effet tant qu'aucun SDK n'est enregistré). Dépendances `pino`,
  `@opentelemetry/api`. Test « canari PII » (REQ-M0-060).
