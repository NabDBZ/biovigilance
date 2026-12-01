/**
 * `@biovigil/events` — bus d'événements interne de BioVigil (M0-20 ; M0 §7.1.11, 04 §3) :
 * outbox transactionnelle PostgreSQL, relais BullMQ, consommateurs idempotents
 * (`processed_events`), lettres mortes et métriques.
 *
 * @packageDocumentation
 */
export * from './bus.js';
export * from './dispatcher.js';
export * from './metrics.js';
export * from './relay.js';
export * from './runtime.js';
export * from './validation.js';
export * from './queue-driver.js';
