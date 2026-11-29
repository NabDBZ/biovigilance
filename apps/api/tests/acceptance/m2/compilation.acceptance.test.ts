// Tests d'acceptation M2 (spec §13) — compilation (lot M2-06). Titres identiques à
// `compilation.feature`. Données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { assertNoPiiKeys } from '../../../src/m2-safety/compilation/compilation.service.js';
import type { SignalRecord } from '../../../src/m2-safety/store/model.js';
import { lockedReport, twelveCases } from '../../../src/m2-safety/test-support/fixtures.js';
import { createM2TestBed, SYNTH } from '../../../src/m2-safety/test-support/setup.js';

const UNAVAILABLE = {
  exposureDatasetIds: [],
  exposureUnavailableJustification: 'SYNTH : ventes non reçues (QO-65)',
};

function signal(n: number, s: Partial<SignalRecord>): SignalRecord {
  return {
    id: `019ac400-0000-7000-8000-${n.toString(16).padStart(12, '0')}`,
    number: `BIO-SIG-2027-000${n}`,
    substanceId: SYNTH.methylphenidate,
    presentationIds: [],
    title: `SYNTH signal ${n}`,
    meddraPtCode: 10019211,
    meddraPtName: null,
    meddraVersion: '29.1',
    sourceType: 'aggregate_detection',
    sourceRefs: [],
    detectedAt: '2027-03-01T15:00:00.000Z',
    detectedById: null,
    status: 'in_assessment',
    validationRationale: null,
    validatedAt: null,
    validationSignatureId: null,
    priority: null,
    priorityScore: null,
    priorityCriteria: null,
    emergingIssue: false,
    assessmentDocumentId: null,
    conclusion: null,
    decisionRationale: null,
    decidedAt: null,
    decisionSignatureId: null,
    closedAt: null,
    reopenCount: 0,
    licensorInformedAt: null,
    nextReviewAt: null,
    createdAt: '2027-03-01T15:00:00.000Z',
    updatedAt: '2027-03-01T15:00:00.000Z',
    deletedAt: null,
    deletedReason: null,
    ...s,
  };
}

describe('Fonctionnalité: Calendrier des RSA', () => {
  it('@REQ-M2-007 @REQ-M2-013 Scénario: Compilation reproductible', async () => {
    const t = createM2TestBed();
    // Étant donné un RSA gelé et 12 cas synthétiques dans M1 pour la période
    const r = await lockedReport(t);
    twelveCases(t);
    // Quand je compile deux fois avec le même "asOf"
    const a = await t.compilation.compile(t.as('pv_specialist'), r.id as UUID, UNAVAILABLE);
    t.clock.set(new Date('2027-06-20T13:00:00Z'));
    const b = await t.compilation.compile(t.as('pv_specialist'), r.id as UUID, UNAVAILABLE);
    // Alors les deux instantanés ont le même hachage SHA-256
    expect(a.intervalCaseCount).toBe(12);
    expect(a.m1Query.asOf).toBe(r.dataLockedAt);
    expect(b.id).not.toBe(a.id);
    expect(b.sha256).toBe(a.sha256);
    // Et l'instantané ne contient aucun champ PII
    const full = await t.compilation.getSnapshot(t.as('qa'), r.id as UUID, a.id as UUID);
    expect(() => assertNoPiiKeys(full)).not.toThrow();
    expect(JSON.stringify(full)).not.toMatch(/name|initial|birth|address|email|phone/i);
  });
});

describe('Fonctionnalité: Signaux', () => {
  it('@REQ-M2-017 Scénario: Signaux de la période dans le RSA', async () => {
    const t = createM2TestBed();
    const r = await lockedReport(t);
    twelveCases(t);
    // Étant donné 1 signal ouvert, 1 signal clos et 1 signal en cours à la DLP
    await t.core.transaction(t.as('pv_head'), async (tctx) => {
      await t.store.insert(
        tctx,
        'signal',
        signal(1, { detectedAt: '2027-04-01T15:00:00.000Z', status: 'validated' }),
      );
      await t.store.insert(
        tctx,
        'signal',
        signal(2, {
          detectedAt: '2026-11-01T15:00:00.000Z',
          status: 'closed',
          closedAt: '2027-05-01T15:00:00.000Z',
        }),
      );
      await t.store.insert(
        tctx,
        'signal',
        signal(3, { detectedAt: '2026-10-01T15:00:00.000Z', status: 'in_assessment' }),
      );
    });
    // Quand je compile le RSA
    const snap = await t.compilation.compile(t.as('pv_specialist'), r.id as UUID, UNAVAILABLE);
    // Alors la section 15 liste les 3 signaux avec leur statut à la DLP
    const full = await t.compilation.getSnapshot(
      t.as('pv_specialist'),
      r.id as UUID,
      snap.id as UUID,
    );
    expect(
      (full.signalsSummary as { number: string; category: string }[]).map((s) => [
        s.number,
        s.category,
      ]),
    ).toEqual([
      ['BIO-SIG-2027-0001', 'new'],
      ['BIO-SIG-2027-0002', 'closed'],
      ['BIO-SIG-2027-0003', 'ongoing'],
    ]);
  });
});
