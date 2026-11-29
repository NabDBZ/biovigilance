/**
 * Jeux synthétiques et scénarios réutilisables de M4 (ERS, décision de rappel). Aucune donnée
 * réelle.
 *
 * @packageDocumentation
 */
import type { UUID } from '@biovigil/contracts';
import { ANNEX_A_SECTIONS } from '../hha/hha.service.js';
import type { M4TestBed } from './setup.js';

/** Lot de fabrication synthétique. */
export const SYNTH_LOT = '019acb00-0000-7000-9000-000000410001' as UUID;

/** Nécessité médicale complète (11 rubriques de l'annexe A, texte synthétique). */
export const FULL_ANNEX_A = {
  sections: ANNEX_A_SECTIONS.map((code) => ({ code, answer: `Réponse synthétique ${code}.` })),
};

/** Crée une ERS synthétique. */
export function createHha(
  t: M4TestBed,
  over: { probability?: string; severity?: string; sections?: number } = {},
) {
  return t.hha.create(t.as('qa'), {
    sourceType: 'licensor_notice',
    hazard: 'Contamination particulaire (synthétique).',
    exposedPopulation: 'Patients adultes (synthétique).',
    probability: over.probability ?? 'medium',
    severity: over.severity ?? 'serious',
    medicalNecessity: over.sections
      ? { sections: FULL_ANNEX_A.sections.slice(0, over.sections) }
      : FULL_ANNEX_A,
    shortageRisk: false,
  });
}

/** Corps d'une décision de rappel (sans la preuve de signature). */
export function recallDecision(
  recallClass: 'I' | 'II' | 'III',
  over: Record<string, unknown> = {},
) {
  return {
    decision: 'recall' as const,
    proposedClass: recallClass,
    recall: {
      lotIds: [SYNTH_LOT],
      levels: ['wholesaler', 'retail_pharmacy', 'hospital'],
      reason: 'Contamination particulaire (synthétique).',
      problemIdentifiedAt: '2027-03-09T15:00:00Z',
      plannedStartAt: '2027-03-12T13:00:00Z',
      plannedEndAt: '2027-04-30T21:00:00Z',
      causesShortage: false,
      orderedByMinister: false,
      ...over,
    },
  };
}

/** Signe la décision d'une ERS (défi → preuve → décision) ; l'horloge fixe le jour 0. */
export async function decide(t: M4TestBed, hhaId: UUID, body: Record<string, unknown>) {
  const qa = t.as('qa');
  const challenge = await t.hha.decisionChallenge(qa, hhaId, body);
  return t.hha.decide(qa, hhaId, { ...body, esign: t.proof(qa, challenge) });
}
