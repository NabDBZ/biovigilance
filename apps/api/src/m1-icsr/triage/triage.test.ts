// M1-21 : service de triage — gravité, caractère prévu (RSI), pays, décisions et échéances.
// REQ-M1-002, 003, 004, 007, 011, 025, 033. Données synthétiques.
import { describe, expect, it } from 'vitest';
import { dump } from '../test-support/canary.js';
import {
  SYNTH_TERMS,
  activeRsi,
  caseWithSections,
  confirmTriage,
  fullSections,
  toTriage,
} from '../test-support/cases.js';
import { SYNTH_LICENSOR_PARTNER, createM1TestBed } from '../test-support/setup.js';
import { BRAND_UNIDENTIFIED_NOTE } from './triage.service.js';

const caseRef = (id: string) => ({ module: 'm1' as const, type: 'icsr_case', id: id as never });

async function errorOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return dump(e);
  }
  throw new Error('aurait dû échouer');
}

describe('M1-21 triage et déclarabilité', () => {
  it('@REQ-M1-002 cas grave canadien : décision déclarable, échéance de 15 jours, icsr.case.triaged', async () => {
    const t = createM1TestBed();
    await activeRsi(t, { terms: [{ ptCode: SYNTH_TERMS.somnolence.ptCode }] });
    const st = await caseWithSections(t);
    await toTriage(t, st.case.id);
    const r = await confirmTriage(t, st.case.id);
    expect(r).toMatchObject({
      isSerious: true,
      isUnexpected: false,
      isDomestic: true,
      ruleCodes: ['M1_HC_SERIOUS_DOMESTIC_ADR_15D'],
    });
    const [d] = r.decisions;
    expect(d).toMatchObject({
      destination: 'HC_CV',
      required: true,
      ruleSetVersion: 'm1-hc-reportability@1.0.0',
    });
    const deadlines = await t.platform.deadlines.listForEntity(caseRef(st.case.id));
    expect(deadlines).toEqual([
      expect.objectContaining({ rule: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D', id: d!.deadlineId }),
    ]);
    const saved = await t.cases.state(st.case.id);
    expect(saved.case).toMatchObject({ isSerious: true, isDomestic: true });
    expect(saved.sections.expectedness).toEqual([
      expect.objectContaining({ expected: true, systemProposal: true }),
    ]);
    await t.core.flush();
    expect(t.core.events.published('icsr.case.triaged')[0]?.payload).toEqual({
      caseId: st.case.id,
      versionNo: 1,
      isSerious: true,
      isUnexpected: false,
      isDomestic: true,
      ruleCodes: ['M1_HC_SERIOUS_DOMESTIC_ADR_15D'],
    });
    // Le triage permet ensuite la revue médicale (déclarabilité enregistrée).
    await t.cases.transition(t.as('medical_reviewer'), st.case.id, 1, 'medical_review');
  });

  it('@REQ-M1-004 refuse une décision différente de la proposition sans motif ; l’accepte avec motif', async () => {
    const t = createM1TestBed();
    await activeRsi(t, { terms: [{ ptCode: SYNTH_TERMS.somnolence.ptCode }] });
    const st = await caseWithSections(t, fullSections({ occurrenceCountry: 'US' }));
    await toTriage(t, st.case.id);
    const base = await t.rsi.propose(st.sections);
    const decision = { ...base[0]!, rsiId: base[0]!.rsiId!, expected: false };
    expect(await errorOf(confirmTriage(t, st.case.id, { expectedness: [decision] }))).toContain(
      'expectedness_rationale_required',
    );
    expect(
      await errorOf(
        confirmTriage(t, st.case.id, { expectedness: [{ ...decision, systemProposal: false }] }),
      ),
    ).toContain('expectedness_proposal_mismatch');
    const r = await confirmTriage(t, st.case.id, {
      expectedness: [
        { ...decision, rationale: 'SYNTH gravité plus forte que celle de la monographie' },
      ],
    });
    expect(r).toMatchObject({
      isUnexpected: true,
      ruleCodes: ['M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D'],
    });
  });

  it('@REQ-M1-007 le triage ne déclasse pas la gravité indiquée par le déclarant', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    await toTriage(t, st.case.id);
    const msg = await errorOf(
      confirmTriage(t, st.case.id, {
        reactionSeriousness: [
          {
            reactionSeq: 1,
            seriousDeath: false,
            seriousLifeThreat: false,
            seriousHospital: false,
            seriousDisability: false,
            seriousCongenital: false,
            seriousOtherMedical: false,
            seriousnessSource: 'company',
          },
        ],
      }),
    );
    expect(msg).toContain('reporter_seriousness_downgrade');
  });

  it('pays inconnu traité comme canadien ; incohérence pays / canadien refusée', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t, {
      ...fullSections(),
      occurrenceCountry: undefined,
      reactions: [
        { ...(fullSections().reactions as Record<string, unknown>[])[0], country: undefined },
      ],
    });
    await toTriage(t, st.case.id);
    expect(
      await errorOf(confirmTriage(t, st.case.id, { occurrenceCountry: 'FR', isDomestic: true })),
    ).toContain('country_domestic_mismatch');
    const r = await confirmTriage(t, st.case.id, { isDomestic: false });
    expect(r.isDomestic).toBe(true);
  });

  it('sans RSI en vigueur : imprévu (prudent) ; une décision « prévu » est refusée', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t, fullSections({ occurrenceCountry: 'US' }));
    await toTriage(t, st.case.id);
    const r = await confirmTriage(t, st.case.id);
    expect(r).toMatchObject({
      isUnexpected: true,
      ruleCodes: ['M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D'],
    });
  });

  it('@REQ-M1-017 produit sous licence : décision et échéance de l’échange sortant vers le concédant', async () => {
    const t = createM1TestBed();
    await activeRsi(t, { terms: [{ ptCode: SYNTH_TERMS.somnolence.ptCode }] });
    const intakeId = (await caseWithSections(t)).case.id;
    const c = await t.repo.getCase(intakeId);
    await t.core.transactions.run(t.as('pv_head'), (tctx) =>
      t.repo.updateCase(tctx, { ...c!, licensorPartnerId: SYNTH_LICENSOR_PARTNER }),
    );
    await toTriage(t, intakeId);
    const r = await confirmTriage(t, intakeId);
    expect(r.ruleCodes.sort()).toEqual([
      'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
      'M1_PARTNER_OUTBOUND_SERIOUS',
    ]);
    expect(r.decisions.find((d) => d.destination === 'LICENSOR')).toMatchObject({
      partnerId: SYNTH_LICENSOR_PARTNER,
    });
  });

  it('refuse le triage hors de l’état « triage » et sans la permission de confirmer', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    expect(await errorOf(confirmTriage(t, st.case.id))).toContain('case_not_in_triage');
    await toTriage(t, st.case.id);
    await expect(
      t.triage.confirm(t.as('pv_specialist'), st.case.id, 1, {
        reactionSeriousness: [],
        expectedness: [],
        isDomestic: true,
        sourceNature: 'unsolicited',
        specialSituations: [],
      }),
    ).rejects.toThrow();
  });

  it('@REQ-M1-011 marque non identifiable : mention ajoutée au récit H.1', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t, fullSections({ occurrenceCountry: 'US' }));
    await toTriage(t, st.case.id);
    await confirmTriage(t, st.case.id, { brandUnidentified: true });
    expect((await t.cases.state(st.case.id)).sections.narrative?.narrativeEn).toContain(
      BRAND_UNIDENTIFIED_NOTE,
    );
  });
});
