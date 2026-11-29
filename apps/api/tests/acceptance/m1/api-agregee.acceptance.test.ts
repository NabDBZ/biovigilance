// API agrégée (lot M1-32) : `api-agregee.feature`. Banc en mémoire de M1, données synthétiques.
import 'reflect-metadata';
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  aggregateCasesResponseSchema,
  annualSummarySchema,
  literatureCaseSearchResultSchema,
} from '@biovigil/contracts/m1';
import { attachRequestContext } from '@biovigil/identity/guard';
import { describe, expect, it } from 'vitest';
import { AggregateController } from '../../../src/m1-icsr/aggregate/aggregate.controller.js';
import { AggregateService } from '../../../src/m1-icsr/aggregate/aggregate.service.js';
import {
  SYNTH_PRODUCT_ID,
  caseWithSections,
  confirmTriage,
  fullSections,
  signVersion,
  toTriage,
} from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed, type M1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

function req(ctx: RequestContext) {
  const r = {};
  attachRequestContext(r, {
    correlationId: ctx.correlationId,
    locale: ctx.locale,
    receivedAt: '2027-03-04T15:00:00.000Z' as never,
    actor: ctx.actor,
  });
  return r;
}

/** Cas approuvé : triage, revue et approbation signées (version verrouillée). */
async function approvedCase(t: M1TestBed, sections = fullSections()) {
  const st = await caseWithSections(t, sections);
  await toTriage(t, st.case.id);
  await confirmTriage(t, st.case.id);
  await t.cases.transition(t.as('medical_reviewer'), st.case.id, 1, 'medical_review');
  await signVersion(t, t.as('medical_reviewer'), st.case.id, 1, 'reviewed');
  await signVersion(t, t.as('pv_head'), st.case.id, 1, 'approved');
  return st.case.id;
}

const controller = (t: M1TestBed) =>
  new AggregateController(new AggregateService(t.platform, t.repo));

describe('API agrégée (M1-32)', () => {
  it('@REQ-M1-029 @REQ-M1-032 Scénario: L’API agrégée ne sert que les versions verrouillées, sans PII, de façon reproductible', async () => {
    const t = createM1TestBed();
    const locked = await approvedCase(t);
    await caseWithSections(t);
    t.clock.set(new Date('2027-03-05T12:00:00Z'));
    const asOf = '2027-03-05T12:00:00.000Z';
    const query = { receivedFrom: '2027-03-01', receivedTo: '2027-03-31', asOf };
    const c = controller(t);
    const first = aggregateCasesResponseSchema.parse(await c.cases(query, req(t.as('pv_head'))));
    expect(first.total).toBe(1);
    const row = first.items[0]!;
    expect(row).toMatchObject({
      caseId: locked,
      versionNo: 1,
      serious: true,
      seriousnessCriteria: ['hospitalization'],
      suspectProductIds: [SYNTH_PRODUCT_ID],
      nullified: false,
    });
    expect(row.pts.length).toBe(1);
    const json = JSON.stringify(first);
    expect(json).not.toContain('SYNTHCANARY');
    expect(json).not.toContain('SY-AB');
    // Écriture ultérieure (nouveau cas verrouillé après `asOf`) : même résultat au même `asOf`.
    t.clock.set(new Date('2027-03-06T12:00:00Z'));
    await approvedCase(t);
    const again = aggregateCasesResponseSchema.parse(await c.cases(query, req(t.as('pv_head'))));
    expect(again).toEqual(first);
  });

  it('@REQ-M1-029 Scénario: Les métriques du sommaire annuel comptent les cas par gravité, produit et PT', async () => {
    const t = createM1TestBed();
    await approvedCase(t);
    t.clock.set(new Date('2027-03-10T12:00:00Z'));
    const out = annualSummarySchema.parse(
      await controller(t).annual({ from: '2026-04-01', to: '2027-03-31' }, req(t.as('pv_head'))),
    );
    expect(out.total).toBe(1);
    expect(out.bySeriousness).toEqual([{ key: 'serious', count: 1 }]);
    expect(out.byProduct).toEqual([{ key: SYNTH_PRODUCT_ID, count: 1 }]);
  });

  it('@REQ-M1-010 Scénario: La recherche de cas de littérature par DOI ne renvoie aucune PII', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(
      t,
      fullSections({
        literatureRefs: [
          {
            citation: 'SYNTH A. Article fictif. J Synth. 2027. PMID: 99000001',
            doi: '10.9999/synth.0001',
          },
        ],
      }),
    );
    const c = controller(t);
    const byDoi = literatureCaseSearchResultSchema.parse(
      await c.search({ doi: '10.9999/SYNTH.0001' }, req(t.as('pv_specialist'))),
    );
    expect(byDoi.map((r) => r.caseId)).toEqual([st.case.id as UUID]);
    const byPmid = literatureCaseSearchResultSchema.parse(
      await c.search({ pmid: '99000001' }, req(t.as('pv_specialist'))),
    );
    expect(byPmid).toHaveLength(1);
    await expect(c.search({}, req(t.as('pv_specialist')))).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });
});
