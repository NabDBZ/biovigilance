/**
 * M3 — veille bibliographique : services de domaine, dépôts et module Nest.
 *
 * @packageDocumentation
 */
export * from './common/manifest.js';
export * from './common/platform.js';
export * from './common/tokens.js';
export * from './store/model.js';
export * from './store/store.js';
export * from './store/prisma-store.js';
export * from './services.js';
export * from './m3-literature.module.js';
export * from './strategies/strategy.service.js';
export * from './runs/run.service.js';
export * from './runs/ingest.js';
export * from './runs/daily.js';
export * from './dedupe/dedupe.service.js';
export * from './articles/article.service.js';
export * from './screening/l1/screening.service.js';
export * from './copies/copy.service.js';
export * from './copies/watermark.js';
export * from './outcomes/outcome.service.js';
export * from './handoff/handoff.service.js';
export * from './adapters/m1/http.js';
export * from './events/subscriptions.js';
export * from './period-summary/period-summary.service.js';
export * from './imports/import.service.js';
export * from './imports/parsers.js';
export * from './local-sources/local-source.service.js';
export * from './qc/qc.service.js';
export * from './dashboard/dashboard.service.js';
export * from './evidence/evidence.service.js';
export * from './evidence/zip.js';
export * from './coverage/coverage.service.js';
export * from './connectors/pubmed/eutils.js';
export * from './connectors/pubmed/fake.js';
export * from './connectors/pubmed/connector.js';
export * from './adapters/m1/m1.port.js';
