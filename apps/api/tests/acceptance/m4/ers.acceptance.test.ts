// Tests d'acceptation M4 — ERS (lot M4-06). Titres identiques à `ers.feature`. Données synthétiques.
import type { BiovigilError, UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { proposeRecallClass } from '../../../src/m4-recalls/hha/hha.service.js';
import {
  createHha,
  decide,
  recallDecision,
} from '../../../src/m4-recalls/test-support/fixtures.js';
import { createM4TestBed } from '../../../src/m4-recalls/test-support/setup.js';

async function reason(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return (e as BiovigilError).details?.reason ?? (e as Error).message;
  }
  throw new Error('aurait dû échouer');
}

describe('Fonctionnalité: Évaluation des risques pour la santé', () => {
  it("@REQ-M4-005 Scénario: L'assistant propose la classe du rappel selon la probabilité et la gravité", async () => {
    const t = createM4TestBed();
    const h = await createHha(t, { severity: 'serious', probability: 'medium' });
    expect(h.proposedClass).toBe('I');
    expect(h.number).toMatch(/^BIO-ERS-2027-\d{4}$/);
    expect(proposeRecallClass('low', 'moderate')).toBe('II');
    expect(proposeRecallClass('low', 'minor')).toBe('III');
    expect(proposeRecallClass('high', 'minor')).toBe('II');
    expect(proposeRecallClass('low', 'life_threatening')).toBe('II');
    expect(proposeRecallClass('high', 'life_threatening')).toBe('I');
    expect(proposeRecallClass('low', 'serious')).toBe('II');
  });

  it('@REQ-M4-011 Scénario: Décision de rappel refusée si la nécessité médicale est incomplète', async () => {
    const t = createM4TestBed();
    const h = await createHha(t, { sections: 5 });
    expect(
      await reason(t.hha.decisionChallenge(t.as('qa'), h.id as UUID, recallDecision('I'))),
    ).toBe('M4_MISSING_FIELD');
  });

  it('@REQ-M4-005 @REQ-M4-008 Scénario: Décision « pas de rappel » signée ; niveau détaillant exclu sans justification refusé', async () => {
    const t = createM4TestBed('2027-03-10T19:05:00Z');
    const h = await createHha(t);
    const wholesaleOnly = recallDecision('II', { levels: ['wholesaler'] });
    expect(await reason(t.hha.decisionChallenge(t.as('qa'), h.id as UUID, wholesaleOnly))).toBe(
      'M4_MISSING_FIELD',
    );
    const out = await decide(t, h.id as UUID, { decision: 'no_recall' });
    expect(out.hha.decision).toBe('no_recall');
    expect(out.hha.decidedAt).toBe('2027-03-10T19:05:00.000Z');
    expect(out.recallId).toBeNull();
    expect(t.core.events.published('supply.hha.decided')).toHaveLength(1);
  });
});
