// Cycle des signaux (M2-11) : décision avec actions, clôture bloquée par une action ouverte,
// réouverture, signal non validé, licence non croisée, HTTP. Données synthétiques.
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { startM2TestApp } from '../test-support/http.js';
import { createM2TestBed, SYNTH } from '../test-support/setup.js';
import {
  assessedSignal,
  decideSignal,
  detectedSignal,
  validateSignal,
} from '../test-support/signals.js';
import { priorityFromScore } from './signal.service.js';

describe('M2-11 registre et cycle des signaux', () => {
  it('décision, clôture après les actions, réouverture', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    const id = await assessedSignal(t);
    const owner = t.as('pv_head').actor.id as UUID;
    const decided = await decideSignal(t, id, [
      {
        type: 'licensor_communication',
        description: 'SYNTH : aviser le concédant',
        ownerId: owner,
      },
      { type: 'label_update', description: 'SYNTH : demande M5', ownerId: owner },
    ]);
    expect(decided.status).toBe('action_in_progress');
    expect(decided.decisionSignatureId).toBeTruthy();
    const blocked = await t.signals
      .close(t.as('pv_head'), id, { rationale: 'SYNTH' })
      .catch((e: unknown) => e);
    expect(isBiovigilError(blocked) && blocked.i18nKey).toBe('m2.errors.signal_actions_open');
    for (const a of decided.actions) {
      await t.signals.patchAction(t.as('pv_specialist'), id, a.id as UUID, { status: 'completed' });
    }
    expect((await t.store.get('signal', id))?.licensorInformedAt).toBeTruthy();
    const closed = await t.signals.close(t.as('pv_head'), id, {
      rationale: 'SYNTH : actions faites.',
    });
    expect(closed.status).toBe('closed');
    const reopened = await t.signals.reopen(t.as('medical_reviewer'), id, {
      reason: 'SYNTH : nouvelle série de cas',
      newInformationRef: { module: 'm1', entityType: 'icsr_case', entityId: SYNTH.evidence },
    });
    expect(reopened.status).toBe('in_assessment');
    expect(reopened.reopenCount).toBe(1);
    expect(t.core.events.published('safety.signal.reopened')).toHaveLength(1);
  });

  it('signal non validé ; décision sans action si le produit n’est pas sous licence croisée', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z', {
      licensing: { isCrossLicensed: async () => false },
    });
    const a = await detectedSignal(t);
    const ctx = t.as('pv_head');
    const ch = await t.signals.signChallenge(ctx, a, 'reviewed');
    const nv = await t.signals.validate(ctx, a, {
      validated: false,
      rationale: 'SYNTH : déjà connu (information de référence).',
      esign: t.proof(ctx, ch),
    });
    expect(nv.status).toBe('not_validated');
    const b = await assessedSignal(t);
    const d = await decideSignal(t, b, []);
    expect(d.status).toBe('closed');
  });

  it('évaluation : le signal range le document de la version reçue ; version inconnue refusée', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    const id = await assessedSignal(t);
    const s = await t.store.get('signal', id);
    expect(s?.status).toBe('assessed');
    expect(s?.assessmentDocumentId).toBe(SYNTH.assessmentDocument);
    const other = await detectedSignal(t);
    await validateSignal(t, other);
    const refused = await t.signals
      .assess(t.as('medical_reviewer'), other, {
        assessmentDocumentVersionId: SYNTH.evidence,
        conclusion: 'potential_risk',
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(refused) && refused.i18nKey).toBe(
      'm2.errors.assessment_document_version_not_found',
    );
    expect((await t.store.get('signal', other))?.status).toBe('validated');
  });

  it('priorité selon le score de la grille', () => {
    expect(priorityFromScore(11)).toBe('high');
    expect(priorityFromScore(5)).toBe('medium');
    expect(priorityFromScore(2)).toBe('low');
  });

  it('HTTP : création, fiche avec échéance, refus du qa', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    const app = await startM2TestApp(t);
    try {
      const body = {
        substanceId: SYNTH.tapentadol,
        title: 'SYNTH',
        meddraPtCode: 10041349,
        sourceType: 'literature',
      };
      expect((await app.call('POST', '/api/v1/m2/signals', { roles: ['qa'] }, body)).status).toBe(
        403,
      );
      const c = await app.call('POST', '/api/v1/m2/signals', { roles: ['pv_specialist'] }, body);
      expect(c.status).toBe(201);
      expect(String(c.body['number'])).toMatch(/^BIO-SIG-2027-\d{4}$/);
      const g = await app.call('GET', `/api/v1/m2/signals/${c.body['id'] as string}`, {
        roles: ['qp_rsd'],
      });
      expect((g.body['deadlines'] as { rule: string }[])[0]?.rule).toBe('M2_SIGNAL_VALIDATION');
    } finally {
      await app.close();
    }
  });
});
