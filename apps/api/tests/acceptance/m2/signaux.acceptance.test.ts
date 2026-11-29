// Tests d'acceptation M2 (spec §13) — signaux (lot M2-11). Titres identiques à `signaux.feature`.
// Données 100 % synthétiques.
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { createM2TestBed } from '../../../src/m2-safety/test-support/setup.js';
import {
  assessedSignal,
  decideSignal,
  detectedSignal,
} from '../../../src/m2-safety/test-support/signals.js';

describe('Fonctionnalité: Signaux', () => {
  it('@REQ-M2-015 @REQ-M2-016 Scénario: Validation datée et signée avec justification', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    // Étant donné un signal "détecté" sur la substance "tapentadol"
    const id = await detectedSignal(t);
    const ctx = t.as('medical_reviewer');
    // Quand un "medical_reviewer" le déclare "validé" sans justification
    const ch = await t.signals.signChallenge(ctx, id, 'reviewed');
    const err = await t.signals
      .validate(ctx, id, { validated: true, priority: 'high', esign: t.proof(ctx, ch) })
      .catch((e: unknown) => e);
    // Alors la réponse est "422 VALIDATION"
    expect(isBiovigilError(err) && err.code).toBe('VALIDATION');
    // Quand il le valide avec une justification et sa signature électronique
    const s = await t.signals.validate(ctx, id, {
      validated: true,
      rationale: 'SYNTH : preuve suffisante, pertinence clinique établie.',
      priority: 'high',
      esign: t.proof(ctx, ch),
    });
    // Alors "validatedAt" et "validationSignatureId" sont renseignés
    expect(s.validatedAt).toBe('2027-03-01T15:00:00.000Z');
    expect(s.validationSignatureId).toBeTruthy();
    // Et un événement d'audit est enregistré
    const audit = await t.core.audit.query(
      t.as('pv_head'),
      { entity: { module: 'm2', type: 'm2_signal', id } },
      {},
    );
    expect(audit.items.some((e) => e.action === 'sign')).toBe(true);
  });

  it('@REQ-M2-019 Scénario: Information obligatoire du concédant', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    // Étant donné un signal évalué sur un produit sous licence croisée (valeur prudente)
    const id = await assessedSignal(t);
    // Quand le pv_head enregistre la décision sans action "licensor_communication"
    const err = await decideSignal(t, id, [
      { type: 'label_update', description: 'SYNTH', ownerId: t.as('pv_head').actor.id as UUID },
    ]).catch((e: unknown) => e);
    // Alors la décision est refusée
    expect(isBiovigilError(err) && err.i18nKey).toBe('m2.errors.licensor_communication_required');
    expect((await t.store.get('signal', id))?.status).toBe('assessed');
  });

  it('@REQ-M2-014 @REQ-M2-018 Scénario: Enjeu émergent validé sous 7 jours', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    const id = await detectedSignal(t, { emergingIssue: true });
    const [dl] = await t.platform.deadlines.listForEntity({ module: 'm2', type: 'm2_signal', id });
    expect(dl?.rule).toBe('M2_SIGNAL_VALIDATION');
    expect(Date.parse(dl!.dueAt)).toBe(Date.parse('2027-03-08T23:59:59-05:00'));
  });
});
