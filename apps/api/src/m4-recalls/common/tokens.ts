/**
 * Jetons d'injection de M4.
 *
 * @packageDocumentation
 */
export const M4_TOKENS = {
  platform: 'biovigil:m4:Platform',
  store: 'biovigil:m4:Store',
  numbers: 'biovigil:m4:Numbers',
  /** Assemblage des services de domaine ({@link import('../services.js').M4Services}). */
  services: 'biovigil:m4:Services',
} as const;
