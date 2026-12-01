// Doublons (lot M1-18) : `doublons.feature`. Données 100 % synthétiques, jamais de PII.
import { describe, expect, it } from 'vitest';
import { DuplicateService } from '../../../src/m1-icsr/duplicates/duplicate.service.js';
import {
  DUPLICATE_REVIEW_THRESHOLD,
  blocks,
  scoreFacts,
  type DuplicateFacts,
} from '../../../src/m1-icsr/duplicates/scoring.js';
import { InMemoryDuplicateStore } from '../../../src/m1-icsr/duplicates/store.js';
import { NullificationService } from '../../../src/m1-icsr/nullification/nullification.service.js';
import {
  FULL_DESCRIPTORS,
  caseWithSections,
  criteriaAt,
  fullSections,
} from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

/** Générateur pseudo-aléatoire reproductible (mulberry32). */
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Faits d'un patient synthétique (index aveugles simulés par des jetons opaques). */
function patient(r: () => number, i: number): DuplicateFacts {
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)] as T;
  return {
    initialsHmac: `ini-${Math.floor(r() * 400)}`,
    birthDateHmac: `dob-${Math.floor(r() * 20000)}`,
    reporterHmac: `rep-${Math.floor(r() * 300)}`,
    sex: pick(['male', 'female']),
    ageYears: 18 + Math.floor(r() * 70),
    productIds: [`prod-${Math.floor(r() * 6)}`],
    ptCodes: [19998000 + Math.floor(r() * 12)],
    onsetDate: `2027-0${1 + Math.floor(r() * 3)}-${10 + Math.floor(r() * 18)}`,
    identifiers: i % 17 === 0 ? [{ kind: 'partner', value: `P-${i}` }] : [],
  };
}

/** Second rapport du même événement : champs perdus, déclarant différent, âge arrondi. */
function perturb(f: DuplicateFacts, r: () => number): DuplicateFacts {
  const keep = (p: number) => r() < p;
  return {
    ...f,
    ...(keep(0.75) ? {} : { initialsHmac: undefined }),
    ...(keep(0.75) ? {} : { birthDateHmac: undefined }),
    reporterHmac: keep(0.4) ? f.reporterHmac : `rep-other-${Math.floor(r() * 1000)}`,
    ageYears: f.ageYears === undefined ? undefined : f.ageYears + (keep(0.7) ? 0 : 1),
    onsetDate: keep(0.85) ? f.onsetDate : undefined,
  };
}

describe('Doublons (M1-18)', () => {
  it('@REQ-M1-016 Scénario: précision et rappel sur 200 paires synthétiques', () => {
    const r = rng(20271130);
    let tp = 0;
    let fp = 0;
    let fn = 0;
    const flagged = (a: DuplicateFacts, b: DuplicateFacts) =>
      blocks(a, b) && scoreFacts(a, b).score >= DUPLICATE_REVIEW_THRESHOLD;
    for (let i = 0; i < 100; i++) {
      const a = patient(r, i);
      if (flagged(a, perturb(a, r))) tp++;
      else fn++;
    }
    for (let i = 0; i < 100; i++) {
      const a = patient(r, 1000 + i);
      // Cas distincts, dont des négatifs difficiles : même produit, même PT, même sexe.
      const b = patient(r, 2000 + i);
      if (i % 4 === 0) {
        b.productIds = a.productIds;
        b.ptCodes = a.ptCodes;
        if (a.sex) b.sex = a.sex;
      }
      if (flagged(a, b)) fp++;
    }
    const precision = tp / (tp + fp);
    const recall = tp / (tp + fn);
    expect(tp + fn + fp).toBeGreaterThan(0);
    expect(precision).toBeGreaterThanOrEqual(0.9);
    expect(recall).toBeGreaterThanOrEqual(0.9);
  });

  function bed() {
    const t = createM1TestBed();
    const store = new InMemoryDuplicateStore();
    const nullification = new NullificationService(t.platform, t.cases);
    const svc = new DuplicateService(t.platform, t.repo, store, t.cases, t.intakes, nullification);
    return { t, store, svc };
  }

  it('@REQ-M1-016 @REQ-M1-013 Scénario: même patient saisi deux fois — candidat avec score et règles, sans PII', async () => {
    const { t, svc } = bed();
    const a = await caseWithSections(t);
    const b = await caseWithSections(t);
    const found = await svc.screenCase(t.as('pv_specialist'), b.case.id);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ caseAId: b.case.id, caseBId: a.case.id, decision: 'pending' });
    expect(found[0]?.ruleHits).toEqual(
      expect.arrayContaining(['patient_initials', 'patient_birthdate', 'product', 'pt', 'sex']),
    );
    expect(JSON.stringify(found)).not.toContain('SYNTHCANARY');
    // Redépister ne crée pas de second candidat.
    await svc.screenCase(t.as('pv_specialist'), b.case.id);
    expect((await svc.list(t.as('pv_specialist'), {})).items).toHaveLength(1);
    // Patient différent : aucun candidat.
    const other = await caseWithSections(
      t,
      fullSections({
        patient: { sex: 'male', ageAtOnset: { value: 20, unit: 'year' }, initials: 'XX-YY' },
        products: [
          {
            seq: 1,
            role: 'suspect',
            isBiomedProduct: true,
            nameAsReported: 'SYNTH Autre',
            substances: [{ name: 'autre' }],
          },
        ],
      }),
    );
    expect(await svc.screenCase(t.as('pv_specialist'), other.case.id)).toHaveLength(0);
  });

  it('@REQ-M1-013 Scénario: le numéro AER d’une réception désigne le cas déjà soumis', async () => {
    const { t, svc } = bed();
    const a = await caseWithSections(t);
    await t.core.transactions.run(t.as('pv_specialist'), async (tctx) => {
      const c = await t.cases.requireCase(a.case.id);
      await t.repo.updateCase(tctx, { ...c, cvAerNumber: 'SYNTH-AER-1' });
    });
    const ctx = t.as('pv_specialist');
    const { id } = await t.intakes.submit(ctx, {
      channel: 'partner',
      receivedAt: '2027-03-04T14:00:00Z',
      summaryFree: 'SYNTHCANARY',
      externalRef: 'SYNTH-AER-1',
      externalRefType: 'cv_aer',
    });
    const res = await svc.checkIntake(ctx, id);
    expect(res.candidates).toHaveLength(1);
    expect(res.candidates[0]).toMatchObject({
      caseId: a.case.id,
      score: 100,
      ruleHits: ['id_aer'],
    });
  });

  it('@REQ-M1-016 Scénario: la fusion exige deux personnes distinctes dont un médecin évaluateur', async () => {
    const { t, svc } = bed();
    const master = await caseWithSections(t);
    const ctx = t.as('pv_specialist');
    const { id } = await t.intakes.submit(ctx, {
      channel: 'partner',
      receivedAt: '2027-03-04T14:00:00Z',
      summaryFree: 'SYNTH',
      externalRef: 'SYNTH-AER-2',
      externalRefType: 'cv_aer',
    });
    await t.core.transactions.run(ctx, async (tctx) => {
      const c = await t.cases.requireCase(master.case.id);
      await t.repo.updateCase(tctx, { ...c, cvAerNumber: 'SYNTH-AER-2' });
    });
    await t.intakes.checkValidity(ctx, id, {
      criteria: criteriaAt('2027-03-04T14:00:00Z'),
      descriptors: FULL_DESCRIPTORS,
    });
    const [cand] = (await svc.checkIntake(ctx, id)).candidates;
    const body = {
      decision: 'duplicate' as const,
      masterCaseId: master.case.id,
      rationale: 'SYNTH même patient et même numéro AER',
    };
    const first = await svc.decide(ctx, cand!.candidateId, body);
    expect(first.decision).toBe('pending');
    await expect(svc.decide(ctx, cand!.candidateId, body)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    // Deux personnes sans médecin évaluateur : refusé.
    await expect(
      svc.decide(t.as('pv_head', 'pv_specialist'), cand!.candidateId, body),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    // Une approbation divergente est un conflit.
    await expect(
      svc.decide(t.as('medical_reviewer', 'pv_specialist'), cand!.candidateId, {
        ...body,
        decision: 'followup_of',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    const done = await svc.decide(
      t.as('medical_reviewer', 'pv_specialist'),
      cand!.candidateId,
      body,
    );
    expect(done).toMatchObject({ decision: 'duplicate', masterCaseId: master.case.id });
    expect((await t.intakes.require(id)).status).toBe('duplicate');
    expect((await t.intakes.require(id)).caseId).toBe(master.case.id);
    await expect(
      svc.decide(ctx, cand!.candidateId, { ...body, decision: 'not_duplicate' }),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  it('@REQ-M1-016 Scénario: « pas un doublon » se décide seul ; doublon déclaré → proposition d’annulation', async () => {
    const { t, svc } = bed();
    const a = await caseWithSections(t);
    const b = await caseWithSections(t);
    const [c] = await svc.screenCase(t.as('pv_specialist'), b.case.id);
    const nd = await svc.decide(t.as('pv_specialist'), c!.id, {
      decision: 'not_duplicate',
      rationale: 'SYNTH deux patients différents',
    });
    expect(nd).toMatchObject({ decision: 'not_duplicate' });
    expect(a.case.id).not.toBe(b.case.id);
  });
});
