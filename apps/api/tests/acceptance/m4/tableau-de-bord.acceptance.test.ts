// Tests d'acceptation M4 — tableau de bord et file de travail (lot M4-20). Titres identiques à
// `tableau-de-bord.feature`. Données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import { m4DashboardSchema, m4WorkItemListSchema } from '@biovigil/contracts/m4';
import { describe, expect, it } from 'vitest';
import { newRecall } from '../../../src/m4-recalls/test-support/fixtures.js';
import {
  SYNTH_FACILITY_LICENCE,
  SYNTH_SUBSTANCE,
  createM4TestBed,
} from '../../../src/m4-recalls/test-support/setup.js';

describe('Fonctionnalité: Tableau de bord de conformité', () => {
  it('@REQ-M4-001 @REQ-M4-040 Scénario: Chaque dossier affiche son état, son échéance à la minute, son responsable et sa prochaine action', async () => {
    const t = createM4TestBed('2027-03-10T19:05:00Z');
    const { recallId } = await newRecall(t, 'I');
    const inc = await t.rsd.create(t.as('qp_rsd'), {
      facilityLicenceId: SYNTH_FACILITY_LICENCE,
      knowledgeAt: '2027-03-10T19:00:00Z',
      type: 'theft',
      description: 'Vol à la voûte (synthétique).',
      lines: [{ substanceId: SYNTH_SUBSTANCE, qtyUnits: 3 }],
    });
    await t.rsd.qualify(t.as('qp_rsd'), inc.id as UUID, { type: 'theft' });
    const items = m4WorkItemListSchema.parse({
      items: await t.dashboard.workItems(t.as('qp_rsd')),
    }).items;
    const recall = items.find((i) => i.id === recallId)!;
    expect(recall).toMatchObject({
      kind: 'recall',
      status: 'decided',
      ownerRole: 'qa',
      nextAction: 'send_frm0356_initial',
      deadline: { rule: 'M4_RECALL_HC_INITIAL_24H', hourly: true },
    });
    const incident = items.find((i) => i.id === inc.id)!;
    expect(incident).toMatchObject({
      ownerRole: 'qp_rsd',
      nextAction: 'report_police',
      deadline: { rule: 'M4_RSD_THEFT_POLICE_24H', hourly: true },
    });
    expect(Date.parse(incident.deadline!.dueAt)).toBe(Date.parse('2027-03-11T19:00:00Z'));
    const ra = await t.dashboard.workItems(t.as('pv_specialist'));
    expect(ra.some((i) => i.kind === 'rsd_incident')).toBe(false);
    const dash = m4DashboardSchema.parse(await t.dashboard.dashboard(t.as('qp_rsd')));
    expect(dash.indicators.find((i) => i.key === 'deadlines.due_24h')!.value).toBeGreaterThan(0);
    expect(dash.openDeadlines.length).toBeGreaterThan(3);
  });
});
