// M1-17 : 4 critères minimaux en champs structurés, jour 0 (Biomed ou partie mandatée, fuseaux,
// changement d'heure), machine à états de la réception (§3.2), audit et événements.
// REQ-M1-005, REQ-M1-006, REQ-M1-023, REQ-M1-034. Données synthétiques.
import { describe, expect, it } from 'vitest';
import { containsCanary, dump } from '../test-support/canary.js';
import { createM1TestBed, SYNTH_LICENSOR_ORG } from '../test-support/setup.js';
import {
  day0FromCriteria,
  evaluateCriteria,
  hasStructuredDescriptor,
  knownAt,
  partnerDelayDays,
  type CriterionInput,
  type CriterionName,
  type StructuredDescriptors,
} from './criteria.js';
import { INTAKE_TRANSITIONS, assertTransition } from './intake.service.js';

const FULL: StructuredDescriptors = {
  reporter: { qualification: 'physician' },
  patient: { sex: 'female', ageAtOnset: { value: 54, unit: 'year' } },
  suspectProduct: { nameAsReported: 'SYNTH Bio-Oxycodone' },
  event: { described: true, lltCode: 10041349 },
};

const allMet = (at: string): Record<CriterionName, CriterionInput> => ({
  reporter: { met: true, metAt: at },
  patient: { met: true, metAt: at },
  suspectProduct: { met: true, metAt: at },
  event: { met: true, metAt: at },
});

const when = (receivedAt: string, partnerReceivedAt?: string) => ({
  receivedAt,
  ...(partnerReceivedAt ? { partnerReceivedAt } : {}),
  now: '2027-12-31T00:00:00Z',
  partnerAwarenessStartsClock: true,
});

function errorOf(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    return dump(e);
  }
  throw new Error('aurait dû échouer');
}

describe('M1-17 critères minimaux (fonctions pures)', () => {
  it('@REQ-M1-006 exige un descripteur structuré par critère', () => {
    expect(hasStructuredDescriptor('patient', FULL)).toBe(true);
    expect(hasStructuredDescriptor('patient', { patient: { sex: 'unknown' } })).toBe(false);
    expect(hasStructuredDescriptor('patient', { patient: { hasInitials: true } })).toBe(true);
    expect(hasStructuredDescriptor('patient', { patient: { hasRecordNumber: true } })).toBe(true);
    expect(hasStructuredDescriptor('patient', { patient: { ageGroup: 'elderly' } })).toBe(true);
    expect(hasStructuredDescriptor('patient', { patient: { sex: 'male' }, patientCount: 3 })).toBe(
      false,
    );
    expect(hasStructuredDescriptor('reporter', { reporter: { qualification: 'unknown' } })).toBe(
      false,
    );
    expect(hasStructuredDescriptor('reporter', { reporter: { hasContact: true } })).toBe(true);
    expect(
      hasStructuredDescriptor('suspectProduct', { suspectProduct: { nameAsReported: ' ' } }),
    ).toBe(false);
    expect(
      hasStructuredDescriptor('suspectProduct', {
        suspectProduct: { substanceName: 'méthylphénidate' },
      }),
    ).toBe(true);
    expect(hasStructuredDescriptor('event', { event: {} })).toBe(false);
  });

  it('@REQ-M1-006 Descripteur présent seulement dans le récit : le système exige un champ structuré', () => {
    const msg = errorOf(() =>
      evaluateCriteria(
        allMet('2027-03-02T15:00:00Z'),
        { ...FULL, patient: {} },
        when('2027-03-04T15:00:00Z'),
      ),
    );
    expect(msg).toContain('m1.errors.structured_field_required');
    expect(msg).toContain('age|ageGroup|birthDate|sex|initials|recordNumber');
  });

  it('refuse une date de connaissance future ou absente', () => {
    expect(
      errorOf(() =>
        evaluateCriteria(allMet('2028-01-01T00:00:00Z'), FULL, when('2027-03-04T15:00:00Z')),
      ),
    ).toContain('met_at_in_future');
    const noDate = { ...allMet('2027-03-02T15:00:00Z'), event: { met: true } };
    expect(errorOf(() => evaluateCriteria(noDate, FULL, when('2027-03-04T15:00:00Z')))).toContain(
      'met_at_required',
    );
  });

  it('@REQ-M1-005 jour 0 = date la plus ancienne où les 4 critères sont connus (dernier critère obtenu)', () => {
    const input = {
      ...allMet('2027-03-04T15:00:00Z'),
      patient: { met: true, metAt: '2027-03-08T14:00:00Z' },
    };
    const e = evaluateCriteria(input, FULL, when('2027-03-04T15:00:00Z'));
    expect(e.valid).toBe(true);
    expect(e.day0At).toBe('2027-03-08T14:00:00.000Z');
    expect(e.day0).toBe('2027-03-08');
    expect(day0FromCriteria(e.criteria)).toBe('2027-03-08T14:00:00.000Z');
  });

  it('@REQ-M1-005 la connaissance par la partie mandatée fait courir le jour 0 (QO-16)', () => {
    const e = evaluateCriteria(
      allMet('2027-03-04T15:00:00Z'),
      FULL,
      when('2027-03-04T15:00:00Z', '2027-03-02T20:00:00Z'),
    );
    expect(e.day0).toBe('2027-03-02');
    // Critère obtenu par Biomed après la réception : connu à sa date d'obtention.
    expect(
      knownAt('2027-03-09T15:00:00Z', when('2027-03-04T15:00:00Z', '2027-03-02T20:00:00Z')),
    ).toBe('2027-03-09T15:00:00.000Z');
    // Indicateur désactivé : date de Biomed.
    expect(
      knownAt('2027-03-04T15:00:00Z', {
        ...when('2027-03-04T15:00:00Z', '2027-03-02T20:00:00Z'),
        partnerAwarenessStartsClock: false,
      }),
    ).toBe('2027-03-04T15:00:00.000Z');
  });

  it.each([
    ['23 h 30 HE le 2 mars (04 h 30 UTC le 3)', '2027-03-03T04:30:00Z', '2027-03-02'],
    ['00 h 30 HE le 3 mars (05 h 30 UTC)', '2027-03-03T05:30:00Z', '2027-03-03'],
    ['veille du passage à l’heure avancée (23 h 59 HNE)', '2027-03-14T04:59:00Z', '2027-03-13'],
    ['jour du passage à l’heure avancée, 03 h 30 HAE', '2027-03-14T07:30:00Z', '2027-03-14'],
    ['retour à l’heure normale, 01 h 30 HNE (2e passage)', '2027-11-07T06:30:00Z', '2027-11-07'],
    ['31 décembre 23 h 30 HE (fin d’année)', '2028-01-01T04:30:00Z', '2027-12-31'],
    ['29 février (année bissextile)', '2028-02-29T15:00:00Z', '2028-02-29'],
  ])('@REQ-M1-005 jour 0 en heure de l’Est : %s', (_label, instant, expected) => {
    const e = evaluateCriteria(allMet(instant), FULL, {
      ...when('2028-03-01T00:00:00Z'),
      now: '2028-12-31T00:00:00Z',
    });
    expect(e.day0).toBe(expected);
  });

  it('calcule le retard du partenaire en jours civils HE', () => {
    expect(partnerDelayDays('2027-03-02T20:00:00Z', '2027-03-04T15:00:00Z')).toBe(2);
    expect(partnerDelayDays('2027-03-03T04:30:00Z', '2027-03-03T05:30:00Z')).toBe(1);
    expect(partnerDelayDays('2027-03-04T15:00:00Z', '2027-03-04T15:00:00Z')).toBe(0);
  });

  it('respecte la machine à états de la réception (§3.2)', () => {
    expect(() => assertTransition('received', 'valid')).not.toThrow();
    expect(() => assertTransition('incomplete', 'valid')).not.toThrow();
    expect(() => assertTransition('valid', 'incomplete')).toThrow();
    expect(() => assertTransition('non_case_information', 'valid')).toThrow();
    expect(() => assertTransition('out_of_scope', 'received')).toThrow();
    for (const terminal of [
      'linked_new_case',
      'linked_followup',
      'duplicate',
      'out_of_scope',
    ] as const) {
      expect(INTAKE_TRANSITIONS[terminal]).toEqual([]);
    }
  });
});

describe('M1-17 service de réception et de validité', () => {
  it('@REQ-M1-034 tout employé crée un intake ; numéro BIO-INT, audit, événement sans PII', async () => {
    const t = createM1TestBed();
    const employee = t.as('employee');
    const r = await t.intakes.submit(employee, {
      channel: 'web_form',
      receivedAt: '2027-03-04T14:00:00Z',
      summaryFree: 'SYNTHCANARY patient Mme X. somnolence',
    });
    expect(r.intakeNumber).toBe('BIO-INT-2027-000001');
    const stored = await t.repo.getIntake(r.id);
    expect(stored?.status).toBe('received');
    expect(Buffer.from(stored!.summaryFree!).toString()).not.toContain('SYNTHCANARY');
    await t.core.flush();
    expect(t.core.events.published('icsr.intake.received')).toHaveLength(1);
    expect(containsCanary(t.core.events.outboxEntries())).toBe(false);
    expect(containsCanary(t.core.audit.all())).toBe(false);
    expect(t.core.audit.all().some((a) => a.action === 'create' && a.entityId === r.id)).toBe(true);
  });

  it('refuse une date de réception future et un partenaire informé après Biomed', async () => {
    const t = createM1TestBed();
    const ctx = t.as('pv_specialist');
    await expect(
      t.intakes.submit(ctx, {
        channel: 'email',
        receivedAt: '2027-03-05T00:00:00Z',
        summaryFree: 'SYNTH',
      }),
    ).rejects.toThrow();
    await expect(
      t.intakes.submit(ctx, {
        channel: 'partner',
        receivedAt: '2027-03-04T10:00:00Z',
        partnerReceivedAt: '2027-03-04T11:00:00Z',
        summaryFree: 'SYNTH',
      }),
    ).rejects.toThrow();
  });

  it('@REQ-M1-005 intake partenaire valide : jour 0 du partenaire, retard indiqué, icsr.intake.validated', async () => {
    const t = createM1TestBed();
    const ctx = t.as('pv_specialist');
    const { id } = await t.intakes.submit(ctx, {
      channel: 'partner',
      receivedAt: '2027-03-04T15:00:00Z',
      awarenessPartyOrgId: SYNTH_LICENSOR_ORG,
      partnerReceivedAt: '2027-03-02T20:00:00Z',
      summaryFree: 'SYNTH cas complet du concédant',
    });
    const res = await t.intakes.checkValidity(ctx, id, {
      criteria: allMet('2027-03-04T15:00:00Z'),
      descriptors: FULL,
    });
    expect(res).toMatchObject({ status: 'valid', day0: '2027-03-02', partnerDelayDays: 2 });
    await t.core.flush();
    const [evt] = t.core.events.published('icsr.intake.validated');
    expect(evt?.payload).toEqual({ intakeId: id, day0At: '2027-03-02T20:00:00.000Z' });
    const audits = t.core.audit
      .all()
      .filter((a) => a.entityId === id && a.action === 'status_change');
    expect(dump(audits)).toContain('2027-03-02T20:00:00Z');
  });

  it('@REQ-M1-006 Intake sans patient identifiable : incomplete, tâche de suivi, aucune échéance', async () => {
    const t = createM1TestBed();
    const ctx = t.as('pv_specialist');
    const { id } = await t.intakes.submit(ctx, {
      channel: 'email',
      receivedAt: '2027-03-04T14:00:00Z',
      summaryFree: 'SYNTH courriel qui décrit des patients sans descripteur',
    });
    const res = await t.intakes.checkValidity(ctx, id, {
      criteria: { ...allMet('2027-03-04T14:00:00Z'), patient: { met: false } },
      descriptors: { ...FULL, patient: {}, patientCount: 4 },
    });
    expect(res.status).toBe('incomplete');
    expect(res.missing).toEqual(['patient']);
    expect(res.taskId).toBeDefined();
    expect((await t.repo.getIntake(id))?.statusReason).toBe('missing:patient');
    expect(
      await t.platform.deadlines.listForEntity({ module: 'm1', type: 'icsr_intake', id }),
    ).toEqual([]);
    // Critère obtenu ensuite : jour 0 = date d'obtention du dernier critère (§3.2).
    const later = await t.intakes.checkValidity(ctx, id, {
      criteria: {
        ...allMet('2027-03-04T14:00:00Z'),
        patient: { met: true, metAt: '2027-03-04T14:30:00Z' },
      },
      descriptors: FULL,
    });
    expect(later).toMatchObject({ status: 'valid', day0At: '2027-03-04T14:30:00.000Z' });
  });

  it('@REQ-M1-023 Surdose sans effet indésirable : non_case_information', async () => {
    const t = createM1TestBed();
    const ctx = t.as('pv_specialist');
    const { id } = await t.intakes.submit(ctx, {
      channel: 'phone',
      receivedAt: '2027-03-04T14:00:00Z',
      summaryFree: 'SYNTH appel : surdose accidentelle de Bio-Méthadone sans aucun effet',
    });
    const res = await t.intakes.checkValidity(ctx, id, {
      criteria: allMet('2027-03-04T14:00:00Z'),
      descriptors: FULL,
      nonCaseInformation: { category: 'overdose', rationale: 'SYNTH situation spéciale sans EI' },
    });
    expect(res.status).toBe('non_case_information');
    const stored = await t.repo.getIntake(id);
    expect(stored?.specialSituations).toContain('overdose');
    await expect(
      t.intakes.checkValidity(ctx, id, {
        criteria: allMet('2027-03-04T14:00:00Z'),
        descriptors: FULL,
      }),
    ).rejects.toThrow();
  });

  it('@REQ-M1-011 exclusion hors produit Biomed réservée au medical_reviewer, justifiée et publiée', async () => {
    const t = createM1TestBed();
    const { id } = await t.intakes.submit(t.as('pv_specialist'), {
      channel: 'regulatory_foreign',
      receivedAt: '2027-03-04T14:00:00Z',
      summaryFree: 'SYNTH cas étranger',
    });
    await expect(
      t.intakes.exclude(t.as('pv_specialist'), id, {
        exclusionCriterion: 'country',
        justification: 'SYNTH',
      }),
    ).rejects.toThrow();
    const r = await t.intakes.exclude(t.as('medical_reviewer'), id, {
      exclusionCriterion: 'not_marketed_country',
      justification: 'SYNTH produit non commercialisé dans ce pays',
    });
    expect(r.status).toBe('out_of_scope');
    await t.core.flush();
    expect(t.core.events.published('icsr.intake.excluded')[0]?.payload).toEqual({
      intakeId: id,
      exclusionCriterion: 'not_marketed_country',
    });
  });

  it('annule numéro, intake et audit si la transaction échoue', async () => {
    const t = createM1TestBed();
    const ctx = t.as('pv_specialist');
    await expect(
      t.core.transactions.run(ctx, async (tctx) => {
        await t.intakes.create(tctx, {
          channel: 'email',
          receivedAt: '2027-03-04T14:00:00Z',
          summaryFree: 'SYNTH',
        });
        throw new Error('échec simulé');
      }),
    ).rejects.toThrow('échec simulé');
    const r = await t.intakes.submit(ctx, {
      channel: 'email',
      receivedAt: '2027-03-04T14:00:00Z',
      summaryFree: 'SYNTH',
    });
    expect(r.intakeNumber).toBe('BIO-INT-2027-000001');
  });
});
