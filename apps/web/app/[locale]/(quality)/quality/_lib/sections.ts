/**
 * Sections des écrans de qualité (lots M7-27 à M7-29) : chaque section regroupe des types de
 * dossiers (`GET /api/v1/m7/dossiers?kind=`).
 *
 * @packageDocumentation
 */
import type { M7DossierKind } from './api-client';

/** Section → types de dossiers. */
export const M7_SECTIONS = {
  validation: ['system'],
  changes: ['change'],
  deviations: ['deviation'],
  capa: ['capa'],
  sops: ['sop'],
  training: ['training'],
  suppliers: ['supplier'],
  audits: ['audit'],
  inspections: ['inspection', 'inspector_request'],
  privacy: ['privacy_incident', 'efvp'],
  continuity: ['continuity'],
} as const satisfies Record<string, readonly M7DossierKind[]>;

/** Code d'une section. */
export type M7Section = keyof typeof M7_SECTIONS;

/** Vrai si la chaîne est une section. */
export const isSection = (s: string): s is M7Section => s in M7_SECTIONS;

/** Jours entiers restants (négatif : en retard) avant une échéance. */
export function daysLeft(dueAt: string, now: number): number {
  return Math.floor((Date.parse(dueAt) - now) / 86_400_000);
}
