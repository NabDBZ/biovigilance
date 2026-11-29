// Tests d'acceptation M2 (spec §13) — demandes de Santé Canada (lot M2-09). Titres identiques à
// `demandes.feature`. Données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { createM2TestBed, SYNTH } from '../../../src/m2-safety/test-support/setup.js';

const letter = (type: string, extra: Record<string, unknown> = {}) => ({
  type,
  legalBasis: type === 'irsr_request' ? 'C.01.019' : 'C.01.018(5)',
  letterAttachmentId: SYNTH.evidence,
  letterDate: '2027-03-30',
  receivedAt: '2027-04-01T14:00:00.000Z',
  substanceId: SYNTH.tapentadol,
  scope: 'SYNTH : sujet de préoccupation fictif.',
  ...extra,
});

async function tasksOf(t: ReturnType<typeof createM2TestBed>, id: string) {
  const q = await t.biz.tasks.myQueue(t.as('pv_head', 'regulatory_affairs'), {
    includeRoleQueues: true,
  });
  return q.items.filter((x) => x.entity.id === id).map((x) => x.type);
}

describe('Fonctionnalité: Calendrier des RSA', () => {
  it('@REQ-M2-011 Scénario: Avertissement pour un RSSP à moins de 30 jours', async () => {
    const t = createM2TestBed('2027-04-01T15:00:00Z');
    // Étant donné une demande "irsr_request" reçue le "2027-04-01" avec une échéance au "2027-04-20"
    // Et l'indicateur "seriousImminentRisk" à faux
    // Quand j'enregistre la demande
    const r = await t.hcRequests.create(
      t.as('pv_specialist'),
      letter('irsr_request', { dueAt: '2027-04-21T03:59:59.000Z', seriousImminentRisk: false }),
    );
    // Alors un avertissement indique que le délai est inférieur à 30 jours
    expect(r.shortNoticeWarning).toBe(true);
    // Et une tâche "répondre à la lettre (occasion d'être entendu)" est créée
    expect(await tasksOf(t, r.id)).toContain('m2.hc_request.respond_hearing');
    const [dl] = await t.platform.deadlines.listForEntity({
      module: 'm2',
      type: 'm2_hc_request',
      id: r.id as UUID,
    });
    expect(dl?.rule).toBe('M2_HC_IRSR_DUE');
  });

  it('@REQ-M2-005 Scénario: Demande sans date dans la lettre', async () => {
    const t = createM2TestBed('2027-04-01T15:00:00Z');
    const r = await t.hcRequests.create(t.as('regulatory_affairs'), letter('asr_request'));
    expect(r.dueIsProvisional).toBe(true);
    expect(Date.parse(r.dueAt ?? '')).toBe(Date.parse('2027-05-01T23:59:59-04:00'));
    expect(await tasksOf(t, r.id)).toContain('m2.hc_request.obtain_due_date');
  });
});
