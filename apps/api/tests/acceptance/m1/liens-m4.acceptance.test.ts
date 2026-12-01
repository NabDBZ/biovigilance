// Liens avec M4 (lot M1-33) : `liens-m4.feature`. Données synthétiques.
import type { NotifyInput } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { M4BridgeService } from '../../../src/m1-icsr/m4-bridge/m4-bridge.service.js';
import {
  FULL_DESCRIPTORS,
  caseWithSections,
  criteriaAt,
} from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

function bed() {
  const t = createM1TestBed();
  const sent: NotifyInput[] = [];
  const platform = {
    ...t.platform,
    notifications: {
      ...t.platform.notifications!,
      async notify(ctx: unknown, input: NotifyInput) {
        sent.push(input);
        return t.biz.notifications.notify(ctx as never, input);
      },
    },
  };
  const bridge = new M4BridgeService(platform, t.repo, t.cases);
  bridge.attach(t.intakes);
  return { t, bridge, sent };
}
const events = (t: ReturnType<typeof createM1TestBed>, name: string) =>
  t.core.events.published().filter((e) => e.name === name);

describe('Liens avec M4 (M1-33)', () => {
  it('@REQ-M1-041 @REQ-M1-024 Scénario: détournement dans un cas d’opioïde — événement sans PII, lot, m4NotifiedAt, notification', async () => {
    const { t, bridge, sent } = bed();
    const st = await caseWithSections(t);
    const res = await bridge.addFlag(t.as('pv_specialist'), st.case.id, { situation: 'diversion' });
    expect(res.notified).toEqual(['diversion']);
    const [e] = events(t, 'icsr.case.special_situation_flagged');
    expect(e?.payload).toMatchObject({
      caseId: st.case.id,
      situations: ['diversion'],
      batchLots: ['SYNTH-LOT-01'],
    });
    expect(JSON.stringify(e?.payload)).not.toContain('SYNTHCANARY');
    const after = await t.cases.state(st.case.id);
    expect(after.sections.flags[0]?.m4NotifiedAt).toBeTruthy();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ template: 'm1.m4_safety_alert', to: [{ role: 'qp_rsd' }] });
    expect(JSON.stringify(sent[0])).not.toContain('SYNTHCANARY');
    // Aucun doublon d'événement au deuxième ajout.
    const again = await bridge.addFlag(t.as('pv_specialist'), st.case.id, {
      situation: 'diversion',
    });
    expect(again.notified).toEqual([]);
    expect(again.alreadyNotified).toEqual(['diversion']);
    expect(events(t, 'icsr.case.special_situation_flagged')).toHaveLength(1);
  });

  it('@REQ-M1-041 Scénario: information sans EI — événement sans identifiant de cas', async () => {
    const { t } = bed();
    const ctx = t.as('pv_specialist');
    const { id } = await t.intakes.submit(ctx, {
      channel: 'phone',
      receivedAt: '2027-03-04T14:00:00Z',
      summaryFree: 'SYNTHCANARY vol de fioles',
    });
    await t.intakes.checkValidity(ctx, id, {
      criteria: criteriaAt('2027-03-04T14:00:00Z'),
      descriptors: FULL_DESCRIPTORS,
      nonCaseInformation: { category: 'diversion', rationale: 'SYNTH vol sans effet indésirable' },
    });
    const [e] = events(t, 'icsr.case.special_situation_flagged');
    expect(e?.payload).toMatchObject({ intakeId: id, situations: ['diversion'] });
    expect((e?.payload as { caseId?: string }).caseId).toBeUndefined();
    expect(JSON.stringify(e?.payload)).not.toContain('SYNTHCANARY');
  });

  it('@REQ-M1-041 Scénario: problème de qualité — événement par produit et lot, sans doublon', async () => {
    const { t, bridge } = bed();
    const st = await caseWithSections(t);
    await bridge.addFlag(t.as('pv_specialist'), st.case.id, { situation: 'quality_defect' });
    const q = events(t, 'icsr.case.quality_issue_flagged');
    expect(q).toHaveLength(1);
    expect(q[0]?.payload).toMatchObject({ batchLot: 'SYNTH-LOT-01', situation: 'quality_defect' });
    expect(events(t, 'icsr.case.special_situation_flagged')).toHaveLength(0);
  });

  it('@REQ-M1-041 Scénario: repli par tâche critique si la notification est indisponible', async () => {
    const { t } = bed();
    const noNotif = { ...t.platform };
    delete noNotif.notifications;
    const bridge = new M4BridgeService(noNotif, t.repo, t.cases);
    const st = await caseWithSections(t);
    await bridge.addFlag(t.as('pv_specialist'), st.case.id, { situation: 'counterfeit' });
    const tasks = await t.biz.tasks.myQueue(t.as('qp_rsd'), { page: { limit: 20 } } as never);
    expect(JSON.stringify(tasks)).toContain('m1.m4_alert_followup');
  });
});
