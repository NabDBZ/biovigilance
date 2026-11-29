// M1-23 : causalité — OMS-UMC, Naranjo, opinion du déclarant, valeurs prudentes, matrice
// produit × réaction, proposition et confirmation auditées. REQ-M1-008. Données synthétiques.
import { describe, expect, it } from 'vitest';
import { caseWithSections, fullSections, toMedicalReview } from '../test-support/cases.js';
import { createM1TestBed } from '../test-support/setup.js';
import { CausalityService, resolveAssessment } from './causality.service.js';
import {
  naranjoScore,
  suggestWhoUmc,
  whoUmcReasonablePossibility,
  type NaranjoAnswer,
} from './methods.js';

const psp = () =>
  fullSections({
    sourceNature: 'solicited',
    reportType: 'study',
    study: { programType: 'psp' },
  });

async function bed(solicited = true) {
  const t = createM1TestBed();
  const causality = new CausalityService(t.platform, t.cases);
  const st = solicited
    ? await caseWithSections(t, psp(), {
        channel: 'patient_support_program',
        sourceNature: 'solicited',
      })
    : await caseWithSections(t);
  return { t, causality, caseId: st.case.id };
}

const base = { productSeq: 1, reactionSeq: 1 } as const;

describe('M1-23 méthodes', () => {
  it('Naranjo : score et catégorie', () => {
    const all = (a: NaranjoAnswer) => Array.from({ length: 10 }, () => a);
    expect(naranjoScore(all('yes'))).toEqual({ score: 8, category: 'probable' });
    const max = all('yes').map((a, i) => (i === 4 || i === 5 ? 'no' : a));
    expect(naranjoScore(max)).toEqual({ score: 13, category: 'definite' });
    expect(naranjoScore(all('no'))).toEqual({ score: 1, category: 'possible' });
    expect(naranjoScore(all('unknown'))).toEqual({ score: 0, category: 'doubtful' });
    const probable: NaranjoAnswer[] = [
      'yes',
      'yes',
      'yes',
      'unknown',
      'no',
      'unknown',
      'unknown',
      'unknown',
      'unknown',
      'unknown',
    ];
    expect(naranjoScore(probable)).toEqual({ score: 6, category: 'probable' });
    expect(() => naranjoScore(['yes'])).toThrow(RangeError);
  });

  it('OMS-UMC : possibilité raisonnable prudente et catégorie suggérée', () => {
    expect(whoUmcReasonablePossibility('unlikely')).toBe(false);
    expect(whoUmcReasonablePossibility('unassessable_unclassifiable')).toBe(true);
    expect(whoUmcReasonablePossibility('conditional_unclassified')).toBe(true);
    const c = {
      plausibleTimeRelationship: true,
      alternativeExplanation: 'none',
      dechallenge: 'positive',
      rechallenge: 'positive',
    } as const;
    expect(suggestWhoUmc(c)).toBe('certain');
    expect(suggestWhoUmc({ ...c, rechallenge: 'na' })).toBe('probable_likely');
    expect(suggestWhoUmc({ ...c, alternativeExplanation: 'possible' })).toBe('possible');
    expect(
      suggestWhoUmc({
        ...c,
        plausibleTimeRelationship: 'improbable',
        alternativeExplanation: 'plausible',
      }),
    ).toBe('unlikely');
    expect(suggestWhoUmc({ ...c, plausibleTimeRelationship: false })).toBe('possible');
    expect(suggestWhoUmc({ ...c, moreDataPending: true })).toBe('conditional_unclassified');
    expect(suggestWhoUmc({ ...c, insufficientInformation: true })).toBe(
      'unassessable_unclassifiable',
    );
  });

  it('résolution : dérivée par la méthode, « oui » plus prudent permis, « non » contraire refusé', () => {
    const r = (x: object) =>
      resolveAssessment({ ...base, source: 'company', method: 'who_umc', ...x } as never);
    expect(r({ whoUmc: 'possible' })).toEqual({ result: 'possible', reasonablePossibility: true });
    expect(r({ whoUmc: 'unlikely' })).toEqual({ result: 'unlikely', reasonablePossibility: false });
    expect(r({ whoUmc: 'unlikely', reasonablePossibility: true }).reasonablePossibility).toBe(true);
    expect(() => r({ whoUmc: 'probable_likely', reasonablePossibility: false })).toThrow(
      expect.objectContaining({ i18nKey: 'm1.errors.causality_not_prudent' }),
    );
    expect(() => r({ result: 'sans doute' })).toThrow(
      expect.objectContaining({ i18nKey: 'm1.errors.causality_who_umc_category' }),
    );
    expect(
      resolveAssessment({
        ...base,
        source: 'company',
        method: 'naranjo',
        naranjoAnswers: Array(10).fill('unknown'),
      } as never),
    ).toEqual({ result: 'doubtful (0)', reasonablePossibility: false });
    expect(() =>
      resolveAssessment({ ...base, source: 'company', method: 'naranjo' } as never),
    ).toThrow();
    expect(
      resolveAssessment({
        ...base,
        source: 'reporter',
        method: 'reporter_opinion',
        result: 'related',
      } as never),
    ).toEqual({ result: 'related', reasonablePossibility: true });
    expect(() =>
      resolveAssessment({
        ...base,
        source: 'company',
        method: 'reporter_opinion',
        result: 'related',
      } as never),
    ).toThrow();
    expect(
      resolveAssessment({
        ...base,
        source: 'company',
        method: 'global_introspection',
        result: 'SYNTH possible link',
      } as never),
    ).toEqual({ result: 'SYNTH possible link', reasonablePossibility: true });
    expect(() =>
      resolveAssessment({ ...base, source: 'company', method: 'other' } as never),
    ).toThrow();
  });
});

describe('M1-23 matrice, proposition et confirmation', () => {
  it('le médecin évaluateur enregistre la matrice : auditée, icsr.case.updated, déclarant respecté', async () => {
    const { t, causality, caseId } = await bed();
    const before = await causality.matrix(t.as('qa'), caseId, 1);
    expect(before).toMatchObject({ implicit: false, sourceNature: 'solicited' });
    expect(before.cells).toEqual([
      {
        productSeq: 1,
        reactionSeq: 1,
        assessments: [],
        reasonablePossibility: false,
        missing: true,
      },
    ]);
    const ctx = t.as('medical_reviewer');
    const m = await causality.confirm(ctx, caseId, 1, {
      causalities: [
        {
          ...base,
          source: 'company',
          method: 'who_umc',
          whoUmc: 'unlikely',
          dechallenge: 'negative',
        },
        { ...base, source: 'reporter', method: 'reporter_opinion', result: 'related' },
      ],
      reason: 'SYNTH évaluation initiale',
    });
    // L'opinion du déclarant suffit à la possibilité raisonnable (REQ-M1-008).
    expect(m.cells[0]).toMatchObject({ reasonablePossibility: true, missing: false });
    expect(m.cells[0]?.assessments[0]).toMatchObject({
      result: 'unlikely',
      reasonablePossibility: false,
      assessedById: ctx.actor.id,
      assessedAt: '2027-03-04T15:00:00.000Z',
    });
    expect((await t.cases.state(caseId)).sections.causalities).toHaveLength(2);
    const ev = t.core.audit.all().findLast((e) => e.action === 'update');
    expect(ev).toMatchObject({
      reason: 'SYNTH évaluation initiale',
      entityType: 'icsr_case_version',
    });
    expect(t.core.events.published().at(-1)).toMatchObject({
      name: 'icsr.case.updated',
      payload: { caseId, versionNo: 1, changedSections: ['G'] },
    });
  });

  it('le spécialiste PV propose sans écrire ; il ne peut pas confirmer ; un employé ne lit pas', async () => {
    const { t, causality, caseId } = await bed();
    const body = { causalities: [{ ...base, source: 'company', whoUmc: 'possible' }] };
    const p = await causality.propose(t.as('pv_specialist'), caseId, 1, body);
    expect(p.cells[0]).toMatchObject({ reasonablePossibility: true, missing: false });
    expect((await t.cases.state(caseId)).sections.causalities).toEqual([]);
    await expect(causality.confirm(t.as('pv_specialist'), caseId, 1, body)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(causality.matrix(t.as('employee'), caseId)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('refuse un couple inconnu, un doublon de source et un champ inconnu', async () => {
    const { t, causality, caseId } = await bed();
    const ctx = t.as('medical_reviewer');
    const c = { ...base, source: 'company', whoUmc: 'possible' };
    await expect(
      causality.confirm(ctx, caseId, 1, { causalities: [{ ...c, reactionSeq: 9 }] }),
    ).rejects.toMatchObject({ i18nKey: 'm1.errors.causality_pair_unknown' });
    await expect(causality.confirm(ctx, caseId, 1, { causalities: [c, c] })).rejects.toMatchObject({
      i18nKey: 'm1.errors.causality_duplicate',
    });
    await expect(
      causality.confirm(ctx, caseId, 1, { causalities: [{ ...c, extra: 1 }] }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('cas spontané : causalité implicite, aucune évaluation exigée', async () => {
    const { t, causality, caseId } = await bed(false);
    const m = await causality.matrix(t.as('pv_specialist'), caseId);
    expect(m).toMatchObject({ implicit: true });
    expect(m.cells.every((c) => c.reasonablePossibility && !c.missing)).toBe(true);
  });

  it('la matrice reste modifiable pendant la revue médicale', async () => {
    const { t, causality, caseId } = await bed(false);
    await toMedicalReview(t, caseId);
    await causality.confirm(t.as('medical_reviewer'), caseId, 1, {
      causalities: [{ ...base, source: 'company', whoUmc: 'possible' }],
    });
    expect((await t.cases.state(caseId)).sections.causalities).toHaveLength(1);
  });
});
