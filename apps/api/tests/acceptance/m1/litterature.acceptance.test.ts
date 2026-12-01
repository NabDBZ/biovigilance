// Création depuis la littérature (lot M1-38) : `litterature.feature`. Données synthétiques.
import 'reflect-metadata';
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { LiteratureCaseService } from '../../../src/m1-icsr/intake/literature/literature.service.js';
import { createM1TestBed } from '../../../src/m1-icsr/test-support/setup.js';
import { FULL_DESCRIPTORS } from '../../../src/m1-icsr/test-support/cases.js';

const OUTCOME = '019acb00-0000-7000-9000-0000000d1001' as UUID;
const body = (over: Record<string, unknown> = {}) => ({
  m3OutcomeId: OUTCOME,
  substanceId: '019acb00-0000-7000-9000-0000000d2001',
  presentationIds: [],
  presumedOwnProduct: true,
  brandUnidentified: true,
  day0: '2027-03-01',
  day0Basis: 'article_receipt',
  literatureReference: {
    citation: 'SYNTH J Test. 2027;1:1-2.',
    doi: '10.1000/synth.1',
    isConferenceAbstract: false,
  },
  primarySourceAuthor: { lastName: 'SYNTHAUTEUR' },
  patientIndex: '1',
  patientDescriptor: 'SYNTH femme de 54 ans',
  reactionsVerbatim: ['somnolence'],
  descriptors: {
    reporter: FULL_DESCRIPTORS.reporter,
    patient: FULL_DESCRIPTORS.patient,
    suspectProduct: FULL_DESCRIPTORS.suspectProduct,
    event: FULL_DESCRIPTORS.event,
  },
  ...over,
});

describe('Création depuis la littérature (M1-38)', () => {
  it('@REQ-M1-010 Scénario: rejouer l’appel ne crée pas de doublon, jour 0 imposé', async () => {
    const t = createM1TestBed();
    const svc = new LiteratureCaseService(t.platform, t.repo, t.intakes, t.cases);
    const ctx = t.asService('m1.case.create_from_literature');
    const a = await svc.create(ctx, body());
    const b = await svc.create(ctx, body());
    expect(a.status).toBe('created');
    expect(b.caseId).toBe(a.caseId);
    expect(await t.repo.listCases()).toHaveLength(1);
    const st = await t.cases.state(a.caseId as UUID);
    expect(st.case.day0At).toBe('2027-03-01T05:00:00.000Z');
    expect(st.sections.literatureRefs[0]?.doi).toBe('10.1000/synth.1');
    expect(st.sections.narrative?.narrativeEn).toContain('could not be identified');
    expect(JSON.stringify(st.sections)).not.toContain('SYNTHAUTEUR');
  });

  it('@REQ-M1-010 Scénario: sans descripteurs, validity_pending et revue en attente', async () => {
    const t = createM1TestBed();
    const svc = new LiteratureCaseService(t.platform, t.repo, t.intakes, t.cases);
    const noDesc = body();
    delete (noDesc as { descriptors?: unknown }).descriptors;
    const r = await svc.create(t.asService('m1.case.create_from_literature'), noDesc);
    const again = await svc.create(t.asService('m1.case.create_from_literature'), noDesc);
    expect(r.status).toBe('validity_pending');
    expect(again.intakeId).toBe(r.intakeId);
    expect(r.caseId).toBeUndefined();
    expect(await t.repo.listCases()).toHaveLength(0);
    expect((await t.intakes.require(r.intakeId)).status).toBe('incomplete');
  });
});
