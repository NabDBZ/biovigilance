/**
 * `@biovigil/contracts/m8` — contrats de M8, statistiques et tableaux de bord consolidés (lot
 * M8-01 ; DC-M8-01 et DC-M8-02) : énumérations, contrat commun des API d'agrégats, expression
 * machine et catalogue des indicateurs, DTO, routes, permissions, événements `stats.*`, règle
 * `M8_EXEC_MONTHLY_REPORT` et manifeste.
 *
 * @packageDocumentation
 */
export * from './enums.js';
export * from './aggregates.js';
export * from './expression.js';
export * from './catalogue.js';
export * from './schemas.js';
export * from './permissions.js';
export * from './routes.js';
export * from './manifest.js';
export * from '../events/m8.js';
export * from '../deadlines/m8.js';
