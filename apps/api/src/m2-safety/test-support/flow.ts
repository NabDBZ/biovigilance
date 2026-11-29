/**
 * Parcours d'un RSA jusqu'à la version finale signée (banc d'essai de M2) : gel, compilation,
 * document, conclusion, signatures `authored`, `reviewed`, `approved`. Données synthétiques.
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import { lockedReport, twelveCases } from './fixtures.js';
import type { M2TestBed } from './setup.js';

export const UNAVAILABLE_EXPOSURE = {
  exposureDatasetIds: [],
  exposureUnavailableJustification: 'SYNTH : ventes non reçues (QO-65)',
};

/** Rapport en rédaction (gelé, compilé, document créé). */
export async function draftingReport(t: M2TestBed) {
  const r = await lockedReport(t);
  twelveCases(t);
  await t.compilation.compile(t.as('pv_specialist'), r.id as UUID, UNAVAILABLE_EXPOSURE);
  await t.documents.create(t.as('pv_specialist'), r.id as UUID, {
    templateCode: 'TPL-M2-ASR-CA',
    language: 'fr',
  });
  return r.id as UUID;
}

/** Signe une transition du rapport (défi + preuve OIDC fraîche). */
export async function signReport(
  t: M2TestBed,
  ctx: RequestContext,
  id: UUID,
  meaning: 'authored' | 'reviewed' | 'approved',
) {
  const challenge = await t.reports.signChallenge(ctx, id, meaning);
  return t.reports.transition(ctx, id, {
    to: meaning === 'authored' ? 'in_review' : 'final',
    esign: t.proof(ctx, challenge),
  });
}

/** Mène un rapport en rédaction jusqu'à `final` (auteur, PSQ réviseur, PSQ approbateur). */
export async function finalizeReport(t: M2TestBed, id: UUID) {
  await t.reports.concludeSignificantChange(t.as('pv_specialist'), id, {
    conclusion: 'none',
    rationale: 'SYNTH : aucun enjeu émergent pendant la période.',
  });
  await signReport(t, t.as('pv_specialist'), id, 'authored');
  await signReport(t, t.as('medical_reviewer'), id, 'reviewed');
  return signReport(t, t.as('pv_head'), id, 'approved');
}
