/**
 * `@biovigil/contracts/m3` — contrats de M3, veille bibliographique (lot M3-02) : énumérations,
 * DTO d'API (`/api/v1/m3/...`), routes, permissions, indicateurs, règles codées du §3
 * (`computeLiteratureDay0`, `attributeProduct`, dédoublonnage), API consommées (DC-M3-01 à 03),
 * événements `literature.*`, règles d'échéance `M3_*` (`nextWindow`, `coverageGaps`,
 * `splitWindowIfOver`) et manifeste du module.
 *
 * @packageDocumentation
 */
export * from './enums.js';
export * from './schemas.js';
export * from './rules.js';
export * from './permissions.js';
export * from './routes.js';
export * from './consumed.js';
export * from './manifest.js';
export * from '../events/m3.js';
export * from '../deadlines/m3.js';
