// Client typé de M1 (lot M1-20) contre les gestionnaires MSW : réponses validées par les contrats,
// démasquage par code de motif, corps validés avant l'envoi ; compte à rebours à la minute.
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { M1ApiError, m1Api } from '../../app/[locale]/(pv)/pv/_lib/api-client';
import { minuteCountdown } from '../../app/[locale]/(pv)/pv/_lib/countdown';
import { M1_IDS, createM1Handlers, createM1MockState, type M1MockState } from '../m1/handlers';

process.env.NEXT_PUBLIC_API_BASE_URL = 'http://api.test';
let state: M1MockState = createM1MockState();
const server = setupServer(...createM1Handlers(state));

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  state = Object.assign(state, createM1MockState());
});
afterAll(() => server.close());

describe('client de M1', () => {
  it('liste les cas : état, échéance, responsable et prochaine action', async () => {
    const out = await m1Api.cases();
    expect(out.items[0]).toMatchObject({
      status: 'medical_review',
      ownerRole: 'medical_reviewer',
      nextAction: 'sign_review',
    });
    expect(out.items[0]?.deadline?.rule).toBe('M1_HC_SERIOUS_DOMESTIC_ADR_15D');
  });

  it('PII masquées par défaut ; démasquage par code de motif', async () => {
    const masked = await m1Api.getCase(M1_IDS.case);
    expect(masked.unmasked).toBe(false);
    expect(JSON.stringify(masked.sections)).not.toContain('SYNTH Nom');
    const clear = await m1Api.getCase(M1_IDS.case, 'medical_assessment');
    expect(clear.unmasked).toBe(true);
    expect(state.unmaskedWith).toBe('medical_assessment');
  });

  it('valide le formulaire avant l’envoi (aucun appel si invalide)', async () => {
    await expect(
      m1Api.submitInternalForm({
        awareAt: 'hier',
        reporter: {},
        products: [],
        event: { description: '' },
      } as never),
    ).rejects.toBeInstanceOf(M1ApiError);
    expect(state.submittedForms).toHaveLength(0);
    const ok = await m1Api.submitInternalForm({
      awareAt: '2027-03-04T14:00:00.000Z',
      reporter: { name: 'SYNTH' },
      products: [{ name: 'SYNTH Bio-Oxycodone' }],
      event: { description: 'SYNTH somnolence' },
    });
    expect(ok.intakeNumber).toBe('BIO-INT-2027-000042');
  });

  it('signature : preuve de réauthentification puis soumission signée', async () => {
    const proof = await m1Api.completeReauth(M1_IDS.challenge, 'SYNTHCODE');
    const r = await m1Api.submitMessage(M1_IDS.message, proof);
    expect(r.signatureId).toBe(M1_IDS.signature);
    const acks = await m1Api.messages();
    expect(acks.items[0]?.acks[0]?.batchCode).toBe('AA');
  });
});

describe('compte à rebours à la minute', () => {
  const now = new Date('2027-03-05T12:00:00Z');
  it('découpe jours, heures et minutes', () => {
    expect(minuteCountdown('2027-03-08T16:25:30Z', now)).toMatchObject({
      overdue: false,
      days: 3,
      hours: 4,
      minutes: 25,
      tone: 'warning',
    });
  });
  it('une minute de retard est un retard', () => {
    expect(minuteCountdown('2027-03-05T11:59:00Z', now)).toMatchObject({
      overdue: true,
      days: 0,
      hours: 0,
      minutes: 1,
      tone: 'danger',
    });
  });
});
