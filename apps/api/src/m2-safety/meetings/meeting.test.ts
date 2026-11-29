// Réunions d'innocuité (M2-14) : ordre du jour, cycle de 30 j, procès-verbal lié aux signaux.
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { createM2TestBed } from '../test-support/setup.js';
import { detectedSignal } from '../test-support/signals.js';

describe('M2-14 réunions d’innocuité', () => {
  it('ordre du jour, réunion, cycle satisfait puis replanifié, procès-verbal', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    const sig = await detectedSignal(t);
    const agenda = await t.meetings.agenda(t.as('pv_specialist'));
    expect(agenda.items).toEqual([expect.objectContaining({ signalId: sig, reason: 'open' })]);
    expect(agenda.lastMeetingAt).toBeNull();
    const head = t.as('pv_head');
    const m1 = await t.meetings.create(head, {
      heldAt: '2027-03-01T14:00:00Z',
      attendeeIds: [head.actor.id],
      signalIds: [sig],
    });
    const [cycle] = await t.platform.deadlines.listForEntity({
      module: 'm2',
      type: 'm2_safety_meeting',
      id: m1.id as UUID,
    });
    expect(cycle?.rule).toBe('M2_SAFETY_MEETING_CYCLE');
    expect(Date.parse(cycle!.dueAt)).toBe(Date.parse('2027-03-31T23:59:59-04:00'));
    expect((await t.meetings.agenda(head)).nextMeetingDueAt).toBe(cycle!.dueAt);
    const { documentId } = await t.meetings.createMinutes(head, m1.id as UUID, {
      language: 'fr',
      decisions: 'SYNTH : poursuivre la validation.',
    });
    const doc = await t.platform.documents.get(head, documentId as UUID);
    expect(doc.title).toContain('TPL-M2-MINUTES');
    const again = await t.meetings
      .createMinutes(head, m1.id as UUID, { decisions: 'x' })
      .catch((e: unknown) => e);
    expect(isBiovigilError(again) && again.code).toBe('INVALID_STATE');
    t.clock.advance(5 * 86_400_000);
    await t.meetings.create(head, {
      heldAt: '2027-03-05T14:00:00Z',
      attendeeIds: [head.actor.id],
      signalIds: [],
    });
    const after = await t.platform.deadlines.listForEntity({
      module: 'm2',
      type: 'm2_safety_meeting',
      id: m1.id as UUID,
    });
    expect(after[0]?.status).toBe('met');
  });

  it('refuse une réunion future ou un signal inconnu', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    const head = t.as('pv_head');
    const fut = await t.meetings
      .create(head, { heldAt: '2027-04-01T00:00:00Z', attendeeIds: [head.actor.id], signalIds: [] })
      .catch((e: unknown) => e);
    expect(isBiovigilError(fut) && fut.code).toBe('VALIDATION');
    const unk = await t.meetings
      .create(head, {
        heldAt: '2027-03-01T00:00:00Z',
        attendeeIds: [head.actor.id],
        signalIds: ['019ac999-0000-7000-8000-000000000001'],
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(unk) && unk.code).toBe('NOT_FOUND');
  });
});
