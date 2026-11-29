/**
 * Contrats de M4 — rappels, pénuries, plaintes qualité et substances désignées (lot M4-00) :
 * énumérations, permissions, contrat d'import (§11.3), API REST (§7), événements `supply.*`
 * (§8), règles d'échéance (§6) et manifeste. Sous-chemin `@biovigil/contracts/m4`.
 *
 * @packageDocumentation
 */
export * from './enums.js';
export * from './permissions.js';
export * from './import/index.js';
export * from './api/index.js';
export * from '../events/m4/index.js';
export * from '../deadlines/m4.js';
export * from './errors.js';
export * from './flags.js';
export * from './manifest.js';
