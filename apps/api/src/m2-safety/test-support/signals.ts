/**
 * Signaux synthétiques pour les tests (création, validation et évaluation par un PSQ).
 *
 * @packageDocumentation
 */
import type { UUID } from '@biovigil/contracts';
import { SYNTH, type M2TestBed } from './setup.js';

/** Crée un signal détecté (tapentadol, PT synthétique). */
export async function detectedSignal(t: M2TestBed, opts: { emergingIssue?: boolean } = {}) {
  const s = await t.signals.create(t.as('pv_specialist'), {
    substanceId: SYNTH.tapentadol,
    presentationIds: [SYNTH.din99999902],
    title: 'SYNTH : somnolence inhabituelle',
    meddraPtCode: 10041349,
    meddraVersion: '29.1',
    sourceType: 'aggregate_detection',
    sourceRefs: [],
    emergingIssue: opts.emergingIssue ?? false,
  });
  return s.id as UUID;
}

/** Valide un signal (medical_reviewer, signature `reviewed`). */
export async function validateSignal(
  t: M2TestBed,
  id: UUID,
  priority: 'high' | 'medium' | 'low' = 'high',
) {
  const ctx = t.as('medical_reviewer');
  const ch = await t.signals.signChallenge(ctx, id, 'reviewed');
  return t.signals.validate(ctx, id, {
    validated: true,
    rationale: 'SYNTH : non mentionné dans l’information de référence ; preuve modérée.',
    priority,
    priorityCriteria: { seriousness: 4, outcome: 3, vulnerable_populations: 4 },
    esign: t.proof(ctx, ch),
  });
}

/** Mène un signal jusqu'à « évalué ». */
export async function assessedSignal(t: M2TestBed) {
  const id = await detectedSignal(t);
  await validateSignal(t, id);
  await t.signals.assess(t.as('medical_reviewer'), id, {
    assessmentDocumentVersionId: SYNTH.assessmentVersion,
    conclusion: 'potential_risk',
  });
  return id;
}

/** Décision du pv_head (signature `approved`). */
export async function decideSignal(
  t: M2TestBed,
  id: UUID,
  actions: { type: string; description: string; ownerId: UUID }[],
) {
  const ctx = t.as('pv_head');
  const ch = await t.signals.signChallenge(ctx, id, 'approved');
  return t.signals.decide(ctx, id, {
    decisionRationale: 'SYNTH : mise à jour de l’étiquette et information du concédant.',
    conclusion: 'potential_risk',
    actions,
    esign: t.proof(ctx, ch),
  });
}
