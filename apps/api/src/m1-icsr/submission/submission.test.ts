// Lot M1-27 — correspondance E2B et génération (profil Santé Canada R2 par défaut, QO-01).
import { describe, expect, it } from 'vitest';
import {
  caseWithSections,
  confirmTriage,
  fullSections,
  signVersion,
  toTriage,
} from '../test-support/cases.js';
import { caseToIcsr, hl7Date } from './e2b-mapper.js';
import { createD2TestBed, sandboxHcProfile } from './test-support/bed.js';

async function approved(t: ReturnType<typeof createD2TestBed>) {
  const st = await caseWithSections(t, fullSections());
  await toTriage(t, st.case.id);
  await confirmTriage(t, st.case.id);
  await t.cases.transition(t.as('medical_reviewer'), st.case.id, 1, 'medical_review');
  await signVersion(t, t.as('medical_reviewer'), st.case.id, 1, 'reviewed');
  await signVersion(t, t.as('pv_head'), st.case.id, 1, 'approved');
  return st.case.id;
}

describe('M1-27 — correspondance cas → E2B', () => {
  it('dates partielles HL7', () => {
    expect(hl7Date('2027-03-01')).toBe('20270301');
    expect(hl7Date('2027-03')).toBe('202703');
    expect(hl7Date('2027')).toBe('2027');
    expect(hl7Date('03/2027')).toBeUndefined();
  });

  it('aucune PII déchiffrée : identité du déclarant et initiales en MSK', async () => {
    const t = createD2TestBed();
    const st = await caseWithSections(t, fullSections());
    const icsr = caseToIcsr(st.case, st.version, st.sections, { organisation: 'Biomed' });
    expect(icsr.c.primarySources[0]).toMatchObject({
      givenName: { nullFlavor: 'MSK' },
      familyName: { nullFlavor: 'MSK' },
      qualification: '1',
      primaryForRegulatory: true,
    });
    expect(icsr.d).toMatchObject({ name: { nullFlavor: 'MSK' }, birthDate: { nullFlavor: 'MSK' } });
    expect(icsr.e[0]).toMatchObject({
      term: { version: '29.1', code: '19998006' },
      seriousness: { hospitalisation: true },
    });
    expect(JSON.stringify(icsr)).not.toContain('SYNTHCANARY');
  });
});

describe('M1-27 — génération', () => {
  it('R2 par défaut (QO-01) : message valide, avertissement DTD non validée', async () => {
    const t = createD2TestBed('2027-03-04T15:00:00Z', {
      submission: { hcProfile: sandboxHcProfile('R2') },
    });
    const caseId = await approved(t);
    const m = await t.submission.generate(t.as('pv_specialist'), caseId, 1, {
      destination: 'HC_CV',
    });
    expect(m).toMatchObject({ status: 'valid', format: 'R2', errorCount: 0 });
    expect(m.ruleResults.map((r) => r.ruleId)).toContain('R2-DTD-NOT-VALIDATED');
    expect(m.xmlSha256).toMatch(/^[0-9a-f]{64}$/);
    const audit = t.core.audit.all().find((a) => a.entityType === 'icsr_e2b_message');
    expect(audit).toBeDefined();
  });

  it('refuse un cas non verrouillé et une signature par un autre rôle', async () => {
    const t = createD2TestBed();
    const st = await caseWithSections(t, fullSections());
    await expect(
      t.submission.generate(t.as('pv_specialist'), st.case.id, 1, { destination: 'HC_CV' }),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    const caseId = await approved(t);
    const m = await t.submission.generate(t.as('pv_specialist'), caseId, 1, {
      destination: 'HC_CV',
    });
    await expect(t.submission.submitChallenge(t.as('pv_specialist'), m.id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    // Un second message ne peut pas être généré tant que le premier est valide et non remplacé :
    // il le remplace (le précédent devient `superseded`).
    const n = await t.submission.generate(t.as('pv_specialist'), caseId, 1, {
      destination: 'HC_CV',
    });
    expect((await t.submission.view(t.as('pv_head'), m.id)).status).toBe('superseded');
    expect(n.status).toBe('valid');
  });

  it('abonnements idempotents : événement inconnu ignoré', async () => {
    const t = createD2TestBed();
    expect(
      await t.submission.onTransmissionSent(t.system(), {
        submissionId: '019acb00-0000-7000-9000-00000000ffff' as never,
      }),
    ).toBe(false);
  });
});
